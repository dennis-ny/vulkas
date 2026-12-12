import type { SafetyStatus, VulnerabilityCategory } from "@vulkas/shared";
import {
  AlertTriangle,
  Compass,
  SlidersHorizontal,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { VolcanoLevelBadge } from "@/components/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import {
  type ActiveEmergencyDto,
  type CitizenDeviceDto,
  type CitizenLocationResponse,
  type CitizenRiskProfileDto,
  getVulnerabilityOption,
  requestBrowserLocationOnce,
  submitCitizenLocation,
} from "@/lib/citizen-api";
import { SAFETY_STATUS_LABELS } from "@/lib/emergency-alarm";
import {
  ADAPTIVE_GPS_CONFIG,
  fetchVolcanoMapDetail,
  formatGpsAgeId,
  shouldSendAdaptiveLocation,
  type VolcanoMapDetail,
} from "@/lib/radar-map-geo";
import { CitizenMyRiskMap } from "./CitizenMyRiskMap";

const DEFAULT_PREVIEW_VOLCANO = "SMR";

export interface CitizenMyRiskViewProps {
  device: CitizenDeviceDto | null;
  vulnerability: VulnerabilityCategory;
  riskProfile: CitizenRiskProfileDto | null;
  activeEmergency: ActiveEmergencyDto | null;
  externalUserCoords?: { lat: number; lng: number } | null;
  locationNotice: string | null;
  onOpenProfile: () => void;
  onOpenAlarmOverlay?: () => void;
  onLocationUpdated: (response: CitizenLocationResponse, coords: { lat: number; lng: number }) => void;
  onLocationErrorNotice: (notice: string) => void;
}

function clampLevel(level: number): 1 | 2 | 3 | 4 {
  if (level <= 1) return 1;
  if (level === 2) return 2;
  if (level === 3) return 3;
  return 4;
}

/**
 * Layar W-02: Tab Utama Peta Risiko Saya (Map-First).
 * - Peta MapLibre 2D OpenStreetMap + lingkaran radius larangan & sektor bahaya
 * - Floating preview card faktual tanpa vonis buatan
 * - Pengiriman lokasi adaptif saat aplikasi terlihat (watchPosition + heartbeat)
 */
export function CitizenMyRiskView({
  device,
  vulnerability,
  riskProfile,
  activeEmergency,
  externalUserCoords = null,
  locationNotice,
  onOpenProfile,
  onOpenAlarmOverlay,
  onLocationUpdated,
  onLocationErrorNotice,
}: CitizenMyRiskViewProps) {
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(
    externalUserCoords,
  );
  const [volcanoDetail, setVolcanoDetail] = useState<VolcanoMapDetail | null>(
    null,
  );
  const [refreshingGps, setRefreshingGps] = useState(false);

  const lastSentAtRef = useRef<number | null>(null);
  const lastSentCoordsRef = useRef<{ lat: number; lng: number } | null>(null);
  const sendingRef = useRef(false);

  useEffect(() => {
    if (externalUserCoords) {
      setUserCoords(externalUserCoords);
    }
  }, [externalUserCoords]);

  const targetVolcanoCode =
    riskProfile?.volcano?.code ??
    device?.nearest_volcano_code ??
    activeEmergency?.volcano.code ??
    DEFAULT_PREVIEW_VOLCANO;

  const emergencyActive = Boolean(
    activeEmergency ||
      (riskProfile?.volcano && riskProfile.volcano.status_level >= 4),
  );

  // Muat detail geometri gunung (puncak + radius & sektor rekomendasi) dari API lokal
  useEffect(() => {
    let active = true;
    fetchVolcanoMapDetail(targetVolcanoCode).then((detail) => {
      if (active && detail) {
        setVolcanoDetail(detail);
      }
    });
    return () => {
      active = false;
    };
  }, [targetVolcanoCode]);

  const sendCoordinates = useCallback(
    async (
      coords: { lat: number; lng: number; accuracy_m?: number },
      force = false,
    ) => {
      if (!device || sendingRef.current) return;

      const nowMs = Date.now();
      if (!force) {
        const decision = shouldSendAdaptiveLocation({
          emergencyActive,
          lastSentAtMs: lastSentAtRef.current,
          lastSentCoords: lastSentCoordsRef.current,
          nextCoords: coords,
          nowMs,
        });
        if (!decision.send) return;
      }

      sendingRef.current = true;
      try {
        const res = await submitCitizenLocation(coords);
        if (res.ok) {
          lastSentAtRef.current = Date.now();
          lastSentCoordsRef.current = { lat: coords.lat, lng: coords.lng };
          setUserCoords({ lat: coords.lat, lng: coords.lng });
          onLocationUpdated(res.data, { lat: coords.lat, lng: coords.lng });
        }
      } finally {
        sendingRef.current = false;
      }
    },
    [device, emergencyActive, onLocationUpdated],
  );

  const handleManualRefreshGps = useCallback(async () => {
    setRefreshingGps(true);
    try {
      const geo = await requestBrowserLocationOnce(10_000);
      if (!geo.ok) {
        onLocationErrorNotice(
          geo.reason === "denied"
            ? "Izin lokasi ditolak browser. Aktifkan izin lokasi di pengaturan situs browser atau panel Profil."
            : "Gagal mengambil posisi GPS saat ini. Pastikan GPS perangkat aktif.",
        );
        return;
      }
      setUserCoords({ lat: geo.lat, lng: geo.lng });
      if (device) {
        await sendCoordinates(geo, true);
      }
    } finally {
      setRefreshingGps(false);
    }
  }, [device, onLocationErrorNotice, sendCoordinates]);

  // Pengiriman lokasi adaptif saat aplikasi terlihat (watchPosition + heartbeat)
  useEffect(() => {
    if (
      !device ||
      typeof window === "undefined" ||
      typeof navigator === "undefined" ||
      !("geolocation" in navigator)
    ) {
      return;
    }

    let watchId: number | null = null;
    let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

    const stopTracking = () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
      if (heartbeatTimer !== null) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
    };

    const startTracking = () => {
      stopTracking();
      if (document.visibilityState !== "visible") return;

      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const next = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy_m: Number.isFinite(pos.coords.accuracy)
              ? Math.round(pos.coords.accuracy)
              : undefined,
          };
          setUserCoords({ lat: next.lat, lng: next.lng });
          void sendCoordinates(next, false);
        },
        () => {
          // Jangan memblokir UI bila sinyal GPS terputus sementara
        },
        {
          enableHighAccuracy: emergencyActive,
          timeout: 15_000,
          maximumAge: emergencyActive ? 15_000 : 60_000,
        },
      );

      const heartbeatMs = emergencyActive
        ? ADAPTIVE_GPS_CONFIG.emergency.heartbeatMs
        : ADAPTIVE_GPS_CONFIG.normal.heartbeatMs;

      heartbeatTimer = setInterval(() => {
        if (document.visibilityState !== "visible") return;
        const latest = lastSentCoordsRef.current;
        if (latest) {
          void sendCoordinates(latest, false);
        }
      }, heartbeatMs);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        startTracking();
      } else {
        stopTracking();
      }
    };

    startTracking();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      stopTracking();
    };
  }, [device, emergencyActive, sendCoordinates]);

  const activeVolcanoLevel = clampLevel(
    riskProfile?.volcano?.status_level ?? volcanoDetail?.status_level ?? 1,
  );
  const activeVolcanoName =
    riskProfile?.volcano?.name ?? volcanoDetail?.name ?? "Semeru";
  const activeVolcanoSince =
    riskProfile?.volcano?.status_since ?? volcanoDetail?.since_date ?? null;
  const activePrimaryRadiusKm =
    riskProfile?.exclusion.primary_radius_km ??
    volcanoDetail?.primary_radius_km ??
    null;

  const locationLine =
    volcanoDetail?.regency || volcanoDetail?.province
      ? [volcanoDetail.regency, volcanoDetail.province]
          .filter(Boolean)
          .join(", ")
      : null;

  const vulnOption = getVulnerabilityOption(vulnerability);
  const gpsUpdatedAt = device?.location_updated_at ?? null;
  const reportedStatus: SafetyStatus | null =
    activeEmergency?.my_state?.reported_status ?? null;
  const reportedStatusBadgeVariant =
    reportedStatus === "need_help"
      ? "danger-soft"
      : reportedStatus === "evacuating"
        ? "warning-soft"
        : "safe-soft";

  return (
    <div data-screen="W-02" className="space-y-4">
      {/* Banner pengingat izin lokasi non-blocking bila GPS ditolak / dilewati */}
      {locationNotice && (
        <Card className="border-warning/40 bg-warning/10">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-sm text-foreground">
              <AlertTriangle
                className="mt-0.5 size-4 shrink-0 text-warning"
                aria-hidden="true"
              />
              <p className="leading-relaxed">{locationNotice}</p>
            </div>
            <Button
              type="button"
              size="sm"
              className="shrink-0"
              onClick={onOpenProfile}
            >
              Atur Lokasi &amp; Profil
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Peta MapLibre 2D OpenStreetMap (Map-First) */}
      <CitizenMyRiskMap
        volcano={volcanoDetail}
        userCoords={userCoords}
        locationUpdatedAt={gpsUpdatedAt}
        vulnerability={vulnerability}
        refreshingGps={refreshingGps}
        onOpenProfile={onOpenProfile}
        onRefreshGps={handleManualRefreshGps}
      />

      {/* Floating Preview Card (W-02): Fakta Terukur Tanpa Vonis Sistem */}
      <Card className="-mt-6 relative z-20 border-border/90 shadow-[0_12px_32px_rgba(15,11,44,0.10)]">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <VolcanoLevelBadge level={activeVolcanoLevel} />
              {activeVolcanoSince && (
                <span className="text-xs font-medium text-muted-foreground">
                  sejak {activeVolcanoSince}
                </span>
              )}
            </div>

            {emergencyActive && (
              <Badge variant="danger">Mode GPS Darurat (45 dtk)</Badge>
            )}
          </div>

          <CardTitle className="mt-1.5 text-xl sm:text-2xl">
            G. {activeVolcanoName}
            {locationLine ? ` — ${locationLine}` : ""}
          </CardTitle>

          {!riskProfile?.volcano && (
            <CardDescription>
              Menampilkan peta radius rekomendasi resmi G. {activeVolcanoName}.
              Aktifkan GPS untuk menghitung jarak faktual dari posisi Anda.
            </CardDescription>
          )}
        </CardHeader>

        <CardContent className="space-y-3">
          {/* Blok Fakta Terukur (R-STATUS: tanpa vonis "Zona Aman" / "Zona Merah") */}
          <div className="space-y-2 rounded-2xl bg-background p-3.5 text-sm">
            {riskProfile?.volcano ? (
              <>
                <p className="font-bold text-foreground">
                  {riskProfile.volcano.distance_km
                    .toFixed(1)
                    .replace(".", ",")}{" "}
                  km arah {riskProfile.volcano.sector_name} dari puncak •{" "}
                  {activePrimaryRadiusKm !== null
                    ? riskProfile.exclusion.inside_primary_zone
                      ? `Di dalam radius larangan utama ${activePrimaryRadiusKm} km`
                      : `Di luar radius larangan utama ${activePrimaryRadiusKm} km`
                    : "Radius larangan: lihat rekomendasi resmi"}
                </p>

                {riskProfile.exclusion.sector_warnings.map((warning) => (
                  <p
                    key={warning}
                    className="rounded-xl bg-warning/15 px-3 py-2 text-xs font-semibold text-foreground"
                  >
                    ⚠ {warning}
                  </p>
                ))}
              </>
            ) : (
              <p className="flex items-center gap-2 font-semibold text-foreground">
                <Compass
                  className="size-4 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span>
                  {activePrimaryRadiusKm !== null
                    ? `Radius larangan utama resmi: ${activePrimaryRadiusKm} km dari puncak`
                    : "Radius larangan: lihat teks rekomendasi resmi PVMBG"}
                </span>
              </p>
            )}
          </div>

          {/* Mini Pill Tags: KRB, Longsor, Tanggal Rekomendasi, & Profil Aktif */}
          <div className="flex flex-wrap items-center gap-2">
            {riskProfile?.geohazard.krb_level && (
              <Badge variant="outline">{riskProfile.geohazard.krb_level}</Badge>
            )}
            {riskProfile?.geohazard.landslide_class && (
              <Badge variant="outline">
                Longsor: {riskProfile.geohazard.landslide_class}
              </Badge>
            )}
            {volcanoDetail?.recommendation_date && (
              <Badge variant="secondary">
                Rekomendasi VAR {volcanoDetail.recommendation_date.slice(0, 10)}
              </Badge>
            )}
            <button
              type="button"
              onClick={onOpenProfile}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-[11px] font-bold text-foreground transition-colors hover:bg-muted"
            >
              <span
                aria-hidden="true"
                className="size-2 rounded-full"
                style={{ backgroundColor: vulnOption.dotColor }}
              />
              <span>
                {vulnOption.label} • GPS {formatGpsAgeId(gpsUpdatedAt)}
              </span>
              <SlidersHorizontal className="size-3 text-muted-foreground" />
            </button>
          </div>

          {activeEmergency && reportedStatus && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-background px-3.5 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-muted-foreground">
                  Status Darurat Anda:
                </span>
                <Badge variant={reportedStatusBadgeVariant}>
                  {SAFETY_STATUS_LABELS[reportedStatus]}
                </Badge>
              </div>
              {onOpenAlarmOverlay && (
                <button
                  type="button"
                  onClick={onOpenAlarmOverlay}
                  className="cursor-pointer rounded-full border border-border bg-card px-3 py-1 text-[11px] font-bold text-foreground transition-colors hover:bg-muted"
                >
                  Ubah Kondisi
                </button>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
