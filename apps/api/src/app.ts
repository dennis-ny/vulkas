import { Hono } from "hono";
import type { DataMode } from "@vulkas/shared";
import { createVolcano3dRoutes } from "./volcano3d";

function resolveDataMode(): DataMode {
  const hasCredentials = Boolean(
    process.env.MAGMA_APP_ID?.trim() && process.env.MAGMA_SECRET_KEY?.trim(),
  );
  return hasCredentials ? "LIVE API" : "SNAPSHOT LOKAL";
}

export const app = new Hono();

app.get("/api/health", (c) => {
  return c.json({
    ok: true,
    mode: resolveDataMode(),
    db: false,
  });
});

app.route("/api/volcano3d", createVolcano3dRoutes());

export type AppType = typeof app;
