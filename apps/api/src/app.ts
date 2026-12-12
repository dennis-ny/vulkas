import { Hono } from "hono";
import type { DataMode } from "@vulkas/shared";
import { csrfOriginGuard, securityHeaders } from "./middleware";
import { createCitizenRoutes } from "./routes/citizen";
import {
  createOperatorAuthRoutes,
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

app.route("/api/citizen", createCitizenRoutes());
app.route("/api/operator/auth", createOperatorAuthRoutes());
app.route("/api/operator/users", createOperatorUsersRoutes());

export type AppType = typeof app;
