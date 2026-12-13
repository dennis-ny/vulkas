import { describe, expect, it } from "bun:test";
import { Hono } from "hono";
import {
  getSessionCookieName,
  hashSessionToken,
  securityHeaders,
} from "../middleware";
import { createMemoryCitizenStore } from "../routes/citizen";
import {
  createMemoryOperatorAuthStore,
  hashOperatorPassword,
} from "../routes/operator";
import {
  createEventRoutes,
  createSseBroadcastHub,
  SSE_HEARTBEAT_INTERVAL_MS,
  type SseMessage,
} from "./index";

async function readUntil(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  predicate: (accumulated: string) => boolean,
  timeoutMs = 1000,
): Promise<string> {
  const decoder = new TextDecoder();
  let acc = "";
  const deadline = Date.now() + timeoutMs;

  while (!predicate(acc)) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw new Error(`Timed out waiting for SSE chunk. Received so far:\n${acc}`);
    }
    const result = await Promise.race([
      reader.read(),
      new Promise<"timeout">((resolve) =>
        setTimeout(() => resolve("timeout"), remaining),
      ),
    ]);
    if (result === "timeout") {
      throw new Error(`Timed out waiting for SSE chunk. Received so far:\n${acc}`);
    }
    if (result.done) break;
    acc += decoder.decode(result.value, { stream: true });
  }
  return acc;
}

describe("CORE-06: SseBroadcastHub unit tests", () => {
  it("mengelompokkan warga berdasarkan nearestVolcanoCode, memindahkan saat berpindah gunung, dan membersihkan listener", () => {
    expect(SSE_HEARTBEAT_INTERVAL_MS).toBe(20_000);

    const hub = createSseBroadcastHub();
    const smrReceived: SseMessage[] = [];
    const broReceived: SseMessage[] = [];
    const opReceived: SseMessage[] = [];

    const unsubSmr = hub.subscribeCitizen({
      deviceId: "dev-smr",
      volcanoCode: "SMR",
      send: (m) => {
        smrReceived.push(m);
      },
    });
    const unsubBro = hub.subscribeCitizen({
      deviceId: "dev-bro",
      volcanoCode: "BRO",
      send: (m) => {
        broReceived.push(m);
      },
    });
    const unsubOp = hub.subscribeOperator({
      operatorId: "op-1",
      send: (m) => {
        opReceived.push(m);
      },
    });

    expect(hub.stats()).toEqual({
      citizenConnections: 2,
      operatorConnections: 1,
      byVolcano: { SMR: 1, BRO: 1 },
    });

    // Broadcast ke SMR hanya diterima oleh warga SMR
    const deliveredCitizen = hub.broadcastToVolcano("smr", "emergency_alert", {
      volcano_code: "SMR",
      is_drill: true,
    });
    expect(deliveredCitizen).toBe(1);
    expect(smrReceived).toHaveLength(1);
    expect(smrReceived[0]!.event).toBe("emergency_alert");
    expect(broReceived).toHaveLength(0);

    // Pindahkan dev-bro ke SMR secara dinamis
    hub.updateCitizenVolcano("dev-bro", "SMR");
    expect(hub.stats().byVolcano).toEqual({ SMR: 2 });

    const deliveredAfterMove = hub.broadcastToVolcano(
      "SMR",
      "emergency_cleared",
      { volcano_code: "SMR" },
    );
    expect(deliveredAfterMove).toBe(2);
    expect(broReceived).toHaveLength(1);

    // Broadcast ke operator
    expect(hub.broadcastToOperators("drill_changed", { action: "started" })).toBe(1);
    expect(opReceived).toHaveLength(1);

    // Unsubscribe membersihkan semua listener
    unsubSmr();
    unsubBro();
    unsubOp();
    expect(hub.stats()).toEqual({
      citizenConnections: 0,
      operatorConnections: 0,
      byVolcano: {},
    });
  });

  it("broadcastToVolcanoZone hanya mengirim ke perangkat di dalam zona bahaya (radius/sektor), bukan seluruh 40 km", () => {
    const hub = createSseBroadcastHub();
    const inZoneMsgs: SseMessage[] = [];
    const outZoneMsgs: SseMessage[] = [];

    const unsubIn = hub.subscribeCitizen({
      deviceId: "dev-in",
      volcanoCode: "SMR",
      inHazardZone: true,
      send: (m) => {
        inZoneMsgs.push(m);
      },
    });
    const unsubOut = hub.subscribeCitizen({
      deviceId: "dev-out",
      volcanoCode: "SMR",
      inHazardZone: false,
      send: (m) => {
        outZoneMsgs.push(m);
      },
    });

    const sent = hub.broadcastToVolcanoZone("SMR", "emergency_alert", {
      incident_ref: "DRILL-ZONE-1",
    });
    expect(sent).toBe(1);
    expect(inZoneMsgs).toHaveLength(1);
    expect(outZoneMsgs).toHaveLength(0);

    // Warga pindah masuk zona (sektor lava / radius) -> updateCitizenVolcano mengaktifkan inHazardZone
    hub.updateCitizenVolcano("dev-out", "SMR", true);
    const sentAfterEnter = hub.broadcastToVolcanoZone("SMR", "emergency_alert", {
      incident_ref: "DRILL-ZONE-2",
    });
    expect(sentAfterEnter).toBe(2);
    expect(outZoneMsgs).toHaveLength(1);

    unsubIn();
    unsubOut();
  });
});

describe("CORE-06: HTTP streamSSE /api/events/citizen & /api/events/operator", () => {
  it("menolak request tanpa sesi (401), mengirim event SMR hanya ke warga SMR & semua operator (< 1 dtk), mengirim : ping, dan bersih saat abort", async () => {
    const hub = createSseBroadcastHub();
    const citizenStore = createMemoryCitizenStore();
    const operatorStore = createMemoryOperatorAuthStore();
    const now = new Date("2026-12-12T10:00:00.000Z");

    // Seed 2 citizen devices (SMR & BRO)
    const tokenSmr = "citizen-token-smr-001";
    const devSmr = await citizenStore.createDevice({
      sessionTokenHash: hashSessionToken(tokenSmr),
      publicTag: "S001",
      vulnerability: "elderly",
      consentGivenAt: now,
      now,
    });
    await citizenStore.updateDeviceLocation(devSmr.id, {
      nearestVolcanoCode: "SMR",
      lat: -8.13,
      lng: 112.95,
      accuracyM: 10,
      distanceKm: 4.1,
      bearingDeg: 135,
      sectorName: "tenggara",
      insidePrimaryZone: true,
      inSectorWarning: true,
      gridKey: "-8.130,112.950",
      locationUpdatedAt: now,
      lastSeenAt: now,
    });

    const tokenBro = "citizen-token-bro-002";
    const devBro = await citizenStore.createDevice({
      sessionTokenHash: hashSessionToken(tokenBro),
      publicTag: "B002",
      vulnerability: "general",
      consentGivenAt: now,
      now,
    });
    await citizenStore.updateDeviceLocation(devBro.id, {
      nearestVolcanoCode: "BRO",
      lat: -7.95,
      lng: 112.95,
      accuracyM: 12,
      distanceKm: 1.2,
      bearingDeg: 180,
      sectorName: "selatan",
      insidePrimaryZone: false,
      inSectorWarning: false,
      gridKey: "-7.950,112.950",
      locationUpdatedAt: now,
      lastSeenAt: now,
    });

    // Seed 2 operators + active sessions
    const pwdHash = await hashOperatorPassword("OperatorSse#2026");
    const op1 = await operatorStore.createOperator({
      username: "op_sse_1",
      displayName: "Operator 1",
      role: "operator",
      passwordHash: pwdHash,
    });
    const op2 = await operatorStore.createOperator({
      username: "op_sse_2",
      displayName: "Operator 2",
      role: "admin",
      passwordHash: pwdHash,
    });
    const opToken1 = "operator-token-sse-1";
    const opToken2 = "operator-token-sse-2";
    await operatorStore.createSession({
      operatorId: op1.id,
      tokenHash: hashSessionToken(opToken1),
      now,
    });
    await operatorStore.createSession({
      operatorId: op2.id,
      tokenHash: hashSessionToken(opToken2),
      now,
    });

    const app = new Hono();
    app.use("*", securityHeaders());
    app.route(
      "/api/events",
      createEventRoutes({
        hub,
        citizenStore,
        operatorAuthStore: operatorStore,
        isProd: false,
        heartbeatMs: 40, // Dipercepat untuk verifikasi : ping di unit test
        now: () => now.getTime(),
      }),
    );

    // 1. Unauthenticated -> 401
    expect((await app.request("/api/events/citizen")).status).toBe(401);
    expect((await app.request("/api/events/operator")).status).toBe(401);

    const citizenCookieName = getSessionCookieName("citizen", false);
    const operatorCookieName = getSessionCookieName("operator", false);

    // 2. Buka 4 stream SSE paralel (SMR citizen, BRO citizen, Operator 1, Operator 2)
    const abortSmr = new AbortController();
    const abortBro = new AbortController();
    const abortOp1 = new AbortController();
    const abortOp2 = new AbortController();

    const [resSmr, resBro, resOp1, resOp2] = await Promise.all([
      app.request("/api/events/citizen", {
        headers: { Cookie: `${citizenCookieName}=${tokenSmr}` },
        signal: abortSmr.signal,
      }),
      app.request("/api/events/citizen", {
        headers: { Cookie: `${citizenCookieName}=${tokenBro}` },
        signal: abortBro.signal,
      }),
      app.request("/api/events/operator", {
        headers: { Cookie: `${operatorCookieName}=${opToken1}` },
        signal: abortOp1.signal,
      }),
      app.request("/api/events/operator", {
        headers: { Cookie: `${operatorCookieName}=${opToken2}` },
        signal: abortOp2.signal,
      }),
    ]);

    expect(resSmr.status).toBe(200);
    expect(resSmr.headers.get("content-type")).toContain("text/event-stream");
    expect(resSmr.headers.get("cache-control")).toContain("no-cache");
    expect(resSmr.headers.get("x-accel-buffering")).toBe("no");

    const readerSmr = resSmr.body!.getReader();
    const readerBro = resBro.body!.getReader();
    const readerOp1 = resOp1.body!.getReader();
    const readerOp2 = resOp2.body!.getReader();

    // Tunggu seluruh stream terhubung (: connected)
    await Promise.all([
      readUntil(readerSmr, (s) => s.includes(": connected")),
      readUntil(readerBro, (s) => s.includes(": connected")),
      readUntil(readerOp1, (s) => s.includes(": connected")),
      readUntil(readerOp2, (s) => s.includes(": connected")),
    ]);

    expect(hub.stats()).toEqual({
      citizenConnections: 2,
      operatorConnections: 2,
      byVolcano: { SMR: 1, BRO: 1 },
    });

    // 3. AC: Broadcast event SMR -> diterima seketika (< 1 detik) oleh warga SMR & semua operator
    const startMs = Date.now();
    hub.broadcastToVolcano("SMR", "emergency_alert", {
      volcano_code: "SMR",
      incident_ref: "DRILL-TEST-1",
      is_drill: true,
    });
    hub.broadcastToOperators("drill_changed", {
      volcano_code: "SMR",
      action: "started",
    });

    const [smrChunk, op1Chunk, op2Chunk, broPingChunk] = await Promise.all([
      readUntil(readerSmr, (s) => s.includes("DRILL-TEST-1"), 900),
      readUntil(readerOp1, (s) => s.includes("drill_changed"), 900),
      readUntil(readerOp2, (s) => s.includes("drill_changed"), 900),
      // Sementara warga BRO hanya menerima komentar : ping (BUKAN alert SMR!)
      readUntil(readerBro, (s) => s.includes(": ping"), 900),
    ]);

    const elapsedMs = Date.now() - startMs;
    expect(elapsedMs).toBeLessThan(1000);
    expect(smrChunk).toContain("event: emergency_alert");
    expect(smrChunk).toContain('"volcano_code":"SMR"');
    expect(op1Chunk).toContain("event: drill_changed");
    expect(op2Chunk).toContain("event: drill_changed");
    expect(broPingChunk).toContain(": ping");
    expect(broPingChunk).not.toContain("DRILL-TEST-1");
    expect(broPingChunk).not.toContain("emergency_alert");

    // 4. Putus semua koneksi -> listener dibersihkan (0 koneksi tersisa)
    abortSmr.abort();
    abortBro.abort();
    abortOp1.abort();
    abortOp2.abort();
    await Promise.all([
      readerSmr.cancel(),
      readerBro.cancel(),
      readerOp1.cancel(),
      readerOp2.cancel(),
    ]);

    // Tunggu 1 tick agar handler onAbort selesai dieksekusi
    await new Promise((r) => setTimeout(r, 20));
    expect(hub.stats()).toEqual({
      citizenConnections: 0,
      operatorConnections: 0,
      byVolcano: {},
    });
  });
});
