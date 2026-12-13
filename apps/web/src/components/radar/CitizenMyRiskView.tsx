import type { SafetyStatus, VulnerabilityCategory } from "@vulkas/shared";
import {
  AlertTriangle,
  ChevronRight,
  Compass,
  ExternalLink,
  FileText,
  MapPin,
  RefreshCw,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import { VolcanoSummitInfo } from "@/components/shared/VolcanoSummitInfo";
import { CirclePointSimScreen } from "@/components/circle";
import { AttributionFooter, VolcanoLevelBadge } from "@/components/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  toast,
} from "@/components/ui";
import {
  type CircleStateResponse,
  fetchCircleState,
  fetchPublicRisk,
  formatClockHHmm,
  formatMemberAgeId,
  formatSafetyStatusLine,
} from "@/lib/circle-api";
import { circleOfflineStore } from "@/lib/circle-offline-store";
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
import { cn } from "@/lib/utils";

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
  onOpenFamilyTab?: () => void;
  onLocationUpdated: (response: CitizenLocationResponse, coords: { lat: number; lng: number }) => void;
  onLocationErrorNotice: (notice: string | null) => void;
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
  onOpenFamilyTab,
  onLocationUpdated,
  onLocationErrorNotice,
}: CitizenMyRiskViewProps) {
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(
    externalUserCoords,
  );
  const [selectedSummit, setSelectedSummit] = useState<{ code: string; name: string } | null>(null);
  const [gpsVolcanoCode, setGpsVolcanoCode] = useState<string | null>(null);
  const [detailPending, setDetailPending] = useState(true);
  const [loadedVolcano, setVolcanoDetail] = useState<VolcanoMapDetail | null>(
    null,
  );
  const [refreshingGps, setRefreshingGps] = useState(false);
  const [circleState, setCircleState] = useState<CircleStateResponse | null>(
    null,
  );
  const [circleLoading, setCircleLoading] = useState(true);
  const [circleOfflineTime, setCircleOfflineTime] = useState<string | null>(
    null,
  );
  const [sheetHeightPct, setSheetHeightPct] = useState(36);
  const [recSourceOpen, setRecSourceOpen] = useState(false);
  const [pointSimOpen, setPointSimOpen] = useState(false);

  const sheetRef = useRef<HTMLElement | null>(null);
  const dragRef = useRef<{
    startY: number;
    startOffsetPx: number;
    currentOffsetPx: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    moved: boolean;
    fromContent: boolean;
  } | null>(null);
  const contentTouchStartRef = useRef<{
    y: number;
    scrollTop: number;
    engaged: boolean;
  } | null>(null);
  const lastSentAtRef = useRef<number | null>(null);
  const lastSentCoordsRef = useRef<{ lat: number; lng: number } | null>(null);
  const sendingRef = useRef(false);

  useEffect(() => {
    if (externalUserCoords) {
      setUserCoords(externalUserCoords);
    }
  }, [externalUserCoords]);

  // Tutup otomatis notifikasi GPS setelah 5 detik
  useEffect(() => {
    if (!locationNotice) return;
    const timer = setTimeout(() => {
      onLocationErrorNotice(null);
    }, 5_000);
    return () => clearTimeout(timer);
  }, [locationNotice, onLocationErrorNotice]);

  const targetVolcanoCode =
    selectedSummit?.code ??
    gpsVolcanoCode ??
    riskProfile?.volcano?.code ??
    device?.nearest_volcano_code ??
    activeEmergency?.volcano.code ??
    DEFAULT_PREVIEW_VOLCANO;

  const volcanoDetail = loadedVolcano?.code === targetVolcanoCode ? loadedVolcano : null;

  const emergencyActive = Boolean(
    activeEmergency ||
      (riskProfile?.volcano && riskProfile.volcano.status_level >= 4),
  );

  // Muat detail geometri gunung (puncak + radius & sektor rekomendasi) dari API lokal
  useEffect(() => {
    let active = true;
    setDetailPending(true);
    fetchVolcanoMapDetail(targetVolcanoCode).then((detail) => {
      if (!active) return;
      setVolcanoDetail(detail);
      setDetailPending(false);
    });
    return () => {
      active = false;
    };
  }, [targetVolcanoCode]);

  // Muat status anggota Lingkar Keluarga (100% cache-only DB via /api/circles/state, fallback snapshot IndexedDB saat offline)
  const loadFamilyCircleState = useCallback(async () => {
    setCircleLoading(true);
    try {
      const res = await fetchCircleState();
      if (res.ok) {
        setCircleState(res.data);
        setCircleOfflineTime(null);
        await circleOfflineStore.saveSnapshot(res.data);
      } else if (res.status === 401) {
        setCircleState(null);
        setCircleOfflineTime(null);
      } else if (res.status === 0) {
        const snap = await circleOfflineStore.loadSnapshot();
        if (snap) {
          setCircleState(snap.state);
          setCircleOfflineTime(formatClockHHmm(snap.saved_at));
        }
      }
    } finally {
      setCircleLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFamilyCircleState();
  }, [loadFamilyCircleState]);

  // Polling ringan tiap 30 detik hanya bila pengguna tergabung di lingkar & tab terlihat
  const hasActiveCircle = circleState !== null;
  useEffect(() => {
    if (!hasActiveCircle) return;
    const timer = setInterval(() => {
      if (
        typeof document === "undefined" ||
        document.visibilityState === "visible"
      ) {
        void loadFamilyCircleState();
      }
    }, 30_000);
    return () => clearInterval(timer);
  }, [hasActiveCircle, loadFamilyCircleState]);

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
          return res.data;
        }
        return null;
      } finally {
        sendingRef.current = false;
      }
    },
    [device, emergencyActive, onLocationUpdated],
  );

  const handleManualRefreshGps = useCallback(async () => {
    setSelectedSummit(null);
    setSheetHeightPct(36);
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
      let updatedLoc: CitizenLocationResponse | null = null;
      if (device) {
        updatedLoc = (await sendCoordinates(geo, true)) ?? null;
      }
      const publicRisk = updatedLoc ? null : await fetchPublicRisk(geo.lat, geo.lng);
      const v = updatedLoc?.risk_profile?.volcano ??
        (publicRisk?.ok ? publicRisk.data.risk_profile.volcano : null);
      setGpsVolcanoCode(updatedLoc ? null : v?.code ?? null);
      if (v) {
        const kmText = v.distance_km.toFixed(1).replace(".", ",");
        toast.success(`Lokasi diperbarui · ${kmText} km dari G. ${v.name}`);
      } else {
        toast.success("Lokasi GPS berhasil diperbarui.");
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

      const refreshFreshGpsForEmergency = async (forceIfEligible: boolean) => {
        if (document.visibilityState !== "visible") return;
        const geo = await requestBrowserLocationOnce(8_000);
        if (geo.ok) {
          setUserCoords({ lat: geo.lat, lng: geo.lng });
          const elapsed = Date.now() - (lastSentAtRef.current ?? 0);
          const force =
            forceIfEligible && elapsed >= ADAPTIVE_GPS_CONFIG.emergency.minIntervalMs;
          await sendCoordinates(geo, force);
        } else if (!emergencyActive && lastSentCoordsRef.current) {
          await sendCoordinates(lastSentCoordsRef.current, false);
        }
      };

      heartbeatTimer = setInterval(() => {
        if (document.visibilityState !== "visible") return;
        if (emergencyActive) {
          void refreshFreshGpsForEmergency(false);
        } else {
          const latest = lastSentCoordsRef.current;
          if (latest) {
            void sendCoordinates(latest, false);
          }
        }
      }, heartbeatMs);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        startTracking();
        if (emergencyActive) {
          void requestBrowserLocationOnce(8_000).then((geo) => {
            if (!geo.ok) return;
            setUserCoords({ lat: geo.lat, lng: geo.lng });
            const elapsed = Date.now() - (lastSentAtRef.current ?? 0);
            const force = elapsed >= ADAPTIVE_GPS_CONFIG.emergency.minIntervalMs;
            void sendCoordinates(geo, force);
          });
        }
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

  const matchedRisk = riskProfile?.volcano?.code === targetVolcanoCode ? riskProfile : null;
  const activeVolcanoLevel = clampLevel(
    matchedRisk?.volcano?.status_level ?? volcanoDetail?.status_level ?? 1,
  );
  const activeVolcanoName =
    matchedRisk?.volcano?.name ?? volcanoDetail?.name ?? (targetVolcanoCode === DEFAULT_PREVIEW_VOLCANO ? "Semeru" : targetVolcanoCode);
  const activeVolcanoSince =
    matchedRisk?.volcano?.status_since ?? volcanoDetail?.since_date ?? null;
  const activePrimaryRadiusKm =
    matchedRisk?.exclusion.primary_radius_km ??
    volcanoDetail?.primary_radius_km ??
    null;

  const locationLine =
    volcanoDetail?.regency || volcanoDetail?.province
      ? [volcanoDetail.regency, volcanoDetail.province]
          .filter(Boolean)
          .join(", ")
      : null;

  const vulnOption = getVulnerabilityOption(vulnerability);
  const hasFamilyMembers = (circleState?.members?.length ?? 0) > 0;
  const gpsUpdatedAt = device?.location_updated_at ?? null;
  const reportedStatus: SafetyStatus | null =
    activeEmergency?.my_state?.reported_status ?? null;
  const reportedStatusBadgeVariant =
    reportedStatus === "need_help"
      ? "danger-soft"
      : reportedStatus === "evacuating"
        ? "warning-soft"
        : "safe-soft";

  const RISK_SHEET_MAX_VH = 84;
  const RISK_SHEET_LOW_VH = 36;
  const RISK_SHEET_HIGH_VH = 84;
  const isSheetExpanded = sheetHeightPct >= 72;
  const canScrollSheet = isSheetExpanded || Boolean(selectedSummit);

  const isMobileViewport = () =>
    typeof window !== "undefined" && window.innerWidth < 768;

  const getViewportHeight = () =>
    typeof window !== "undefined" && window.innerHeight > 0
      ? window.innerHeight
      : 740;

  const applySheetTransformPx = useCallback(
    (offsetPx: number, animate: boolean) => {
      const el = sheetRef.current;
      if (!el || !isMobileViewport()) return;
      el.style.transition = animate
        ? "transform 320ms cubic-bezier(0.32, 0.72, 0, 1)"
        : "none";
      el.style.transform = `translate3d(0, ${offsetPx}px, 0)`;
    },
    [],
  );

  useEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    if (!isMobileViewport()) {
      el.style.transition = "";
      el.style.transform = "";
      return;
    }
    const targetOffsetVh = Math.max(0, RISK_SHEET_MAX_VH - sheetHeightPct);
    applySheetTransformPx((targetOffsetVh / 100) * getViewportHeight(), true);
  }, [sheetHeightPct, applySheetTransformPx]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onResize = () => {
      const el = sheetRef.current;
      if (!el || dragRef.current) return;
      if (!isMobileViewport()) {
        el.style.transition = "";
        el.style.transform = "";
        return;
      }
      const targetOffsetVh = Math.max(0, RISK_SHEET_MAX_VH - sheetHeightPct);
      applySheetTransformPx((targetOffsetVh / 100) * getViewportHeight(), false);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [sheetHeightPct, applySheetTransformPx]);

  const startSheetDrag = useCallback(
    (clientY: number, fromContent: boolean) => {
      if (!isMobileViewport()) return;
      const vh = getViewportHeight();
      const startOffsetPx =
        (Math.max(0, RISK_SHEET_MAX_VH - sheetHeightPct) / 100) * vh;
      dragRef.current = {
        startY: clientY,
        startOffsetPx,
        currentOffsetPx: startOffsetPx,
        lastY: clientY,
        lastTime: performance.now(),
        velocityY: 0,
        moved: false,
        fromContent,
      };
    },
    [sheetHeightPct],
  );

  const moveSheetDrag = useCallback(
    (clientY: number) => {
      const d = dragRef.current;
      if (!d) return;
      const now = performance.now();
      const dt = Math.max(1, now - d.lastTime);
      d.velocityY = (clientY - d.lastY) / dt;
      d.lastY = clientY;
      d.lastTime = now;

      const deltaY = clientY - d.startY;
      if (Math.abs(deltaY) > 4) {
        d.moved = true;
      }

      const vh = getViewportHeight();
      const minOffsetPx = ((RISK_SHEET_MAX_VH - 88) / 100) * vh;
      const maxOffsetPx = ((RISK_SHEET_MAX_VH - 26) / 100) * vh;
      const rawOffset = d.startOffsetPx + deltaY;
      let clampedOffset = rawOffset;
      if (rawOffset < minOffsetPx) {
        clampedOffset = minOffsetPx + (rawOffset - minOffsetPx) * 0.25;
      } else if (rawOffset > maxOffsetPx) {
        clampedOffset = maxOffsetPx + (rawOffset - maxOffsetPx) * 0.25;
      }

      d.currentOffsetPx = clampedOffset;
      applySheetTransformPx(clampedOffset, false);
    },
    [applySheetTransformPx],
  );

  const finishSheetDrag = useCallback(
    (allowTapToggle: boolean) => {
      const d = dragRef.current;
      dragRef.current = null;
      if (!d) return;

      if (!d.moved) {
        if (allowTapToggle) {
          setSheetHeightPct((prev) =>
            prev >= 72 ? RISK_SHEET_LOW_VH : RISK_SHEET_HIGH_VH,
          );
        }
        return;
      }

      const vh = getViewportHeight();
      let nextPct: number;
      if (d.velocityY < -0.35) {
        nextPct = RISK_SHEET_HIGH_VH;
      } else if (d.velocityY > 0.35) {
        nextPct = RISK_SHEET_LOW_VH;
      } else {
        const deltaY = d.currentOffsetPx - d.startOffsetPx;
        if (Math.abs(deltaY) > 28) {
          nextPct = deltaY < 0 ? RISK_SHEET_HIGH_VH : RISK_SHEET_LOW_VH;
        } else {
          const visiblePct =
            RISK_SHEET_MAX_VH - (d.currentOffsetPx / vh) * 100;
          nextPct = visiblePct >= 58 ? RISK_SHEET_HIGH_VH : RISK_SHEET_LOW_VH;
        }
      }

      const targetOffsetVh = Math.max(0, RISK_SHEET_MAX_VH - nextPct);
      applySheetTransformPx((targetOffsetVh / 100) * vh, true);
      setSheetHeightPct(nextPct);
    },
    [applySheetTransformPx],
  );

  const handleSheetPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    startSheetDrag(e.clientY, false);
  };

  const handleSheetPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || dragRef.current.fromContent) return;
    moveSheetDrag(e.clientY);
  };

  const handleSheetPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || dragRef.current.fromContent) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    finishSheetDrag(true);
  };

  return (
    <div data-screen="W-02" className="relative">
      {/* Banner pengingat izin lokasi non-blocking bila GPS ditolak / dilewati */}
      {locationNotice && (
        <Card className="fixed inset-x-3 top-16 z-30 border-accent bg-accent text-accent-foreground shadow-floating md:left-1/2 md:right-auto md:w-full md:max-w-lg md:-translate-x-1/2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Tutup pemberitahuan GPS"
            onClick={() => onLocationErrorNotice(null)}
            className="absolute top-2 right-2 size-7 text-ink/80 hover:bg-black/10 hover:text-ink"
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
          <CardContent className="flex flex-col gap-3 p-3.5 pr-10 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-sm text-ink">
              <AlertTriangle
                className="mt-0.5 size-4 shrink-0 text-ink"
                aria-hidden="true"
              />
              <p className="font-semibold leading-relaxed">{locationNotice}</p>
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

      {/* Peta MapLibre 2D OpenStreetMap Full-Screen */}
      <CitizenMyRiskMap
        fullScreen
        bottomOffsetPct={sheetHeightPct}
        disableBottomTransition={false}
        volcano={volcanoDetail}
        userCoords={userCoords}
        familyMembers={circleState?.members ?? []}
        locationUpdatedAt={gpsUpdatedAt}
        vulnerability={vulnerability}
        refreshingGps={refreshingGps}
        onOpenProfile={onOpenProfile}
        onRefreshGps={handleManualRefreshGps}
        onSelectSummit={(code, name) => {
          setDetailPending(true);
          setSelectedSummit({ code, name });
          setRecSourceOpen(false);
          setSheetHeightPct(52);
        }}
        onMapTap={() => {
          if (isSheetExpanded) {
            setSheetHeightPct(RISK_SHEET_LOW_VH);
          }
        }}
      />

      {/* Draggable Blue Bottom Sheet (Mobile: 60 FPS GPU translate3d) / Panel Samping Kiri 400px (Desktop) */}
      <section
        ref={sheetRef}
        aria-label="Ringkasan Risiko dan Anggota Keluarga"
        className={cn(
          "fixed inset-x-0 bottom-0 z-20 flex h-[84dvh] flex-col overflow-hidden rounded-t-[28px] border-t border-white/20 bg-primary text-primary-foreground shadow-[0_-8px_28px_rgba(15,11,44,0.18)] will-change-transform",
          hasFamilyMembers
            ? "md:inset-x-auto md:bottom-4 md:left-4 md:top-[76px] md:!h-auto md:w-[400px] md:!translate-y-0 md:rounded-[28px] md:border md:border-white/20"
            : "md:inset-x-auto md:bottom-auto md:left-4 md:top-[76px] md:!h-auto md:max-h-[calc(100dvh-6rem)] md:w-[400px] md:!translate-y-0 md:rounded-[28px] md:border md:border-white/20",
        )}
      >
        {/* Area Handle Geser Naik-Turun (hanya tampil di mobile) */}
        <div
          role="slider"
          tabIndex={0}
          aria-label="Tarik naik atau turun panel risiko dan keluarga"
          aria-valuemin={RISK_SHEET_LOW_VH}
          aria-valuemax={RISK_SHEET_HIGH_VH}
          aria-valuenow={Math.round(sheetHeightPct)}
          onPointerDown={handleSheetPointerDown}
          onPointerMove={handleSheetPointerMove}
          onPointerUp={handleSheetPointerEnd}
          onPointerCancel={handleSheetPointerEnd}
          className="flex min-h-11 shrink-0 cursor-grab touch-none select-none flex-col items-center justify-center gap-1 pt-2 pb-1 active:cursor-grabbing md:hidden"
        >
          <div
            aria-hidden="true"
            className="h-1.5 w-11 rounded-full bg-secondary/75"
          />
        </div>

        {/* Konten Sheet: hanya bisa di-scroll saat sheet terbuka penuh di mobile, selalu scrollable di desktop */}
        <div
          onTouchStart={(e) => {
            if (!isMobileViewport()) return;
            const y = e.touches[0]?.clientY;
            if (y === undefined) return;
            contentTouchStartRef.current = {
              y,
              scrollTop: e.currentTarget.scrollTop,
              engaged: false,
            };
          }}
          onTouchMove={(e) => {
            const st = contentTouchStartRef.current;
            if (!st) return;
            const y = e.touches[0]?.clientY;
            if (y === undefined) return;
            const dy = y - st.y;

            if (!st.engaged) {
              const shouldDragUp = !canScrollSheet && dy < -6;
              const shouldDragDown =
                isSheetExpanded &&
                st.scrollTop <= 0 &&
                e.currentTarget.scrollTop <= 0 &&
                dy > 8;
              if (shouldDragUp || shouldDragDown) {
                st.engaged = true;
                startSheetDrag(y, true);
              }
            }
            if (st.engaged) {
              moveSheetDrag(y);
            }
          }}
          onTouchEnd={() => {
            const st = contentTouchStartRef.current;
            contentTouchStartRef.current = null;
            if (st?.engaged) {
              finishSheetDrag(false);
            }
          }}
          onTouchCancel={() => {
            const st = contentTouchStartRef.current;
            contentTouchStartRef.current = null;
            if (st?.engaged) {
              finishSheetDrag(false);
            }
          }}
          onWheel={(e) => {
            if (!isMobileViewport()) return;
            if (!canScrollSheet && e.deltaY > 12) {
              setSheetHeightPct(RISK_SHEET_HIGH_VH);
            }
          }}
          className={cn(
            "mx-4 flex min-h-0 flex-1 flex-col gap-4 rounded-t-[20px] pb-24 md:mx-0 md:overflow-y-auto md:rounded-t-none md:px-4 md:pt-4 md:pb-4",
            canScrollSheet
              ? "overflow-y-auto overscroll-contain"
              : "overflow-hidden touch-none",
          )}
        >

        {selectedSummit ? (
          <VolcanoSummitInfo
            name={selectedSummit.name}
            detail={volcanoDetail}
            loading={detailPending && !volcanoDetail}
            location={userCoords}
          />
        ) : (
        <Card className="rounded-[20px] border-none bg-ink text-white shadow-none">
          <CardHeader className="gap-1.5 p-4 pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <VolcanoLevelBadge level={activeVolcanoLevel} />
                {emergencyActive && (
                  <Badge variant="danger">Mode GPS Darurat (45 dtk)</Badge>
                )}
              </div>

              {volcanoDetail?.recommendation_date && (
                <button
                  type="button"
                  onClick={() => setRecSourceOpen(true)}
                  className="cursor-pointer text-xs font-medium text-white/90 underline decoration-accent/70 decoration-dotted underline-offset-4 tabular-nums transition-colors hover:text-accent"
                >
                  Rekomendasi {volcanoDetail.recommendation_date.slice(0, 10)}
                </button>
              )}
            </div>

            <CardTitle className="text-[18px] font-bold leading-snug text-white">
              G. {activeVolcanoName}
              {locationLine ? ` — ${locationLine}` : ""}
              {activeVolcanoSince ? ` · sejak ${activeVolcanoSince}` : ""}
            </CardTitle>

            {!matchedRisk?.volcano && (
              <CardDescription className="text-xs text-white/80">
                Menampilkan peta radius rekomendasi resmi G. {activeVolcanoName}.
                Aktifkan GPS untuk menghitung jarak faktual dari posisi Anda.
              </CardDescription>
            )}
          </CardHeader>

          <CardContent className="space-y-2.5 p-4 pt-1">
            {/* Blok Fakta Terukur (R-STATUS: tanpa vonis "Zona Aman" / "Zona Merah") */}
            <div className="space-y-1.5 rounded-2xl bg-white/10 px-3.5 py-2.5 text-[13px]">
              {matchedRisk?.volcano ? (
                <>
                  <p className="font-bold text-white">
                    {matchedRisk.volcano.distance_km
                      .toFixed(1)
                      .replace(".", ",")}{" "}
                    km arah {matchedRisk.volcano.sector_name} dari puncak •{" "}
                    {activePrimaryRadiusKm !== null ? (
                      <>
                        {matchedRisk.exclusion.inside_primary_zone
                          ? "Di dalam "
                          : "Di luar "}
                        <button
                          type="button"
                          onClick={() => setRecSourceOpen(true)}
                          className="inline cursor-pointer text-left font-bold text-white underline decoration-accent decoration-2 underline-offset-4 transition-colors hover:text-accent"
                        >
                          radius larangan utama {activePrimaryRadiusKm} km
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setRecSourceOpen(true)}
                        className="inline cursor-pointer text-left font-bold text-white underline decoration-accent decoration-2 underline-offset-4 transition-colors hover:text-accent"
                      >
                        lihat rekomendasi resmi
                      </button>
                    )}
                  </p>

                  {matchedRisk.exclusion.sector_warnings.map((warning) => (
                    <p
                      key={warning}
                      className="rounded-xl bg-warning/20 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      ⚠ {warning}
                    </p>
                  ))}
                </>
              ) : (
                <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-semibold text-white">
                  <Compass
                    className="size-4 shrink-0 text-accent"
                    aria-hidden="true"
                  />
                  {activePrimaryRadiusKm !== null ? (
                    <span>
                      Radius larangan utama resmi:{" "}
                      <button
                        type="button"
                        onClick={() => setRecSourceOpen(true)}
                        className="inline cursor-pointer text-left font-bold text-white underline decoration-accent decoration-2 underline-offset-4 transition-colors hover:text-accent"
                      >
                        {activePrimaryRadiusKm} km dari puncak
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setRecSourceOpen(true)}
                      className="cursor-pointer text-left font-semibold text-white underline decoration-accent decoration-2 underline-offset-4 transition-colors hover:text-accent"
                    >
                      lihat teks rekomendasi resmi PVMBG
                    </button>
                  )}
                </p>
              )}
            </div>

            {/* Mini Pill Tags: KRB, Longsor, & Profil Aktif */}
            <div className="flex flex-wrap items-center gap-1.5">
              {matchedRisk?.geohazard.krb_level && (
                <Badge variant="accent">{matchedRisk.geohazard.krb_level}</Badge>
              )}
              {matchedRisk?.geohazard.landslide_class && (
                <Badge variant="secondary">
                  Longsor: {matchedRisk.geohazard.landslide_class}
                </Badge>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onOpenProfile}
                className="h-auto border-white/25 bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-white/20 hover:text-white"
              >
                <span
                  aria-hidden="true"
                  className="size-2 rounded-full"
                  style={{ backgroundColor: vulnOption.dotColor }}
                />
                <span>
                  {vulnOption.label} • GPS {formatGpsAgeId(gpsUpdatedAt)}
                </span>
                <SlidersHorizontal className="size-3 text-white/80" />
              </Button>
            </div>

            {activeEmergency && reportedStatus && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/15 bg-white/10 px-3.5 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-white/80">
                    Status Darurat Anda:
                  </span>
                  <Badge variant={reportedStatusBadgeVariant}>
                    {SAFETY_STATUS_LABELS[reportedStatus]}
                  </Badge>
                </div>
                {onOpenAlarmOverlay && (
                  <Button
                    type="button"
                    variant="accent"
                    size="sm"
                    onClick={onOpenAlarmOverlay}
                    className="h-auto px-3 py-1 text-[11px]"
                  >
                    Ubah Kondisi
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>
        )}

        {/* Dua Tombol Aksi Utama (gaya grid-cols-2 52px pill dari refrensi s_07e) */}
        <div
          aria-label="Aksi utama risiko"
          className="grid grid-cols-2 gap-2.5"
        >
          <Button
            type="button"
            variant="accent"
            disabled={refreshingGps}
            onClick={() => void handleManualRefreshGps()}
            className="min-h-[52px] rounded-full text-[15px] font-bold shadow-none"
          >
            <RefreshCw
              className={cn("size-4", refreshingGps && "animate-spin")}
              aria-hidden="true"
            />
            <span>
              {refreshingGps
                ? "Mencari GPS..."
                : userCoords || gpsUpdatedAt
                  ? "Perbarui GPS"
                  : "Aktifkan GPS"}
            </span>
          </Button>

          {onOpenFamilyTab ? (
            <Button
              type="button"
              onClick={onOpenFamilyTab}
              className="min-h-[52px] rounded-full bg-ink text-[15px] font-bold text-white shadow-none hover:bg-ink/90"
            >
              <Users className="size-4" aria-hidden="true" />
              <span>{circleState ? "Kelola Keluarga" : "Lingkar Keluarga"}</span>
            </Button>
          ) : (
            <Button
              type="button"
              onClick={onOpenProfile}
              className="min-h-[52px] rounded-full bg-ink text-[15px] font-bold text-white shadow-none hover:bg-ink/90"
            >
              <SlidersHorizontal className="size-4" aria-hidden="true" />
              <span>Atur Profil</span>
            </Button>
          )}
        </div>

        {/* Tombol Cek Risiko Suatu Tempat (Simulasi titik peta tanpa mengubah GPS) */}
        <Button
          type="button"
          variant="outline"
          onClick={() => setPointSimOpen(true)}
          className="min-h-11 w-full rounded-full border-white/25 bg-white/12 text-sm font-bold text-white shadow-none hover:bg-white/20 hover:text-white"
        >
          <Compass className="size-4 shrink-0 text-accent" aria-hidden="true" />
          <span>Cek Risiko Suatu Tempat</span>
        </Button>

        {/* Daftar Anggota Keluarga (1 kolom vertikal kartu putih seperti refrensi s_07e) */}
        {circleState ? (
          <div data-slot="risk-family-summary" className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between px-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-white">
                  Anggota Keluarga ({circleState.members.length})
                </h3>
                <Badge variant="accent">{circleState.circle.name}</Badge>
                {circleOfflineTime && (
                  <Badge variant="warning-soft">
                    Offline · {circleOfflineTime}
                  </Badge>
                )}
              </div>

              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Segarkan status anggota keluarga"
                disabled={circleLoading}
                onClick={() => void loadFamilyCircleState()}
                className="size-8 text-white/90 hover:bg-white/15 hover:text-white"
              >
                <RefreshCw
                  className={cn("size-4", circleLoading && "animate-spin")}
                  aria-hidden="true"
                />
              </Button>
            </div>

            <div className="flex flex-col gap-2.5">
              {circleState.members.length === 0 ? (
                <Card className="rounded-[18px] border border-dashed border-border bg-card text-foreground shadow-none">
                  <CardContent className="p-4 text-center text-sm font-medium text-muted-foreground">
                    Belum ada data anggota keluarga di lingkar ini.
                  </CardContent>
                </Card>
              ) : (
                circleState.members.map((member) => {
                const isStale = Boolean(member.location?.stale_24h);
                const ageLabel = member.location
                  ? formatMemberAgeId(member.location.age_ms)
                  : null;
                const initial =
                  member.nickname.trim().charAt(0).toUpperCase() || "?";
                const avatarToneClass =
                  member.safety_status?.status === "need_help"
                    ? "bg-destructive text-white"
                    : member.safety_status?.status === "evacuating"
                      ? "bg-accent text-accent-foreground"
                      : member.safety_status?.status === "safe"
                        ? "bg-safe/15 text-safe"
                        : "bg-secondary text-ink";

                return (
                  <Card
                    key={member.id}
                    className={cn(
                      "rounded-[18px] border-none bg-card text-foreground shadow-none transition-colors hover:bg-background",
                      member.risk_profile?.exclusion.inside_primary &&
                        "border border-destructive/40",
                      isStale && "opacity-75",
                    )}
                  >
                    <CardContent className="flex items-start gap-3 p-4">
                      <div
                        aria-hidden="true"
                        className={cn(
                          "flex size-9 shrink-0 items-center justify-center rounded-[10px] text-[15px] font-bold",
                          avatarToneClass,
                        )}
                      >
                        {initial}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[15px] font-bold text-ink">
                              {member.nickname}
                            </span>
                            {member.is_me && (
                              <Badge
                                variant="secondary"
                                className="px-2 py-0 text-[10px]"
                              >
                                Anda
                              </Badge>
                            )}
                          </div>
                          {ageLabel && (
                            <span className="shrink-0 text-xs font-medium text-muted-foreground tabular-nums">
                              {isStale ? `Data lama · ${ageLabel}` : ageLabel}
                            </span>
                          )}
                        </div>

                        {member.safety_status && (
                          <Badge
                            variant={
                              member.safety_status.status === "safe"
                                ? "safe-soft"
                                : member.safety_status.status === "need_help"
                                  ? "danger-soft"
                                  : "warning-soft"
                            }
                            className="text-[11px]"
                          >
                            {formatSafetyStatusLine(member.safety_status)}
                          </Badge>
                        )}

                        <p className="text-[13px] leading-snug text-muted-foreground">
                          {member.risk_profile ? (
                            member.risk_profile.status_line
                          ) : (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="size-3" aria-hidden="true" />
                              Lokasi tidak dibagikan
                            </span>
                          )}
                        </p>
                      </div>

                      {onOpenFamilyTab && (
                        <button
                          type="button"
                          aria-label={`Buka detail ${member.nickname}`}
                          onClick={onOpenFamilyTab}
                          className="mt-1 shrink-0 cursor-pointer text-muted-foreground hover:text-ink"
                        >
                          <ChevronRight className="size-5" aria-hidden="true" />
                        </button>
                      )}
                    </CardContent>
                  </Card>
                );
              })
              )}
            </div>
          </div>
        ) : (
          !circleLoading && (
            <Card
              data-slot="risk-family-cta"
              className="rounded-[18px] border-none bg-card text-foreground shadow-none"
            >
              <CardContent className="flex items-center justify-between gap-3 p-4">
                <div className="flex items-start gap-3">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-accent text-accent-foreground">
                    <Users className="size-4" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-[15px] font-bold text-ink">
                      Belum ada anggota keluarga
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Gabung atau buat Lingkar Keluarga dengan kode 6 karakter
                      untuk memantau anggota keluarga di peta ini.
                    </p>
                  </div>
                </div>
                {onOpenFamilyTab && (
                  <Button
                    type="button"
                    size="sm"
                    variant="accent"
                    className="shrink-0"
                    onClick={onOpenFamilyTab}
                  >
                    <span>Buka</span>
                    <ChevronRight className="size-3.5" aria-hidden="true" />
                  </Button>
                )}
              </CardContent>
            </Card>
          )
        )}

        {/* Footer Atribusi Sumber Informasi MAGMA (sama seperti Lingkar Keluarga) */}
        <AttributionFooter
          compact
          updatedAt={volcanoDetail?.recommendation_date ?? gpsUpdatedAt}
          dataMode={circleOfflineTime ? "snapshot" : "live"}
          className="rounded-[24px] border-transparent bg-card"
        />
        </div>
      </section>

      {/* Layar Penuh Simulasi Cek Risiko Suatu Tempat (S-19) */}
      {pointSimOpen && (
        <div className="fixed inset-0 z-40 h-dvh w-full bg-background">
          <CirclePointSimScreen
            contextVolcanoCode={riskProfile?.volcano?.code ?? device?.nearest_volcano_code}
            onBack={() => setPointSimOpen(false)}
          />
        </div>
      )}

      {/* Modal Sumber Rekomendasi Resmi MAGMA */}
      <Dialog open={recSourceOpen} onOpenChange={setRecSourceOpen}>
        <DialogContent className="max-h-[85dvh] max-w-[520px] overflow-y-auto rounded-[24px]">
          <DialogHeader>
            <div className="flex flex-wrap items-center gap-2">
              <VolcanoLevelBadge level={activeVolcanoLevel} />
              {volcanoDetail?.recommendation_date && (
                <Badge variant="outline" className="tabular-nums">
                  Laporan {volcanoDetail.recommendation_date.slice(0, 10)}
                </Badge>
              )}
            </div>
            <DialogTitle className="mt-1 flex items-center gap-2 text-lg">
              <FileText className="size-4 text-primary" aria-hidden="true" />
              <span>Sumber Rekomendasi Resmi — G. {activeVolcanoName}</span>
            </DialogTitle>
            <DialogDescription>
              Kutipan teks rekomendasi resmi dari laporan MAGMA Indonesia
              (PVMBG) yang menjadi dasar perhitungan radius larangan pada peta.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {activePrimaryRadiusKm !== null && (
              <div className="rounded-2xl border border-primary/20 bg-primary/5 px-3.5 py-2.5 text-xs font-bold text-foreground">
                Radius larangan utama terekstrak:{" "}
                <span className="text-primary">
                  {activePrimaryRadiusKm} km dari puncak/kawah
                </span>
              </div>
            )}

            <div className="rounded-2xl border border-border bg-muted/40 p-4 text-xs leading-relaxed text-foreground">
              <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
                Teks Rekomendasi Original MAGMA Indonesia (PVMBG)
              </p>
              <p className="whitespace-pre-line">
                {volcanoDetail?.recommendation_text?.trim() ||
                  "Teks rekomendasi resmi belum tersedia untuk gunung api ini."}
              </p>
            </div>

            <div className="rounded-2xl bg-ink px-3.5 py-2.5 text-[11px] leading-relaxed text-white/85">
              <p className="font-bold text-white">
                Sumber: MAGMA Indonesia, PVMBG
                {volcanoDetail?.recommendation_date
                  ? ` · Diperbarui ${volcanoDetail.recommendation_date.slice(0, 10)}`
                  : ""}
              </p>
              <p className="mt-0.5 text-white/75">
                Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG.
                Selalu ikuti arahan resmi PVMBG dan BPBD setempat.
              </p>
            </div>
          </div>

          <DialogFooter className="gap-2 pt-1">
            <a
              href={`/3d?code=${encodeURIComponent(targetVolcanoCode)}`}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-border bg-card px-4 text-xs font-bold text-primary no-underline transition-colors hover:bg-muted"
            >
              <span>Buka Kontur 3D</span>
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
            <Button
              type="button"
              size="sm"
              className="rounded-full"
              onClick={() => setRecSourceOpen(false)}
            >
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
