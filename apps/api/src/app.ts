import { Hono } from "hono";
import type { DataMode } from "@vulkas/shared";
import { createEventRoutes, getSseBroadcastHub } from "./events";
import { csrfOriginGuard, securityHeaders } from "./middleware";
import {
  createDrillEmergencyPushHandler,
  createEmergencyPushSender,
} from "./push";
import {
  createCitizenRoutes,
  createPrismaCitizenStore,
} from "./routes/citizen";
import { createPublicRiskRoutes } from "./routes/public";
import {
  createOperatorAuthRoutes,
  createOperatorDrillsRoutes,
  createOperatorRadarRoutes,
  createOperatorUsersRoutes,
} from "./routes/operator";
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

const citizenStore = createPrismaCitizenStore();
const emergencyPushSender = createEmergencyPushSender({ store: citizenStore });
const drillPushHandler = createDrillEmergencyPushHandler(emergencyPushSender, {
  async: true,
});
const sseHub = getSseBroadcastHub();

app.route("/api/public", createPublicRiskRoutes());
app.route(
  "/api/citizen",
  createCitizenRoutes({
    store: citizenStore,
    onPinUpdated: (ev) => {
      sseHub.updateCitizenVolcano(ev.deviceId, ev.volcanoCode);
      sseHub.broadcastToOperators("pin_updated", ev);
    },
  }),
);
app.route("/api/operator/auth", createOperatorAuthRoutes());
app.route("/api/operator/users", createOperatorUsersRoutes());
app.route("/api/operator/radar", createOperatorRadarRoutes());
app.route(
  "/api/operator/drills",
  createOperatorDrillsRoutes({
    onEmergencyAlert: (ev) => {
      sseHub.broadcastToVolcano(ev.volcano_code, "emergency_alert", ev);
      return drillPushHandler(ev);
    },
    onEmergencyCleared: (ev) => {
      sseHub.broadcastToVolcano(ev.volcano_code, "emergency_cleared", ev);
    },
    onDrillChanged: (ev) => {
      sseHub.broadcastToOperators("drill_changed", ev);
    },
  }),
);
app.route("/api/events", createEventRoutes({ hub: sseHub }));
app.route("/api/volcano3d", createVolcano3dRoutes());

export type AppType = typeof app;
