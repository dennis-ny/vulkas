import { Hono } from "hono";
import type { DataMode } from "@vulkas/shared";
import { csrfOriginGuard, securityHeaders } from "./middleware";
import {
  createDrillEmergencyPushHandler,
  createEmergencyPushSender,
} from "./push";
import {
  createCitizenRoutes,
  createPrismaCitizenStore,
} from "./routes/citizen";
import {
  createOperatorAuthRoutes,
  createOperatorDrillsRoutes,
  createOperatorRadarRoutes,
  createOperatorUsersRoutes,
} from "./routes/operator";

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

app.route("/api/citizen", createCitizenRoutes({ store: citizenStore }));
app.route("/api/operator/auth", createOperatorAuthRoutes());
app.route("/api/operator/users", createOperatorUsersRoutes());
app.route("/api/operator/radar", createOperatorRadarRoutes());
app.route(
  "/api/operator/drills",
  createOperatorDrillsRoutes({
    onEmergencyAlert: createDrillEmergencyPushHandler(emergencyPushSender, {
      async: true,
    }),
  }),
);

export type AppType = typeof app;
