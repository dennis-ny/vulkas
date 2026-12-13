import { zValidator } from "@hono/zod-validator";
import {
  accuracyMSchema,
  formatCircleCode,
  gridKey,
  indonesiaLatSchema,
  indonesiaLngSchema,
  OFFICIAL_ATTRIBUTION,
  pinLabelSchema,
  safetyStatusSchema,
  VOLCANO_LEVEL_LABELS,
} from "@vulkas/shared";
import type { Context, Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import { buildSources } from "../../magma/sources";
import {
  buildRiskProfile,
  type GeohazardCacheManager,
  type RiskProfile,
} from "../../risk";
import {
  EMERGENCY_DURATION_DAYS,
  MAX_FIXED_PINS,
  type CircleStateSnapshot,
  type CircleStateStore,
  type LastLocationRecord,
} from "./state-store";
import type { MemberRecord } from "./store";

export const RECORDED_AT_MAX_PAST_MS = 24 * 60 * 60_000; // 24 jam
export const RECORDED_AT_MAX_FUTURE_MS = 2 * 60_000; // 2 menit toleransi jam HP
export const GEOHAZARD_FETCH_TIMEOUT_MS = 5_000;
export const CIRCLE_LOCATION_RATE_LIMIT_MS = 20_000; // 1 per 20 detik per sesi
export const LOCATION_STALE_24H_MS = 24 * 60 * 60_000;

const idParamSchema = z.string().trim().min(1).max(128);

const locationBodySchema = z
  .object({
    lat: indonesiaLatSchema,
    lng: indonesiaLngSchema,
    accuracy_m: accuracyMSchema.optional(),
    recorded_at: z.string().datetime({ offset: true }),
  })
  .strict();

const checkinBodySchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("gps"),
      lat: indonesiaLatSchema,
      lng: indonesiaLngSchema,
      accuracy_m: accuracyMSchema.optional(),
      recorded_at: z.string().datetime({ offset: true }),
    })
    .strict(),
  z
    .object({
      type: z.literal("pin"),
      pin_id: idParamSchema,
    })
    .strict(),
]);

const safetyStatusBodySchema = z
  .object({
    member_id: idParamSchema,
    status: safetyStatusSchema,
  })
  .strict();

const createPinBodySchema = z
  .object({
    label: pinLabelSchema,
    lat: indonesiaLatSchema,
    lng: indonesiaLngSchema,
  })
  .strict();

const patchPinBodySchema = z
  .object({
    label: pinLabelSchema.optional(),
    lat: indonesiaLatSchema.optional(),
    lng: indonesiaLngSchema.optional(),
  })
  .strict()
  .refine(
    (d) => d.label !== undefined || d.lat !== undefined || d.lng !== undefined,
    { message: "Minimal satu field perubahan wajib diisi." },
  )
  .refine((d) => (d.lat === undefined) === (d.lng === undefined), {
    message: "Koordinat lat dan lng harus diisi berpasangan.",
  });

const SAFETY_LABELS_ID: Readonly<Record<"safe" | "evacuating" | "need_help", string>> = {
  safe: "Aman",
  evacuating: "Sedang Mengungsi",
  need_help: "Butuh Bantuan",
};

function validationError(
  result: { success: boolean; error?: z.ZodError },
  c: Context,
) {
  if (!result.success) {
    return c.json(
      {
        error: "VALIDATION_ERROR",
        message:
          result.error?.issues[0]?.message ??
          "Data yang dikirim tidak valid.",
      },
      400,
    );
  }
}

function validateRecordedAt(rawIso: string, nowMs: number): Date | null {
  const parsed = new Date(rawIso);
  if (Number.isNaN(parsed.getTime())) return null;
  const ms = parsed.getTime();
  if (ms < nowMs - RECORDED_AT_MAX_PAST_MS) return null;
  if (ms > nowMs + RECORDED_AT_MAX_FUTURE_MS) return null;
  return parsed;
}

async function ensureGeohazardWithTimeout(
  cache: GeohazardCacheManager,
  lat: number,
  lng: number,
  timeoutMs = GEOHAZARD_FETCH_TIMEOUT_MS,
): Promise<void> {
  try {
    await Promise.race([
      cache.ensureFresh(lat, lng),
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  } catch {
    // Tetap simpan lokasi/pin meski cache geohazard gagal diambil
  }
}

function formatWibDateTime(date: Date): string {
  try {
    return `${new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Jakarta",
      hour12: false,
    }).format(date)} WIB`;
  } catch {
    return date.toISOString();
  }
}

function formatWibDate(date: Date): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Jakarta",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function formatWibDateStr(raw: string): string {
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())
    ? `${raw.trim()}T00:00:00+07:00`
    : raw;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return raw;
  return formatWibDate(parsed);
}

function formatWibTime(date: Date): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Jakarta",
      hour12: false,
    }).format(date);
  } catch {
    return date.toISOString().slice(11, 16);
  }
}

interface BuiltCircleState {
  payload: Record<string, unknown>;
  shareText: string;
}

function buildStateAndShareText(
  snap: CircleStateSnapshot,
  caller: MemberRecord,
  nowDate: Date,
): BuiltCircleState {
  const nowMs = nowDate.getTime();
  const memberById = new Map(snap.members.map((m) => [m.id, m]));
  const pinById = new Map(snap.fixedPins.map((p) => [p.id, p]));

  let latestDataAt: Date | null = null;
  for (const v of snap.volcanoes) {
    if (!latestDataAt || v.fetchedAt.getTime() > latestDataAt.getTime()) {
      latestDataAt = v.fetchedAt;
    }
  }
  for (const g of snap.geohazardByGridKey.values()) {
    if (!latestDataAt || g.fetchedAt.getTime() > latestDataAt.getTime()) {
      latestDataAt = g.fetchedAt;
    }
  }

  const membersOut = snap.members.map((m) => {
    const loc: LastLocationRecord | null = m.lastLocation;
    const resolvedLat: number | null = loc?.lat ?? null;
    const resolvedLng: number | null = loc?.lng ?? null;
    const effectiveRecordedAt: Date | null = loc?.recordedAt ?? null;
    const pinLabel: string | null =
      loc?.source === "pin" && loc.pinId
        ? (pinById.get(loc.pinId)?.label ?? null)
        : null;

    const locationAgeMs = effectiveRecordedAt
      ? Math.max(0, nowMs - effectiveRecordedAt.getTime())
      : null;

    let riskProfile: RiskProfile | null = null;
    if (resolvedLat !== null && resolvedLng !== null) {
      const gk = gridKey(resolvedLat, resolvedLng);
      const geoEntry = snap.geohazardByGridKey.get(gk) ?? null;
      riskProfile = buildRiskProfile(
        resolvedLat,
        resolvedLng,
        {
          geohazardPayload: geoEntry?.payload ?? null,
          geohazardFetchedAt: geoEntry?.fetchedAt ?? null,
          volcanoes: snap.volcanoes,
        },
        {
          nickname: m.nickname,
          source: loc?.source === "pin" ? "pin" : "gps",
          pinLabel,
          locationAgeMs,
        },
      );
    }

    const safety = m.safetyStatus
      ? {
          status: m.safetyStatus.status,
          label: SAFETY_LABELS_ID[m.safetyStatus.status],
          reported_by_id: m.safetyStatus.reportedBy,
          reported_by_nickname: m.safetyStatus.reportedBy
            ? (memberById.get(m.safetyStatus.reportedBy)?.nickname ?? null)
            : null,
          created_at: m.safetyStatus.createdAt.toISOString(),
        }
      : null;

    return {
      id: m.id,
      nickname: m.nickname,
      role: m.role,
      is_me: m.id === caller.id,
      last_seen_at: m.lastSeenAt.toISOString(),
      location: loc
        ? {
            source: loc.source === "pin" ? ("pin" as const) : ("gps" as const),
            lat: resolvedLat,
            lng: resolvedLng,
            accuracy_m: loc.accuracyM,
            pin_id: loc.pinId,
            pin_label: pinLabel,
            recorded_at: loc.recordedAt.toISOString(),
            age_ms: locationAgeMs,
            stale_24h:
              locationAgeMs !== null && locationAgeMs > LOCATION_STALE_24H_MS,
          }
        : null,
      safety_status: safety,
      risk_profile: riskProfile,
    };
  });

  const pinsOut = snap.fixedPins.map((p) => {
    const gk = gridKey(p.lat, p.lng);
    const geoEntry = snap.geohazardByGridKey.get(gk) ?? null;
    const riskProfile = buildRiskProfile(
      p.lat,
      p.lng,
      {
        geohazardPayload: geoEntry?.payload ?? null,
        geohazardFetchedAt: geoEntry?.fetchedAt ?? null,
        volcanoes: snap.volcanoes,
      },
      { nickname: p.label, source: "gps" },
    );
    return {
      id: p.id,
      label: p.label,
      lat: p.lat,
      lng: p.lng,
      created_by: p.createdBy,
      created_at: p.createdAt.toISOString(),
      risk_profile: riskProfile,
    };
  });

  const emergencyActive = Boolean(
    snap.circle.emergencyUntil &&
      snap.circle.emergencyUntil.getTime() > nowMs,
  );
  const emergencyVolcano = snap.circle.emergencyVolcanoCode
    ? snap.volcanoes.find((v) => v.code === snap.circle.emergencyVolcanoCode) ??
      null
    : null;

  const emergencyStartedAt = snap.circle.emergencyUntil
    ? new Date(snap.circle.emergencyUntil.getTime() - EMERGENCY_DURATION_DAYS * 86_400_000)
    : null;
  const levelSince = emergencyVolcano?.statusSince ?? emergencyStartedAt;
  const radarIncidentRef =
    emergencyStartedAt && levelSince &&
    emergencyVolcano?.statusLevel === 4 &&
    snap.circle.emergencyReason === `Status naik ke ${VOLCANO_LEVEL_LABELS[4]}` &&
    levelSince <= emergencyStartedAt
      ? `LIVE-L4-${emergencyVolcano.code}-${levelSince.toISOString().slice(0, 10)}`
      : null;

  const adminCount = snap.members.filter((m) => m.role === "admin").length;
  const sources = buildSources({
    updatedAt: latestDataAt ?? nowDate,
    staleSources: snap.staleSources,
  });

  // Ringkasan teks WhatsApp (Bagian 7.12) — BEBAS koordinat mentah lat/lng!
  const lines: string[] = [
    `Lingkar Aman — ${snap.circle.name} (per ${formatWibDateTime(nowDate)})`,
  ];
  for (const m of membersOut) {
    if (m.safety_status) {
      const reporter = m.safety_status.reported_by_nickname
        ? ` ${m.safety_status.reported_by_nickname},`
        : "";
      const timeStr = formatWibTime(new Date(m.safety_status.created_at));
      lines.push(
        `• ${m.nickname} — ${m.safety_status.label} (dilaporkan${reporter} ${timeStr})`,
      );
    } else if (m.risk_profile) {
      lines.push(`• ${m.risk_profile.status_line}`);
    } else {
      lines.push(`• ${m.nickname} — Lokasi belum dibagikan`);
    }
  }

  const primaryRisk =
    membersOut.find((m) => m.risk_profile?.volcano)?.risk_profile ??
    pinsOut.find((p) => p.risk_profile?.volcano)?.risk_profile ??
    null;

  if (emergencyVolcano) {
    const sincePart = emergencyVolcano.statusSince
      ? ` sejak ${formatWibDate(emergencyVolcano.statusSince)}`
      : "";
    const recPart = emergencyVolcano.latestRecommendation
      ? `; rekomendasi ${emergencyVolcano.latestRecommendation.source} ${formatWibDate(emergencyVolcano.latestRecommendation.publishedAt)}`
      : "";
    lines.push(
      `Sumber: ${OFFICIAL_ATTRIBUTION.provider} — G. ${emergencyVolcano.name} ${emergencyVolcano.statusLabel ?? `Level ${emergencyVolcano.statusLevel}`}${sincePart}${recPart}.`,
    );
  } else if (primaryRisk?.volcano) {
    const sincePart = primaryRisk.volcano.status_since
      ? ` sejak ${formatWibDateStr(primaryRisk.volcano.status_since)}`
      : "";
    const recPart = primaryRisk.recommendation
      ? `; rekomendasi ${primaryRisk.recommendation.source} ${formatWibDateStr(primaryRisk.recommendation.published_at)}`
      : "";
    lines.push(
      `Sumber: ${OFFICIAL_ATTRIBUTION.provider} — G. ${primaryRisk.volcano.name} ${primaryRisk.volcano.status_label}${sincePart}${recPart}.`,
    );
  } else {
    lines.push(`Sumber: ${OFFICIAL_ATTRIBUTION.provider}`);
  }
  lines.push(OFFICIAL_ATTRIBUTION.disclaimer);

  const payload = {
    circle: {
      id: snap.circle.id,
      name: snap.circle.name,
      ...(caller.role === "admin"
        ? { code: formatCircleCode(snap.circle.code) }
        : {}),
      needs_second_admin_hint: adminCount === 1 && snap.members.length >= 2,
    },
    me: {
      id: caller.id,
      nickname: caller.nickname,
      role: caller.role,
    },
    emergency: emergencyActive
      ? {
          active: true,
          until: snap.circle.emergencyUntil!.toISOString(),
          volcano_code: snap.circle.emergencyVolcanoCode,
          volcano_name: emergencyVolcano?.name ?? snap.circle.emergencyVolcanoCode,
          reason: snap.circle.emergencyReason,
          radar_incident_ref: radarIncidentRef,
          banner_text: `Aktivitas G. ${emergencyVolcano?.name ?? snap.circle.emergencyVolcanoCode ?? "terdekat"} meningkat (${snap.circle.emergencyReason ?? "peringatan"}). Buka aplikasi dan laporkan kondisi Anda.`,
        }
      : {
          active: false,
          until: null,
          volcano_code: null,
          volcano_name: null,
          reason: null,
          banner_text: null,
        },
    members: membersOut,
    fixed_pins: pinsOut,
    ...(caller.role === "admin"
      ? {
          pending_requests: snap.pendingRequests.map((r) => ({
            id: r.id,
            type: r.type,
            nickname: r.nickname,
            verification_code: r.verificationCode,
            device_label: r.deviceLabel,
            created_at: r.createdAt.toISOString(),
            old_device_active_recently: r.oldDeviceActiveRecently,
            old_device_last_seen_at: r.oldDeviceLastSeenAt
              ? r.oldDeviceLastSeenAt.toISOString()
              : null,
          })),
        }
      : {}),
    sources,
  };

  return { payload, shareText: lines.join("\n") };
}

export interface RegisterCircleStateRoutesDeps {
  stateStore: CircleStateStore;
  geohazardCache: GeohazardCacheManager;
  now: () => number;
  locationRateLimitMs: number;
  requireActiveMember: (c: Context) => Promise<
    | { ok: true; session: { id: string }; member: MemberRecord }
    | { ok: false; response: Response }
  >;
  stateRateLimiter?: MiddlewareHandler;
  memberActionRateLimiter?: MiddlewareHandler;
}

const noopMiddleware: MiddlewareHandler = async (_c, next) => {
  await next();
};

export function registerCircleStateRoutes(
  router: Hono,
  deps: RegisterCircleStateRoutesDeps,
) {
  const {
    stateStore,
    geohazardCache,
    now,
    locationRateLimitMs,
    requireActiveMember,
    stateRateLimiter = noopMiddleware,
    memberActionRateLimiter = noopMiddleware,
  } = deps;

  const lastLocationBySession = new Map<string, number>();

  function checkLocationThrottle(sessionId: string): boolean {
    if (locationRateLimitMs <= 0) return true;
    const t = now();
    const prev = lastLocationBySession.get(sessionId);
    if (prev !== undefined && t - prev < locationRateLimitMs) {
      return false;
    }
    lastLocationBySession.set(sessionId, t);
    return true;
  }

  // ── POST /api/circles/location ───────────────────────────────────────
  router.post(
    "/location",
    zValidator("json", locationBodySchema, validationError),
    async (c) => {
      const auth = await requireActiveMember(c);
      if (!auth.ok) return auth.response;

      if (!checkLocationThrottle(auth.session.id)) {
        return c.json(
          {
            error: "RATE_LIMITED",
            message: "Terlalu cepat mengirim lokasi. Coba lagi beberapa detik.",
          },
          429,
        );
      }

      const body = c.req.valid("json");
      const recordedAt = validateRecordedAt(body.recorded_at, now());
      if (!recordedAt) {
        return c.json(
          {
            error: "VALIDATION_ERROR",
            message:
              "Waktu pengambilan lokasi (recorded_at) harus dalam 24 jam terakhir dan maksimal +2 menit dari waktu server.",
          },
          400,
        );
      }

      await stateStore.upsertMemberLocation({
        circleId: auth.member.circleId,
        memberId: auth.member.id,
        source: "gps",
        lat: body.lat,
        lng: body.lng,
        accuracyM: body.accuracy_m ?? null,
        pinId: null,
        withMemberId: null,
        reportedBy: auth.member.id,
        recordedAt,
      });

      await ensureGeohazardWithTimeout(geohazardCache, body.lat, body.lng);
      return c.body(null, 204);
    },
  );

  // ── POST /api/circles/checkin (gps | pin) ────────────────────────────
  router.post(
    "/checkin",
    zValidator("json", checkinBodySchema, validationError),
    async (c) => {
      const auth = await requireActiveMember(c);
      if (!auth.ok) return auth.response;

      if (!checkLocationThrottle(auth.session.id)) {
        return c.json(
          {
            error: "RATE_LIMITED",
            message: "Terlalu cepat melakukan check-in. Coba lagi beberapa detik.",
          },
          429,
        );
      }

      const body = c.req.valid("json");
      const nowDate = new Date(now());

      if (body.type === "gps") {
        const recordedAt = validateRecordedAt(body.recorded_at, nowDate.getTime());
        if (!recordedAt) {
          return c.json(
            {
              error: "VALIDATION_ERROR",
              message:
                "Waktu pengambilan lokasi (recorded_at) harus dalam 24 jam terakhir dan maksimal +2 menit dari waktu server.",
            },
            400,
          );
        }

        await stateStore.upsertMemberLocation({
          circleId: auth.member.circleId,
          memberId: auth.member.id,
          source: "gps",
          lat: body.lat,
          lng: body.lng,
          accuracyM: body.accuracy_m ?? null,
          pinId: null,
          withMemberId: null,
          reportedBy: auth.member.id,
          recordedAt,
        });
        await ensureGeohazardWithTimeout(geohazardCache, body.lat, body.lng);
        return c.body(null, 204);
      }

      // body.type === "pin"
      const pin = await stateStore.getFixedPin(
        auth.member.circleId,
        body.pin_id,
      );
      if (!pin) {
        return c.json(
          { error: "NOT_FOUND", message: "Titik tetap tidak ditemukan." },
          404,
        );
      }

      await stateStore.upsertMemberLocation({
        circleId: auth.member.circleId,
        memberId: auth.member.id,
        source: "pin",
        lat: pin.lat,
        lng: pin.lng,
        accuracyM: null,
        pinId: pin.id,
        withMemberId: null,
        reportedBy: auth.member.id,
        recordedAt: nowDate,
      });
      await ensureGeohazardWithTimeout(geohazardCache, pin.lat, pin.lng);
      return c.body(null, 204);
    },
  );

  // ── POST /api/circles/safety-status ──────────────────────────────────
  router.post(
    "/safety-status",
    memberActionRateLimiter,
    zValidator("json", safetyStatusBodySchema, validationError),
    async (c) => {
      const auth = await requireActiveMember(c);
      if (!auth.ok) return auth.response;

      const body = c.req.valid("json");
      const saved = await stateStore.upsertSafetyStatus({
        circleId: auth.member.circleId,
        memberId: body.member_id,
        status: body.status,
        reportedBy: auth.member.id,
        now: new Date(now()),
      });

      if (!saved) {
        return c.json(
          { error: "NOT_FOUND", message: "Anggota tidak ditemukan." },
          404,
        );
      }

      return c.json({
        member_id: saved.memberId,
        status: saved.status,
        label: SAFETY_LABELS_ID[saved.status],
        reported_by: auth.member.nickname,
        created_at: saved.createdAt.toISOString(),
      });
    },
  );

  // ── CRUD /api/circles/pins ───────────────────────────────────────────
  router.get("/pins", memberActionRateLimiter, async (c) => {
    const auth = await requireActiveMember(c);
    if (!auth.ok) return auth.response;

    const pins = await stateStore.listFixedPins(auth.member.circleId);
    return c.json({
      pins: pins.map((p) => ({
        id: p.id,
        label: p.label,
        lat: p.lat,
        lng: p.lng,
        created_by: p.createdBy,
        created_at: p.createdAt.toISOString(),
      })),
    });
  });

  router.post(
    "/pins",
    memberActionRateLimiter,
    zValidator("json", createPinBodySchema, validationError),
    async (c) => {
      const auth = await requireActiveMember(c);
      if (!auth.ok) return auth.response;

      const body = c.req.valid("json");
      const created = await stateStore.createFixedPin({
        circleId: auth.member.circleId,
        label: body.label,
        lat: body.lat,
        lng: body.lng,
        createdBy: auth.member.id,
        now: new Date(now()),
      });

      if (!created.ok) {
        return c.json(
          {
            error: "PINS_LIMIT_REACHED",
            message: `Maksimal ${MAX_FIXED_PINS} titik tetap per lingkar.`,
          },
          409,
        );
      }

      await ensureGeohazardWithTimeout(geohazardCache, body.lat, body.lng);
      return c.json(
        {
          pin: {
            id: created.pin.id,
            label: created.pin.label,
            lat: created.pin.lat,
            lng: created.pin.lng,
            created_by: created.pin.createdBy,
            created_at: created.pin.createdAt.toISOString(),
          },
        },
        201,
      );
    },
  );

  router.patch(
    "/pins/:id",
    memberActionRateLimiter,
    zValidator("json", patchPinBodySchema, validationError),
    async (c) => {
      const auth = await requireActiveMember(c);
      if (!auth.ok) return auth.response;

      const parsedId = idParamSchema.safeParse(c.req.param("id"));
      if (!parsedId.success) {
        return c.json(
          { error: "NOT_FOUND", message: "Titik tetap tidak ditemukan." },
          404,
        );
      }

      const body = c.req.valid("json");
      const updated = await stateStore.updateFixedPin({
        circleId: auth.member.circleId,
        pinId: parsedId.data,
        label: body.label,
        lat: body.lat,
        lng: body.lng,
      });

      if (!updated) {
        return c.json(
          { error: "NOT_FOUND", message: "Titik tetap tidak ditemukan." },
          404,
        );
      }

      if (body.lat !== undefined && body.lng !== undefined) {
        await ensureGeohazardWithTimeout(geohazardCache, body.lat, body.lng);
      }

      return c.json({
        pin: {
          id: updated.id,
          label: updated.label,
          lat: updated.lat,
          lng: updated.lng,
          created_by: updated.createdBy,
          created_at: updated.createdAt.toISOString(),
        },
      });
    },
  );

  router.delete("/pins/:id", memberActionRateLimiter, async (c) => {
    const auth = await requireActiveMember(c);
    if (!auth.ok) return auth.response;

    const parsedId = idParamSchema.safeParse(c.req.param("id"));
    if (!parsedId.success) {
      return c.json(
        { error: "NOT_FOUND", message: "Titik tetap tidak ditemukan." },
        404,
      );
    }

    const deleted = await stateStore.deleteFixedPin(
      auth.member.circleId,
      parsedId.data,
    );
    if (!deleted) {
      return c.json(
        { error: "NOT_FOUND", message: "Titik tetap tidak ditemukan." },
        404,
      );
    }

    return c.json({ deleted: true });
  });

  // ── GET /api/circles/state (100% cache-only, ZERO HTTP eksternal) ────
  router.get("/state", stateRateLimiter, async (c) => {
    const auth = await requireActiveMember(c);
    if (!auth.ok) return auth.response;

    const nowDate = new Date(now());
    const snap = await stateStore.loadCircleStateSnapshot(
      auth.member.circleId,
      auth.member.role === "admin",
      nowDate,
    );
    if (!snap) {
      return c.json(
        { error: "NOT_FOUND", message: "Lingkar tidak ditemukan." },
        404,
      );
    }

    const { payload } = buildStateAndShareText(snap, auth.member, nowDate);
    return c.json(payload);
  });

  // ── GET /api/circles/share-text (WhatsApp summary tanpa koordinat) ───
  router.get("/share-text", memberActionRateLimiter, async (c) => {
    const auth = await requireActiveMember(c);
    if (!auth.ok) return auth.response;

    const nowDate = new Date(now());
    const snap = await stateStore.loadCircleStateSnapshot(
      auth.member.circleId,
      false,
      nowDate,
    );
    if (!snap) {
      return c.json(
        { error: "NOT_FOUND", message: "Lingkar tidak ditemukan." },
        404,
      );
    }

    const { shareText } = buildStateAndShareText(snap, auth.member, nowDate);
    return c.json({
      text: shareText,
      wa_url: `https://wa.me/?text=${encodeURIComponent(shareText)}`,
    });
  });
}
