import { describe, expect, it } from "bun:test";
import { Hono } from "hono";
import {
  csrfOriginGuard,
  getSessionCookieName,
  securityHeaders,
} from "../../middleware";
import {
  createOperatorAuthRoutes,
  createOperatorDrillsRoutes,
  createOperatorRadarRoutes,
  createMemoryOperatorAuthStore,
  createMemoryOperatorRadarStore,
  DRILL_BANNER_TEXT,
  hashOperatorPassword,
  type DrillChangedEvent,
  type DrillEmergencyAlertEvent,
  type DrillEmergencyClearedEvent,
} from "./index";

const APP_ORIGIN = "http://localhost:4321";

async function buildTestHarness(initialNowMs = Date.parse("2026-12-12T10:00:00.000Z")) {
  let currentNowMs = initialNowMs;
  const authStore = createMemoryOperatorAuthStore();
  const radarStore = createMemoryOperatorRadarStore();

  const adminPasswordHash = await hashOperatorPassword("AdminPusdalops#2026");
  const opPasswordHash = await hashOperatorPassword("OperatorShift#2026");

  const admin = await authStore.createOperator({
    username: "admin_pusdalops",
    displayName: "Admin Pusdalops",
    role: "admin",
    passwordHash: adminPasswordHash,
  });
  const operator = await authStore.createOperator({
    username: "petugas_jurnal",
    displayName: "Petugas Jaga",
    role: "operator",
    passwordHash: opPasswordHash,
  });

  const events: Array<
    DrillEmergencyAlertEvent | DrillEmergencyClearedEvent | DrillChangedEvent
  > = [];

  const app = new Hono();
  app.use("*", securityHeaders());
  app.use("/api/*", csrfOriginGuard({ appOrigin: APP_ORIGIN }));

  app.route(
    "/api/operator/auth",
    createOperatorAuthRoutes({
      store: authStore,
      isProd: false,
      now: () => currentNowMs,
    }),
  );
  app.route(
    "/api/operator/radar",
    createOperatorRadarRoutes({
      store: authStore,
      radarStore,
      isProd: false,
      now: () => currentNowMs,
    }),
  );
  app.route(
    "/api/operator/drills",
    createOperatorDrillsRoutes({
      store: authStore,
      radarStore,
      isProd: false,
      now: () => currentNowMs,
      onEmergencyAlert: (e) => {
        events.push(e);
      },
      onEmergencyCleared: (e) => {
        events.push(e);
      },
      onDrillChanged: (e) => {
        events.push(e);
      },
    }),
  );

  async function loginAs(username: string, password: string): Promise<string> {
    const res = await app.request("/api/operator/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: APP_ORIGIN,
      },
      body: JSON.stringify({ username, password }),
    });
    expect(res.status).toBe(200);
    const setCookie = res.headers.get("set-cookie") ?? "";
    const cookieName = getSessionCookieName("operator", false);
    const match = setCookie.match(new RegExp(`${cookieName}=([^;]+)`));
    expect(match).not.toBeNull();
    return `${cookieName}=${match![1]}`;
  }

  return {
    app,
    authStore,
    radarStore,
    admin,
    operator,
    events,
    loginAs,
    getNow: () => new Date(currentNowMs),
    advanceMs: (ms: number) => {
      currentNowMs += ms;
    },
  };
}

describe("RADAR-03: Operator Radar, Server-Side Privacy Lock, & Admin Drills API", () => {
  it("AC-RADAR-07: rejects unauthenticated requests with 401 and non-admin drill requests with 403", async () => {
    const h = await buildTestHarness();
    h.radarStore.seedVolcano({
      code: "BRO",
      name: "Bromo",
      lat: -7.942,
      lng: 112.95,
      statusLevel: 2,
      statusLabel: "Level II (Waspada)",
    });

    // Unauthenticated -> 401
    expect((await h.app.request("/api/operator/radar/overview")).status).toBe(401);
    expect((await h.app.request("/api/operator/radar/BRO")).status).toBe(401);
    expect(
      (
        await h.app.request("/api/operator/drills", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: APP_ORIGIN,
          },
          body: JSON.stringify({ volcano_code: "BRO", duration_minutes: 10 }),
        })
      ).status,
    ).toBe(401);

    // Non-admin operator: CAN read radar, CANNOT start/stop drills (403)
    const opCookie = await h.loginAs("petugas_jurnal", "OperatorShift#2026");

    const overviewRes = await h.app.request("/api/operator/radar/overview", {
      headers: { Cookie: opCookie },
    });
    expect(overviewRes.status).toBe(200);

    const broRes = await h.app.request("/api/operator/radar/BRO", {
      headers: { Cookie: opCookie },
    });
    expect(broRes.status).toBe(200);

    const startDrillRes = await h.app.request("/api/operator/drills", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: APP_ORIGIN,
        Cookie: opCookie,
      },
      body: JSON.stringify({ volcano_code: "BRO", duration_minutes: 10 }),
    });
    expect(startDrillRes.status).toBe(403);

    const stopDrillRes = await h.app.request("/api/operator/drills/some-id/stop", {
      method: "POST",
      headers: {
        Origin: APP_ORIGIN,
        Cookie: opCookie,
      },
    });
    expect(stopDrillRes.status).toBe(403);
  });

  it("AC-RADAR-01/02/03: locks coordinates on Level II volcano without drill, unlocks on Admin drill without altering official status, and re-locks on stop/expire", async () => {
    const h = await buildTestHarness();
    const now = h.getNow();

    h.radarStore.seedVolcano({
      code: "BRO",
      name: "Bromo",
      regency: "Probolinggo",
      province: "Jawa Timur",
      lat: -7.942,
      lng: 112.95,
      statusLevel: 2,
      statusLabel: "Level II (Waspada)",
      statusSince: new Date("2026-10-01T00:00:00.000Z"),
      fetchedAt: now,
      latestRecommendation: {
        source: "VAR",
        sourceRef: "VAR-BRO-1",
        publishedAt: now,
        recommendation: "Masyarakat tidak memasuki radius 1 km dari kawah aktif.",
        extracted: {
          main_radius_km: 1,
          zones: [{ type: "circle", radius_km: 1 }],
        },
        extractionStatus: "ok",
      },
    });

    h.radarStore.seedGeohazard("-7.950,112.950", {
      volcano: { indga: "III" },
      ground_movement: { unsur: "Menengah" },
    });

    // Seed 10 citizen devices around Bromo (3 vulnerable, 7 general)
    const vulns = [
      "elderly",
      "disability",
      "pregnant",
      "general",
      "general",
      "general",
      "general",
      "general",
      "general",
      "general",
    ] as const;

    for (let i = 0; i < 10; i++) {
      h.radarStore.seedDevice({
        id: `dev-bro-${i}`,
        publicTag: `B00${i}`,
        vulnerability: vulns[i]!,
        nearestVolcanoCode: "BRO",
        lat: -7.95 - i * 0.001,
        lng: 112.95 + i * 0.001,
        accuracyM: 12,
        distanceKm: 0.9 + i * 0.1,
        bearingDeg: 180,
        sectorName: "selatan",
        insidePrimaryZone: i < 2,
        inSectorWarning: false,
        gridKey: "-7.950,112.950",
        locationUpdatedAt: new Date(now.getTime() - i * 60_000),
        lastSeenAt: now,
        emergencyState: null,
      });
    }

    const adminCookie = await h.loginAs("admin_pusdalops", "AdminPusdalops#2026");

    // 1. Before Drill -> AC-RADAR-01: privacy_locked === true, pins === [], zero leaked coordinates
    const lockedRes = await h.app.request("/api/operator/radar/BRO", {
      headers: { Cookie: adminCookie },
    });
    expect(lockedRes.status).toBe(200);
    const lockedText = await lockedRes.text();
    const lockedJson = JSON.parse(lockedText);

    expect(lockedJson.privacy_locked).toBe(true);
    expect(lockedJson.pins).toEqual([]);
    expect(lockedJson.stats).toBeNull();
    expect(lockedJson.active_drill).toBeNull();
    expect(lockedJson.summary).toEqual({
      total_devices_24h: 10,
      vulnerable_count_24h: 3,
    });
    expect(lockedJson.volcano.official_status_level).toBe(2);
    expect(lockedJson.volcano.official_status_label).toBe("Level II (Waspada)");
    expect(lockedJson.volcano.primary_radius_km).toBe(1);
    expect(lockedText).not.toContain("B000");
    expect(lockedText).not.toContain("-7.95");
    expect(lockedJson.sources.provider).toBe("MAGMA Indonesia, PVMBG");
    expect(lockedJson.sources.disclaimer).toContain("bukan merupakan kanal peringatan resmi PVMBG");

    // 2. Admin triggers 10-minute Drill on BRO
    const startRes = await h.app.request("/api/operator/drills", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: APP_ORIGIN,
        Cookie: adminCookie,
      },
      body: JSON.stringify({ volcano_code: "BRO", duration_minutes: 10 }),
    });
    expect(startRes.status).toBe(201);
    const startJson = await startRes.json();

    expect(startJson.drill.is_drill).toBe(true);
    expect(startJson.drill.volcano_code).toBe("BRO");
    expect(startJson.drill.banner_text).toBe(DRILL_BANNER_TEXT);
    expect(startJson.drill.incident_ref).toBe(`DRILL-${startJson.drill.id}`);
    expect(startJson.official_volcano.official_status_level).toBe(2);
    expect(startJson.official_volcano.official_status_label).toBe("Level II (Waspada)");
    expect(startJson.sources.provider).toBe("MAGMA Indonesia, PVMBG");

    // C-RADAR-03: volcanoes.status_level MUST remain 2 in store!
    expect(h.radarStore.getVolcanoSnapshot("BRO")?.statusLevel).toBe(2);

    // SSE events broadcast for citizens & operators
    expect(h.events.some((e) => e.type === "emergency_alert" && e.volcano_code === "BRO" && e.is_drill)).toBe(true);
    expect(h.events.some((e) => e.type === "drill_changed" && e.action === "started" && e.volcano_code === "BRO")).toBe(true);

    // Audit log recorded
    expect(
      h.radarStore.getAuditLogs().some((a) => a.action === "drill.started" && a.target === startJson.drill.id),
    ).toBe(true);

    // 3. AC-RADAR-02 & AC-RADAR-03: Radar immediately unlocked with pins, while official_status stays Level II
    const unlockedRes = await h.app.request("/api/operator/radar/BRO", {
      headers: { Cookie: adminCookie },
    });
    expect(unlockedRes.status).toBe(200);
    const unlockedJson = await unlockedRes.json();

    expect(unlockedJson.privacy_locked).toBe(false);
    expect(unlockedJson.volcano.official_status_level).toBe(2);
    expect(unlockedJson.volcano.official_status_label).toBe("Level II (Waspada)");
    expect(unlockedJson.active_drill.is_drill).toBe(true);
    expect(unlockedJson.active_drill.id).toBe(startJson.drill.id);
    expect(unlockedJson.active_drill.banner_text).toBe(DRILL_BANNER_TEXT);
    expect(unlockedJson.pins).toHaveLength(10);
    expect(unlockedJson.pins[0].krb_level).toBe("KRB III");
    expect(unlockedJson.pins[0].landslide_class).toBe("Menengah");
    expect(unlockedJson.stats.by_vulnerability).toEqual({
      general: 7,
      elderly: 1,
      disability: 1,
      pregnant: 1,
    });
    expect(unlockedJson.stats.by_bucket.unresponsive).toBe(10);

    // 4. Starting a second drill closes the previous active drill automatically
    const secondStartRes = await h.app.request("/api/operator/drills", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: APP_ORIGIN,
        Cookie: adminCookie,
      },
      body: JSON.stringify({ volcano_code: "BRO", duration_minutes: 5 }),
    });
    expect(secondStartRes.status).toBe(201);
    const secondStartJson = await secondStartRes.json();
    expect(secondStartJson.closed_previous_drill_ids).toEqual([startJson.drill.id]);

    // 5. Admin stops the active drill -> SSE cleared + radar immediately re-locks!
    const stopRes = await h.app.request(
      `/api/operator/drills/${secondStartJson.drill.id}/stop`,
      {
        method: "POST",
        headers: {
          Origin: APP_ORIGIN,
          Cookie: adminCookie,
        },
      },
    );
    expect(stopRes.status).toBe(200);
    const stopJson = await stopRes.json();
    expect(stopJson.drill.stopped_at).not.toBeNull();
    expect(stopJson.already_stopped).toBe(false);
    expect(stopJson.official_volcano.official_status_level).toBe(2);

    expect(h.events.some((e) => e.type === "emergency_cleared" && e.drill_id === secondStartJson.drill.id)).toBe(true);
    expect(h.events.some((e) => e.type === "drill_changed" && e.action === "stopped" && e.drill_id === secondStartJson.drill.id)).toBe(true);

    const relockedRes = await h.app.request("/api/operator/radar/BRO", {
      headers: { Cookie: adminCookie },
    });
    const relockedJson = await relockedRes.json();
    expect(relockedJson.privacy_locked).toBe(true);
    expect(relockedJson.pins).toEqual([]);
  });

  it("auto-expires drill after duration_minutes and re-locks Level II radar", async () => {
    const h = await buildTestHarness();
    h.radarStore.seedVolcano({
      code: "BRO",
      name: "Bromo",
      lat: -7.942,
      lng: 112.95,
      statusLevel: 2,
      statusLabel: "Level II (Waspada)",
    });
    h.radarStore.seedDevice({
      id: "dev-1",
      publicTag: "A1B2",
      vulnerability: "elderly",
      nearestVolcanoCode: "BRO",
      lat: -7.95,
      lng: 112.95,
      accuracyM: 10,
      distanceKm: 1.0,
      bearingDeg: 180,
      sectorName: "selatan",
      insidePrimaryZone: true,
      inSectorWarning: false,
      gridKey: null,
      locationUpdatedAt: h.getNow(),
      lastSeenAt: h.getNow(),
      emergencyState: null,
    });

    const adminCookie = await h.loginAs("admin_pusdalops", "AdminPusdalops#2026");

    const startRes = await h.app.request("/api/operator/drills", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: APP_ORIGIN,
        Cookie: adminCookie,
      },
      body: JSON.stringify({ volcano_code: "BRO", duration_minutes: 5 }),
    });
    expect(startRes.status).toBe(201);

    // Advance 4 minutes -> still unlocked
    h.advanceMs(4 * 60_000);
    const midRes = await h.app.request("/api/operator/radar/BRO", {
      headers: { Cookie: adminCookie },
    });
    expect((await midRes.json()).privacy_locked).toBe(false);

    // Advance 2 more minutes (total 6 min > 5 min) -> expired & re-locked
    h.advanceMs(2 * 60_000);
    const expiredRes = await h.app.request("/api/operator/radar/BRO", {
      headers: { Cookie: adminCookie },
    });
    const expiredJson = await expiredRes.json();
    expect(expiredJson.privacy_locked).toBe(true);
    expect(expiredJson.pins).toEqual([]);
  });

  it("classifies 5 operator buckets + 15-min staleness decay on Level IV volcano and unlocks Level II with VEN within 24h", async () => {
    const h = await buildTestHarness();
    const now = h.getNow();
    const activeIncidentRef = "LIVE-L4-SMR-2026-12-10";

    h.radarStore.seedVolcano({
      code: "SMR",
      name: "Semeru",
      province: "Jawa Timur",
      lat: -8.108,
      lng: 112.922,
      statusLevel: 4,
      statusLabel: "Level IV (Awas)",
      statusSince: new Date("2026-12-10T00:00:00.000Z"),
      fetchedAt: now,
    });

    // Level II volcano WITH recent VEN (< 24h) -> unlocked!
    h.radarStore.seedVolcano({
      code: "MER",
      name: "Merapi",
      province: "DI Yogyakarta",
      lat: -7.541,
      lng: 110.446,
      statusLevel: 2,
      statusLabel: "Level II (Waspada)",
      venPublishedAt: new Date(now.getTime() - 2 * 60 * 60_000),
      fetchedAt: now,
    });

    // Seed 6 devices around SMR:
    // 1) need_help + stationary + live (5 min ago) -> need_help_active
    // 2) need_help + stationary + stale (16 min ago) -> need_help_stale (AC-RADAR-06)
    // 3) need_help + moving_away -> moving_or_evacuating
    // 4) need_help + auto_exited_zone -> safe_or_exited
    // 5) no response -> unresponsive
    // 6) older than 24h (25h ago) -> excluded from 24h radar!
    const deviceSpecs = [
      {
        id: "smr-1",
        tag: "H001",
        vuln: "elderly" as const,
        ageMs: 5 * 60_000,
        state: {
          incidentRef: activeIncidentRef,
          reportedStatus: "need_help" as const,
          mobilityState: "stationary" as const,
          displacementM: 20,
        },
      },
      {
        id: "smr-2",
        tag: "H002",
        vuln: "disability" as const,
        ageMs: 16 * 60_000,
        state: {
          incidentRef: activeIncidentRef,
          reportedStatus: "need_help" as const,
          mobilityState: "stationary" as const,
          displacementM: 0,
        },
      },
      {
        id: "smr-3",
        tag: "M003",
        vuln: "pregnant" as const,
        ageMs: 3 * 60_000,
        state: {
          incidentRef: activeIncidentRef,
          reportedStatus: "need_help" as const,
          mobilityState: "moving_away" as const,
          displacementM: 450,
        },
      },
      {
        id: "smr-4",
        tag: "S004",
        vuln: "general" as const,
        ageMs: 2 * 60_000,
        state: {
          incidentRef: activeIncidentRef,
          reportedStatus: "need_help" as const,
          mobilityState: "auto_exited_zone" as const,
          displacementM: 2100,
        },
      },
      {
        id: "smr-5",
        tag: "U005",
        vuln: "general" as const,
        ageMs: 1 * 60_000,
        state: null,
      },
      {
        id: "smr-old",
        tag: "OLD6",
        vuln: "general" as const,
        ageMs: 25 * 60 * 60_000,
        state: null,
      },
    ];

    for (const spec of deviceSpecs) {
      h.radarStore.seedDevice({
        id: spec.id,
        publicTag: spec.tag,
        vulnerability: spec.vuln,
        nearestVolcanoCode: "SMR",
        lat: -8.13,
        lng: 112.95,
        accuracyM: 15,
        distanceKm: 3.8,
        bearingDeg: 135,
        sectorName: "tenggara",
        insidePrimaryZone: true,
        inSectorWarning: true,
        gridKey: null,
        locationUpdatedAt: new Date(now.getTime() - spec.ageMs),
        lastSeenAt: now,
        emergencyState: spec.state
          ? {
              ...spec.state,
              reportedAt: new Date(now.getTime() - spec.ageMs),
              anchorLat: -8.13,
              anchorLng: 112.95,
              anchorDistanceKm: 3.5,
              reconfirmedAt: new Date(now.getTime() - spec.ageMs),
            }
          : null,
      });
    }

    h.radarStore.setStaleSources(["var"]);
    const opCookie = await h.loginAs("petugas_jurnal", "OperatorShift#2026");

    // Check SMR radar
    const smrRes = await h.app.request("/api/operator/radar/SMR", {
      headers: { Cookie: opCookie },
    });
    expect(smrRes.status).toBe(200);
    const smrJson = await smrRes.json();

    expect(smrJson.privacy_locked).toBe(false);
    expect(smrJson.active_incident_ref).toBe(activeIncidentRef);
    expect(smrJson.pins).toHaveLength(5); // excludes smr-old (> 24h)
    expect(smrJson.stats.by_bucket).toEqual({
      need_help_active: 1,
      need_help_stale: 1,
      moving_or_evacuating: 1,
      safe_or_exited: 1,
      unresponsive: 1,
    });
    expect(smrJson.stats.by_freshness).toEqual({ live: 4, stale: 1 });
    expect(smrJson.sources.stale).toBe(true);
    expect(smrJson.sources.stale_sources).toEqual(["var"]);

    const stalePin = smrJson.pins.find((p: { public_tag: string }) => p.public_tag === "H002");
    expect(stalePin.freshness).toBe("stale");
    expect(stalePin.location_age_sec).toBe(16 * 60);
    expect(stalePin.emergency.effective_bucket).toBe("need_help_stale");

    // Check MER (Level II with VEN < 24h -> unlocked!)
    const merRes = await h.app.request("/api/operator/radar/MER", {
      headers: { Cookie: opCookie },
    });
    expect(merRes.status).toBe(200);
    const merJson = await merRes.json();
    expect(merJson.privacy_locked).toBe(false);
    expect(merJson.volcano.has_ven_24h).toBe(true);

    // Check overview endpoint
    const overviewRes = await h.app.request("/api/operator/radar/overview", {
      headers: { Cookie: opCookie },
    });
    expect(overviewRes.status).toBe(200);
    const overviewJson = await overviewRes.json();
    expect(overviewJson.critical_volcanoes).toHaveLength(2);
    expect(overviewJson.active_alerts_total).toBe(1); // SMR Level IV
    expect(overviewJson.total_devices_24h).toBe(5);
    expect(overviewJson.volcanoes[0].code).toBe("SMR");
    expect(overviewJson.sources.provider).toBe("MAGMA Indonesia, PVMBG");
  });

  it("validates params & body strictly and returns 400/404 appropriately", async () => {
    const h = await buildTestHarness();
    const adminCookie = await h.loginAs("admin_pusdalops", "AdminPusdalops#2026");

    // Invalid volcano code format -> 400
    const badCode = await h.app.request("/api/operator/radar/invalid-code!", {
      headers: { Cookie: adminCookie },
    });
    expect(badCode.status).toBe(400);

    // Unknown volcano code -> 404
    const notFound = await h.app.request("/api/operator/radar/ZZZ", {
      headers: { Cookie: adminCookie },
    });
    expect(notFound.status).toBe(404);

    // Invalid drill duration (7 not in 5|10|15) -> 400
    const badDuration = await h.app.request("/api/operator/drills", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: APP_ORIGIN,
        Cookie: adminCookie,
      },
      body: JSON.stringify({ volcano_code: "BRO", duration_minutes: 7 }),
    });
    expect(badDuration.status).toBe(400);

    // Unknown volcano in drill start -> 404
    const missingVolcanoDrill = await h.app.request("/api/operator/drills", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: APP_ORIGIN,
        Cookie: adminCookie,
      },
      body: JSON.stringify({ volcano_code: "ZZZ", duration_minutes: 10 }),
    });
    expect(missingVolcanoDrill.status).toBe(404);

    // Unknown drill id in stop -> 404
    const missingStop = await h.app.request("/api/operator/drills/nonexistent/stop", {
      method: "POST",
      headers: {
        Origin: APP_ORIGIN,
        Cookie: adminCookie,
      },
    });
    expect(missingStop.status).toBe(404);
  });
});
