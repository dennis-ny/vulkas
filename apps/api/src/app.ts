import { createAgencyRoutes } from "./routes/operator/agency";
import type { DataMode } from "@vulkas/shared";
import { Hono } from "hono";
import { createEventRoutes, getSseBroadcastHub } from "./events";
import { csrfOriginGuard, securityHeaders } from "./middleware";
import {
  createDrillEmergencyPushHandler,
  createEmergencyPushSender,
} from "./push";
import { createCircleRoutes } from "./routes/circles";
import {
  createCitizenRoutes,
  createPrismaCitizenStore,
} from "./routes/citizen";
import {
  createOperatorAgenciesRoutes,
  createOperatorAssignmentsRoutes,
  createOperatorAuthRoutes,
  createOperatorDrillsRoutes,
  createOperatorExportRoutes,
  createOperatorProposalsRoutes,
  createOperatorRadarRoutes,
  createOperatorRecommendationsRoutes,
  createOperatorSystemStatusRoutes,
  createOperatorUsersRoutes,
  createOperatorWorkloadRoutes,
} from "./routes/operator";
import {
  createPublicRecommendationsRoutes,
  createPublicRiskRoutes,
} from "./routes/public";
import { createVolcano3dRoutes } from "./volcano3d";

function resolveDataMode(): DataMode {
  const hasCredentials = Boolean(
    process.env.MAGMA_APP_ID?.trim() && process.env.MAGMA_SECRET_KEY?.trim(),
  );
  return hasCredentials ? "LIVE API" : "SNAPSHOT LOKAL";
}

export const app = new Hono();

app.use("*", securityHeaders());
app.use("/api/*", csrfOriginGuard());

app.get("/api/health", (c) => {
  return c.json({
    ok: true,
    mode: resolveDataMode(),
    db: false,
  });
});

export const citizenStore = createPrismaCitizenStore();
export const emergencyPushSender = createEmergencyPushSender({
  store: citizenStore,
});
const drillPushHandler = createDrillEmergencyPushHandler(emergencyPushSender, {
  async: true,
});
const sseHub = getSseBroadcastHub();

app.route("/api/public", createPublicRiskRoutes());
app.route("/api/public/recommendations", createPublicRecommendationsRoutes());
app.route(
  "/api/citizen",
  createCitizenRoutes({
    store: citizenStore,
    onLocationChanged: (ev) => {
      sseHub.updateCitizenVolcano(ev.deviceId, ev.volcanoCode, ev.inHazardZone);
    },
    onPinUpdated: (ev) => {
      sseHub.broadcastToOperators("pin_updated", ev);
    },
  }),
);
app.route("/api/circles", createCircleRoutes());
app.route("/api/operator/agency-tasks", createAgencyRoutes());
app.route("/api/operator/auth", createOperatorAuthRoutes());
app.route("/api/operator/users", createOperatorUsersRoutes());
app.route("/api/operator/radar", createOperatorRadarRoutes());
app.route("/api/operator/recommendations", createOperatorRecommendationsRoutes());
app.route("/api/operator/assignments", createOperatorAssignmentsRoutes());
app.route("/api/operator/proposals", createOperatorProposalsRoutes());
app.route("/api/operator/workload", createOperatorWorkloadRoutes());
app.route("/api/operator/agencies", createOperatorAgenciesRoutes());
app.route("/api/operator/system-status", createOperatorSystemStatusRoutes());
app.route("/api/operator", createOperatorExportRoutes());
app.route(
  "/api/operator/drills",
  createOperatorDrillsRoutes({
    onEmergencyAlert: (ev) => {
      if (ev.broadcast_all) {
        sseHub.broadcastToAllCitizens("emergency_alert", ev);
      } else {
        sseHub.broadcastToVolcanoZone(ev.volcano_code, "emergency_alert", ev);
      }
      return drillPushHandler(ev);
    },
    onEmergencyCleared: (ev) => {
      sseHub.broadcastToAllCitizens("emergency_cleared", ev);
    },
    onDrillChanged: (ev) => {
      sseHub.broadcastToOperators("drill_changed", ev);
    },
  }),
);
app.route("/api/events", createEventRoutes({ hub: sseHub }));
app.route("/api/volcano3d", createVolcano3dRoutes());

export type AppType = typeof app;
