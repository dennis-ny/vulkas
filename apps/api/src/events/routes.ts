import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import {
  hashSessionToken,
  isProductionCookieMode,
  readSessionCookie,
  requireOperator,
  type VulkasSessionVariables,
} from "../middleware";
import {
  createPrismaCitizenStore,
  type CitizenStore,
} from "../routes/citizen";
import {
  createOperatorSessionMiddleware,
  type OperatorAuthStore,
} from "../routes/operator";
import {
  getSseBroadcastHub,
  SSE_HEARTBEAT_INTERVAL_MS,
  type SseBroadcastHub,
  type SseMessage,
} from "./hub";

export interface EventRoutesOptions {
  hub?: SseBroadcastHub;
  citizenStore?: Pick<CitizenStore, "findDeviceByTokenHash">;
  operatorAuthStore?: OperatorAuthStore;
  isProd?: boolean;
  heartbeatMs?: number;
  now?: () => number;
}

/**
 * Route SSE 1-arah (`/api/events/citizen` & `/api/events/operator`):
 * - Menggunakan `streamSSE` Hono dengan header anti-buffering
 * - Mengirim komentar keep-alive `: ping` setiap 20 detik (aman dari timeout 100s Cloudflare Tunnel)
 * - Membersihkan listener & timer secara deterministik saat klien terputus (`onAbort`)
 */
export function createEventRoutes(options: EventRoutesOptions = {}) {
  const hub = options.hub ?? getSseBroadcastHub();
  const citizenStore = options.citizenStore ?? createPrismaCitizenStore();
  const isProd = options.isProd ?? isProductionCookieMode();
  const heartbeatMs = Math.max(
    10,
    options.heartbeatMs ?? SSE_HEARTBEAT_INTERVAL_MS,
  );
  const now = options.now ?? (() => Date.now());

  const router = new Hono<{
    Variables: Partial<VulkasSessionVariables> & {
      operatorTokenHash?: Buffer | null;
    };
  }>();

  router.get("/citizen", async (c) => {
    const rawToken = readSessionCookie(c, "citizen", isProd);
    if (!rawToken) {
      return c.json(
        {
          error: "UNAUTHORIZED",
          message:
            "Sesi perangkat warga diperlukan untuk terhubung ke kanal peringatan darurat.",
        },
        401,
      );
    }

    const device = await citizenStore.findDeviceByTokenHash(
      hashSessionToken(rawToken),
    );
    if (!device) {
      return c.json(
        {
          error: "UNAUTHORIZED",
          message: "Sesi perangkat warga tidak valid atau telah dicabut.",
        },
        401,
      );
    }

    c.header("Cache-Control", "no-cache, no-transform");
    c.header("X-Accel-Buffering", "no");

    return streamSSE(c, async (stream) => {
      let closed = false;
      let resolveDone: (() => void) | null = null;
      const done = new Promise<void>((resolve) => {
        resolveDone = resolve;
      });

      let heartbeat: ReturnType<typeof setInterval> | null = null;
      let unsubscribe: (() => void) | null = null;

      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (heartbeat) {
          clearInterval(heartbeat);
          heartbeat = null;
        }
        if (unsubscribe) {
          unsubscribe();
          unsubscribe = null;
        }
        resolveDone?.();
      };

      stream.onAbort(cleanup);
      c.req.raw.signal?.addEventListener("abort", cleanup, { once: true });

      try {
        unsubscribe = hub.subscribeCitizen({
          deviceId: device.id,
          volcanoCode: device.nearestVolcanoCode,
          inHazardZone: device.insidePrimaryZone || device.inSectorWarning,
          send: async (msg: SseMessage) => {
            if (closed) return;
            await stream.writeSSE({
              id: msg.id,
              event: msg.event,
              data: msg.data,
            });
          },
        });

        // Komentar awal agar header & stream langsung flush ke klien
        await stream.write(": connected\n\n");

        heartbeat = setInterval(() => {
          if (closed) return;
          void stream.write(": ping\n\n").catch(() => {
            cleanup();
          });
        }, heartbeatMs);

        await done;
      } finally {
        cleanup();
      }
    });
  });

  router.get(
    "/operator",
    createOperatorSessionMiddleware({
      store: options.operatorAuthStore,
      isProd,
      now,
    }),
    requireOperator(),
    async (c) => {
      const operator = c.get("operator");
      if (!operator) {
        return c.json(
          { error: "UNAUTHORIZED", message: "Sesi login operator diperlukan." },
          401,
        );
      }

      c.header("Cache-Control", "no-cache, no-transform");
      c.header("X-Accel-Buffering", "no");

      return streamSSE(c, async (stream) => {
        let closed = false;
        let resolveDone: (() => void) | null = null;
        const done = new Promise<void>((resolve) => {
          resolveDone = resolve;
        });

        let heartbeat: ReturnType<typeof setInterval> | null = null;
        let unsubscribe: (() => void) | null = null;

        const cleanup = () => {
          if (closed) return;
          closed = true;
          if (heartbeat) {
            clearInterval(heartbeat);
            heartbeat = null;
          }
          if (unsubscribe) {
            unsubscribe();
            unsubscribe = null;
          }
          resolveDone?.();
        };

        stream.onAbort(cleanup);
        c.req.raw.signal?.addEventListener("abort", cleanup, { once: true });

        try {
          unsubscribe = hub.subscribeOperator({
            operatorId: operator.id,
            send: async (msg: SseMessage) => {
              if (closed) return;
              await stream.writeSSE({
                id: msg.id,
                event: msg.event,
                data: msg.data,
              });
            },
          });

          await stream.write(": connected\n\n");

          heartbeat = setInterval(() => {
            if (closed) return;
            void stream.write(": ping\n\n").catch(() => {
              cleanup();
            });
          }, heartbeatMs);

          await done;
        } finally {
          cleanup();
        }
      });
    },
  );

  return router;
}
