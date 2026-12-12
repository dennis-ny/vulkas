import { describe, expect, it } from "bun:test";
import { app } from "./app";

describe("GET /api/health", () => {
  it("returns ok health status without leaking secrets", async () => {
    const res = await app.request("/api/health");
    expect(res.status).toBe(200);

    const body = (await res.json()) as Record<string, unknown>;
    expect(body.ok).toBe(true);
    expect(body.db).toBe(false);
    expect(["LIVE API", "SNAPSHOT LOKAL"]).toContain(body.mode as string);
    expect(Object.keys(body).sort()).toEqual(["db", "mode", "ok"]);
  });
});
