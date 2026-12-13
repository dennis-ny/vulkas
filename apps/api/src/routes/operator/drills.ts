import { zValidator } from "@hono/zod-validator";
import { volcanoCodeSchema } from "@vulkas/shared";
import { Hono } from "hono";
import { z } from "zod";
import { buildSources } from "../../magma/sources";
import {
  isProductionCookieMode,
  requireAdmin,
  type VulkasSessionVariables,
} from "../../middleware";
import {
  createOperatorSessionMiddleware,
  type OperatorRoutesOptions,
} from "./auth";
import {
  createPrismaOperatorRadarStore,
  DRILL_BANNER_TEXT,
  type OperatorRadarStore,
} from "./radar-store";

const startDrillBodySchema = z
  .object({
    volcano_code: volcanoCodeSchema,
    duration_minutes: z.union([z.literal(5), z.literal(10), z.literal(15)], {
      errorMap: () => ({
        message: "Durasi simulasi latihan harus 5, 10, atau 15 menit.",
      }),
    }),
    mode: z.enum(["real", "simulated"]).optional().default("real"),
    simulated_count: z.number().int().min(4).max(30).optional().default(16),
    broadcast_all: z.boolean().optional().default(false),
  })
  .strict();

const drillIdParamSchema = z.string().trim().min(1).max(128);

export interface DrillEmergencyAlertEvent {
  type: "emergency_alert";
  volcano_code: string;
  volcano_name: string;
  incident_ref: string;
  drill_id: string;
  is_drill: true;
  banner_text: string;
  official_status_level: number;
  official_status_label: string;
  started_at: string;
  expires_at: string;
  broadcast_all?: boolean;
}

export interface DrillEmergencyClearedEvent {
  type: "emergency_cleared";
  volcano_code: string;
  volcano_name: string;
  incident_ref: string;
  drill_id: string;
  is_drill: true;
  stopped_at: string;
}

export interface DrillChangedEvent {
  type: "drill_changed";
  action: "started" | "stopped";
  volcano_code: string;
  drill_id: string;
  incident_ref: string;
  is_drill: true;
  expires_at: string;
  stopped_at: string | null;
}

export interface OperatorDrillsRoutesOptions extends OperatorRoutesOptions {
  radarStore?: OperatorRadarStore;
  onEmergencyAlert?: (event: DrillEmergencyAlertEvent) => void | Promise<void>;
  onEmergencyCleared?: (
    event: DrillEmergencyClearedEvent,
  ) => void | Promise<void>;
  onDrillChanged?: (event: DrillChangedEvent) => void | Promise<void>;
}

export function createOperatorDrillsRoutes(
  options: OperatorDrillsRoutesOptions = {},
) {
  const radarStore = options.radarStore ?? createPrismaOperatorRadarStore();
  const isProd = options.isProd ?? isProductionCookieMode();
  const now = options.now ?? (() => Date.now());

  const router = new Hono<{
    Variables: Partial<VulkasSessionVariables> & {
      operatorTokenHash?: Buffer | null;
    };
  }>();

  // C-RADAR-01: Mulai & hentikan Drill hanya untuk role === 'admin'
  router.use(
    "*",
    createOperatorSessionMiddleware({
      store: options.store,
      isProd,
      now,
    }),
  );
  router.use("*", requireAdmin());

  async function loadSources(updatedAt?: Date | null) {
    const staleSources = await radarStore.getStaleSources();
    return buildSources({
      updatedAt: updatedAt ?? new Date(now()),
      staleSources,
    });
  }

  router.post(
    "/",
    zValidator("json", startDrillBodySchema, (result, c) => {
      if (!result.success) {
        return c.json(
          {
            error: "VALIDATION_ERROR",
            message:
              result.error.issues[0]?.message ??
              "Payload mulai simulasi latihan tidak valid.",
          },
          400,
        );
      }
    }),
    async (c) => {
      const actor = c.get("operator");
      if (!actor) {
        return c.json(
          { error: "UNAUTHORIZED", message: "Sesi operator diperlukan." },
          401,
        );
      }

      const body = c.req.valid("json");
      const nowDate = new Date(now());

      const started = await radarStore.startDrill({
        volcanoCode: body.volcano_code,
        triggeredBy: actor.id,
        triggeredByName: actor.displayName,
        durationMinutes: body.duration_minutes,
        mode: body.mode,
        simulatedCount: body.simulated_count,
        broadcastAll: body.broadcast_all,
        now: nowDate,
      });

      if (!started) {
        return c.json(
          {
            error: "VOLCANO_NOT_FOUND",
            message: `Gunung api dengan kode ${body.volcano_code} tidak ditemukan.`,
          },
          404,
        );
      }

      const { drill, volcano, closedDrillIds } = started;
      const incidentRef = `DRILL-${drill.id}`;

      const alertEvent: DrillEmergencyAlertEvent = {
        type: "emergency_alert",
        volcano_code: volcano.code,
        volcano_name: volcano.name,
        incident_ref: incidentRef,
        drill_id: drill.id,
        is_drill: true,
        banner_text: DRILL_BANNER_TEXT,
        official_status_level: volcano.statusLevel,
        official_status_label: volcano.statusLabel,
        started_at: drill.startedAt.toISOString(),
        expires_at: drill.expiresAt.toISOString(),
        broadcast_all: body.broadcast_all,
      };

      const drillChangedEvent: DrillChangedEvent = {
        type: "drill_changed",
        action: "started",
        volcano_code: volcano.code,
        drill_id: drill.id,
        incident_ref: incidentRef,
        is_drill: true,
        expires_at: drill.expiresAt.toISOString(),
        stopped_at: null,
      };

      await Promise.all([
        options.onEmergencyAlert?.(alertEvent),
        options.onDrillChanged?.(drillChangedEvent),
      ]);

      const sources = await loadSources(nowDate);

      return c.json(
        {
          drill: {
            id: drill.id,
            volcano_code: drill.volcanoCode,
            incident_ref: incidentRef,
            is_drill: true,
            banner_text: DRILL_BANNER_TEXT,
            triggered_by: drill.triggeredBy,
            triggered_by_name: drill.triggeredByName,
            started_at: drill.startedAt.toISOString(),
            expires_at: drill.expiresAt.toISOString(),
            stopped_at: null,
          },
          official_volcano: {
            code: volcano.code,
            name: volcano.name,
            official_status_level: volcano.statusLevel,
            official_status_label: volcano.statusLabel,
          },
          closed_previous_drill_ids: closedDrillIds,
          mode: body.mode,
          simulated_devices_created: started.simulatedDevicesCreated ?? 0,
          sources,
        },
        201,
      );
    },
  );

  router.post("/:id/stop", async (c) => {
    const actor = c.get("operator");
    if (!actor) {
      return c.json(
        { error: "UNAUTHORIZED", message: "Sesi operator diperlukan." },
        401,
      );
    }

    const parsedId = drillIdParamSchema.safeParse(c.req.param("id"));
    if (!parsedId.success) {
      return c.json(
        {
          error: "VALIDATION_ERROR",
          message: "ID simulasi latihan tidak valid.",
        },
        400,
      );
    }

    const nowDate = new Date(now());
    const stopped = await radarStore.stopDrill({
      drillId: parsedId.data,
      stoppedBy: actor.id,
      now: nowDate,
    });

    if (!stopped) {
      return c.json(
        {
          error: "DRILL_NOT_FOUND",
          message: "Sesi simulasi latihan tidak ditemukan.",
        },
        404,
      );
    }

    const { drill, volcano, alreadyStopped } = stopped;
    const incidentRef = `DRILL-${drill.id}`;
    const stoppedAtIso = (drill.stoppedAt ?? nowDate).toISOString();

    if (!alreadyStopped) {
      await Promise.all([
        options.onEmergencyCleared?.({
          type: "emergency_cleared",
          volcano_code: volcano.code,
          volcano_name: volcano.name,
          incident_ref: incidentRef,
          drill_id: drill.id,
          is_drill: true,
          stopped_at: stoppedAtIso,
        }),
        options.onDrillChanged?.({
          type: "drill_changed",
          action: "stopped",
          volcano_code: volcano.code,
          drill_id: drill.id,
          incident_ref: incidentRef,
          is_drill: true,
          expires_at: drill.expiresAt.toISOString(),
          stopped_at: stoppedAtIso,
        }),
      ]);
    }

    const sources = await loadSources(nowDate);

    return c.json({
      drill: {
        id: drill.id,
        volcano_code: drill.volcanoCode,
        incident_ref: incidentRef,
        is_drill: true,
        triggered_by: drill.triggeredBy,
        triggered_by_name: drill.triggeredByName,
        started_at: drill.startedAt.toISOString(),
        expires_at: drill.expiresAt.toISOString(),
        stopped_at: stoppedAtIso,
      },
      official_volcano: {
        code: volcano.code,
        name: volcano.name,
        official_status_level: volcano.statusLevel,
        official_status_label: volcano.statusLabel,
      },
      already_stopped: alreadyStopped,
      sources,
    });
  });

  return router;
}
