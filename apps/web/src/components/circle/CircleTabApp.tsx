import { haversineKm } from "@vulkas/shared";
import { CheckCircle2, User } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApkDownloadButton } from "@/components/shared";
import { Sheet, SheetContent } from "@/components/ui";
import {
  type CircleInviteResponse,
  type CircleMemberStateDto,
  type CircleMeResponse,
  type CirclePendingRequestDto,
  type CircleRiskProfileDto,
  type CircleStateResponse,
  extractInviteCodeFromUrl,
  fetchCircleInvite,
  fetchCircleMe,
  fetchCircleState,
  flushPendingCircleOutbox,
  formatClockHHmm,
  sendCircleLocation,
  shouldShowEmergencyReportPrompt,
  submitCircleSafetyStatus,
} from "@/lib/circle-api";
import {
  circleOfflineStore,
  requestCirclePersistentStorage,
} from "@/lib/circle-offline-store";
import { type ActiveEmergencyDto, detectGeolocationPermission } from "@/lib/citizen-api";
import {
  CircleCheckinScreen,
  CircleEmergencyReportScreen,
  CircleSafetyStatusScreen,
} from "./CircleCheckinAndStatusScreens";
import {
  CircleMemberDetailScreen,
  CirclePointSimScreen,
  CircleRecommendationScreen,
} from "./CircleDetailAndSimScreens";
import {
  CircleFixedPinFormScreen,
  CircleFixedPinsScreen,
  CircleShareSummaryScreen,
} from "./CircleFixedPinsAndShareScreens";
import {
  CircleJoinScreen,
  CircleRevokedScreen,
  CircleWaitingScreen,
} from "./CircleJoinAndWaitingScreens";
import { CircleMainMapScreen } from "./CircleMainMapScreen";
import {
  CircleJoinRequestsScreen,
  CircleSettingsScreen,
} from "./CircleManagerScreens";
import { CircleMapCanvas } from "./CircleMapCanvas";
import { useVolcanoCatalog } from "@/lib/use-volcano-catalog";
import { VolcanoSummitInfo } from "@/components/shared/VolcanoSummitInfo";
import { fetchVolcanoMapDetail, type VolcanoMapDetail } from "@/lib/radar-map-geo";
import {
  CircleCreateScreen,
  CircleHomeScreen,
  CircleInviteScreen,
  CircleLocationIntroScreen,
} from "./CircleOnboardingScreens";

type CircleViewState =
  | { view: "loading" }
  | { view: "S-01" }
  | { view: "S-02" }
  | {
      view: "S-03";
      circleName: string;
      invite: CircleInviteResponse;
    }
  | { view: "S-04"; initialCode: string }
  | {
      view: "S-05";
      request: CirclePendingRequestDto;
      status: "pending" | "rejected" | "expired";
    }
  | {
      view: "S-06";
      nextAfterLocation: "S-03" | "S-07";
      circle: { id: string; name: string; code?: string };
      member: { id: string; nickname: string; role: "admin" | "member" };
    }
  | { view: "S-07"; joinedNotice?: string | null }
  | { view: "S-08"; memberId: string }
  | { view: "S-09" }
  | { view: "S-10"; initialMemberId?: string }
  | { view: "S-12"; notice?: string | null }
  | { view: "S-13"; pinId?: string; returnTo?: "S-09" | "S-12" }
  | { view: "S-14"; returnTo?: "S-07" | "S-15" }
  | { view: "S-15"; notice?: string | null }
  | { view: "S-16" }
  | {
      view: "S-17";
      volcanoName: string;
      recommendation: NonNullable<CircleRiskProfileDto["recommendation"]>;
      returnTo: "S-07" | "S-08" | "S-18";
      memberId?: string;
    }
  | { view: "S-18" }
  | { view: "S-19"; returnTo: "S-01" | "S-07" }
  | { view: "S-20"; message?: string };

export interface CircleTabAppProps {
  /** Jika true (halaman `/j/:code`), langsung buka form S-04 dengan kode terisi otomatis. */
  inviteMode?: boolean;
  radarEmergency?: ActiveEmergencyDto | null;
  /** Callback opsional saat pengguna mengetuk "Cek Risiko Suatu Tempat". */
  onOpenRiskCheck?: () => void;
}

/**
 * Orkestrator Lingkar Keluarga (S-01..S-08, S-17, S-19, S-20).
 * Bebas istilah "akun", "login", dan "password".
 */
export function CircleTabApp({
  inviteMode = false,
  radarEmergency,
}: CircleTabAppProps) {
  const [state, setState] = useState<CircleViewState>({ view: "loading" });
  const [circleState, setCircleState] = useState<CircleStateResponse | null>(
    null,
  );
  const [refreshingState, setRefreshingState] = useState(false);
  const [offline, setOffline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine === false : false,
  );
  const [lastSavedTimeStr, setLastSavedTimeStr] = useState<string | null>(null);
  const [pendingOutboxCount, setPendingOutboxCount] = useState(0);
  const [locationDenied, setLocationDenied] = useState(false);
  const [dismissedEmergencyUntil, setDismissedEmergencyUntil] = useState<
    string | null
  >(null);

  const syncOutboxCount = useCallback(async () => {
    const items = await circleOfflineStore.listOutbox();
    setPendingOutboxCount(items.length);
  }, []);

  const loadFullCircleState = useCallback(async (): Promise<CircleStateResponse | null> => {
    setRefreshingState(true);
    try {
      const res = await fetchCircleState();
      if (res.ok) {
        setCircleState(res.data);
        setOffline(false);
        const saved = await circleOfflineStore.saveSnapshot(res.data);
        setLastSavedTimeStr(formatClockHHmm(saved.saved_at));
        await syncOutboxCount();
        return res.data;
      }
      if (res.status === 401) {
        await circleOfflineStore.clearAll();
        setPendingOutboxCount(0);
        setState({ view: "S-20" });
      } else if (res.status === 0) {
        setOffline(true);
        const snap = await circleOfflineStore.loadSnapshot();
        if (snap) {
          setCircleState(snap.state);
          setLastSavedTimeStr(formatClockHHmm(snap.saved_at));
          await syncOutboxCount();
          return snap.state;
        }
      }
      return null;
    } finally {
      setRefreshingState(false);
    }
  }, [syncOutboxCount]);

  useEffect(() => {
    detectGeolocationPermission().then((perm) => {
      setLocationDenied(perm === "denied");
    });
  }, []);

  useEffect(() => {
    let active = true;

    const urlCode =
      typeof window !== "undefined"
        ? extractInviteCodeFromUrl(
            window.location.pathname,
            window.location.search,
          )
        : "";

    if (inviteMode && urlCode) {
      setState({ view: "S-04", initialCode: urlCode });
      return;
    }

    fetchCircleMe().then(async (me) => {
      if (!active) return;
      if (!me) {
        // Jika jaringan terputus saat membuka aplikasi, tampilkan snapshot terakhir dari IndexedDB
        const snap = await circleOfflineStore.loadSnapshot();
        if (snap && active) {
          setCircleState(snap.state);
          setLastSavedTimeStr(formatClockHHmm(snap.saved_at));
          setOffline(true);
          await syncOutboxCount();
          setState({ view: "S-07" });
          return;
        }
        setState(
          urlCode ? { view: "S-04", initialCode: urlCode } : { view: "S-01" },
        );
        return;
      }

      if (me.state === "anonymous") {
        setState(
          urlCode ? { view: "S-04", initialCode: urlCode } : { view: "S-01" },
        );
        return;
      }

      if (me.state === "revoked") {
        await circleOfflineStore.clearAll();
        setState({ view: "S-20", message: me.message });
        return;
      }

      if (
        me.state === "pending" ||
        me.state === "rejected" ||
        me.state === "expired"
      ) {
        setState({
          view: "S-05",
          request: me.request,
          status: me.state,
        });
        return;
      }

      void requestCirclePersistentStorage();
      await loadFullCircleState();
      if (active) setState((prev) => prev.view === "loading" ? { view: "S-07" } : prev);
    });

    return () => {
      active = false;
    };
  }, [inviteMode, loadFullCircleState, syncOutboxCount]);

  // Kirim otomatis antrean outbox IndexedDB saat online / aplikasi kembali terlihat (Bagian 11.4)
  useEffect(() => {
    if (typeof window === "undefined") return;

    async function tryFlushOutbox() {
      if (navigator.onLine === false) {
        setOffline(true);
        return;
      }
      setOffline(false);
      const res = await flushPendingCircleOutbox();
      setPendingOutboxCount(res.remainingCount);
      if (res.sentCount > 0) {
        await loadFullCircleState();
        setState((prev) =>
          prev.view === "S-07"
            ? {
                view: "S-07",
                joinedNotice: `${res.sentCount} laporan offline berhasil dikirim.`,
              }
            : prev,
        );
      }
    }

    const handleOnline = () => {
      void tryFlushOutbox();
    };
    const handleOffline = () => {
      setOffline(true);
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void tryFlushOutbox();
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [loadFullCircleState]);

  const relatedVolcanoCode =
    circleState?.emergency.volcano_code ??
    circleState?.members.find((m) => m.is_me)?.risk_profile?.volcano?.code ??
    circleState?.members.find((m) => m.risk_profile?.volcano)?.risk_profile?.volcano?.code ??
    circleState?.fixed_pins.find((p) => p.risk_profile?.volcano)?.risk_profile?.volcano?.code;
  const matchedRadar = radarEmergency && !radarEmergency.is_drill &&
    circleState?.emergency.active &&
    circleState.emergency.radar_incident_ref === radarEmergency.incident_ref
      ? radarEmergency
      : null;

  useEffect(() => {
    if (!circleState) return;
    if (matchedRadar && state.view === "S-18") {
      setState({ view: "S-07" });
    } else if (
      state.view === "S-07" &&
      !matchedRadar &&
      shouldShowEmergencyReportPrompt(circleState, dismissedEmergencyUntil)
    ) {
      setState({ view: "S-18" });
    }
  }, [state.view, circleState, dismissedEmergencyUntil, matchedRadar]);

  const radarReportSync = useRef<{ key: string; pending: boolean } | null>(null);
  useEffect(() => {
    if (!circleState || !matchedRadar?.my_state || radarReportSync.current?.pending) return;
    const me = circleState.members.find((member) => member.id === circleState.me.id);
    if (!me) return;
    const report = matchedRadar.my_state;
    if (me.safety_status && Date.parse(me.safety_status.created_at) >= Date.parse(report.reported_at)) return;

    const key = JSON.stringify([circleState.circle.id, me.id, matchedRadar.incident_ref, report.reported_at]);
    if (radarReportSync.current?.key === key) return;
    radarReportSync.current = { key, pending: true };
    void (async () => {
      try {
        const result = await submitCircleSafetyStatus({
          member_id: me.id,
          status: report.reported_status,
        });
        if (!result.ok) {
          radarReportSync.current = null;
          return;
        }
        radarReportSync.current = { key, pending: false };
        if (result.queued) await syncOutboxCount();
        else await loadFullCircleState();
      } catch {
        radarReportSync.current = null;
      }
    })();
  }, [circleState, matchedRadar, loadFullCircleState, syncOutboxCount]);

  // Polling state setiap 30 detik selama S-07/S-08 terbuka & tab terlihat (Bagian 11.2)
  useEffect(() => {
    if (state.view !== "S-07" && state.view !== "S-08") return;
    const timer = setInterval(() => {
      if (
        typeof document === "undefined" ||
        document.visibilityState === "visible"
      ) {
        void loadFullCircleState();
      }
    }, 30_000);
    return () => clearInterval(timer);
  }, [state.view, loadFullCircleState]);

  // Pengiriman lokasi GPS otomatis saat S-07/S-08 terlihat (Bagian 11.1):
  // - getCurrentPosition saat dibuka / visibilitychange -> visible
  // - watchPosition: kirim bila pindah >= 200 m & >= 30 detik dari kiriman terakhir
  // - heartbeat: setiap 5 menit (normal) atau 60 detik (Mode Darurat)
  // - clearWatch & hentikan heartbeat saat tab tersembunyi / unmount
  const lastAutoSentRef = useRef<{
    lat: number;
    lng: number;
    sentAtMs: number;
  } | null>(null);
  const emergencyActive = Boolean(circleState?.emergency.active);
  const isMapViewActive =
    (state.view === "S-07" || state.view === "S-08") && circleState !== null;

  useEffect(() => {
    if (
      !isMapViewActive ||
      locationDenied ||
      typeof window === "undefined" ||
      typeof navigator === "undefined" ||
      !("geolocation" in navigator)
    ) {
      return;
    }

    const MIN_SEND_INTERVAL_MS = 30_000;
    const MIN_MOVE_M = 200;
    const heartbeatMs = emergencyActive ? 60_000 : 5 * 60_000;

    let cancelled = false;
    let watchId: number | null = null;
    let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
    let inFlight = false;

    const trySendPosition = async (
      pos: GeolocationPosition,
      force: boolean,
    ) => {
      if (cancelled || inFlight) return;
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const accuracy_m = Number.isFinite(pos.coords.accuracy)
        ? Math.round(pos.coords.accuracy)
        : undefined;
      const nowMs = Date.now();
      const prev = lastAutoSentRef.current;

      if (prev) {
        const elapsed = nowMs - prev.sentAtMs;
        if (elapsed < MIN_SEND_INTERVAL_MS) return;
        if (!force) {
          const movedM = haversineKm([prev.lng, prev.lat], [lng, lat]) * 1000;
          if (movedM < MIN_MOVE_M && elapsed < heartbeatMs) return;
        }
      }

      inFlight = true;
      try {
        const res = await sendCircleLocation({
          lat,
          lng,
          accuracy_m,
          recorded_at: new Date(nowMs).toISOString(),
        });
        if (cancelled) return;
        if (res.ok) {
          lastAutoSentRef.current = { lat, lng, sentAtMs: nowMs };
          if (res.queued) {
            await syncOutboxCount();
          } else {
            await loadFullCircleState();
          }
        }
      } finally {
        inFlight = false;
      }
    };

    const handleGeoError = (err: GeolocationPositionError) => {
      if (cancelled) return;
      if (err.code === err.PERMISSION_DENIED) {
        setLocationDenied(true);
      }
    };

    const requestOnce = (force: boolean) => {
      if (
        cancelled ||
        (typeof document !== "undefined" &&
          document.visibilityState !== "visible")
      ) {
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          void trySendPosition(pos, force);
        },
        handleGeoError,
        { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
      );
    };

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
      if (cancelled) return;
      stopTracking();
      requestOnce(true);
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          void trySendPosition(pos, false);
        },
        handleGeoError,
        { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
      );
      heartbeatTimer = setInterval(() => {
        requestOnce(true);
      }, heartbeatMs);
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        startTracking();
      } else {
        stopTracking();
      }
    };

    if (
      typeof document === "undefined" ||
      document.visibilityState === "visible"
    ) {
      startTracking();
    }
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibility);
      stopTracking();
    };
  }, [
    isMapViewActive,
    locationDenied,
    emergencyActive,
    loadFullCircleState,
    syncOutboxCount,
  ]);

  const openInviteScreen = useCallback(
    async (circleName: string) => {
      const invite = await fetchCircleInvite();
      if (invite) {
        setState({ view: "S-03", circleName, invite });
        return;
      }
      await loadFullCircleState();
      setState({ view: "S-07" });
    },
    [loadFullCircleState],
  );

  const handleCreated = useCallback(
    async (payload: {
      circle: { id: string; name: string; code: string };
      member: { id: string; nickname: string; role: "admin" };
    }) => {
      const perm = await detectGeolocationPermission();
      if (perm === "granted") {
        await openInviteScreen(payload.circle.name);
      } else {
        setState({
          view: "S-06",
          nextAfterLocation: "S-03",
          circle: payload.circle,
          member: payload.member,
        });
      }
    },
    [openInviteScreen],
  );

  const handleApproved = useCallback(
    async (me: Extract<CircleMeResponse, { state: "active" }>) => {
      const perm = await detectGeolocationPermission();
      if (perm === "granted") {
        if (inviteMode && typeof window !== "undefined") {
          window.location.href = "/?tab=keluarga";
          return;
        }
        await loadFullCircleState();
        setState({
          view: "S-07",
          joinedNotice: `Anda sudah bergabung di ${me.circle.name}.`,
        });
      } else {
        setState({
          view: "S-06",
          nextAfterLocation: "S-07",
          circle: me.circle,
          member: me.member,
        });
      }
    },
    [inviteMode, loadFullCircleState],
  );

  const { summits } = useVolcanoCatalog();
  const [selectedSummit, setSelectedSummit] = useState<{
    code: string;
    name: string;
    point?: { x: number; y: number };
  } | null>(null);
  const [summitResult, setSummitResult] = useState<{
    code: string;
    detail: VolcanoMapDetail | null;
  } | null>(null);

  useEffect(() => {
    if (!selectedSummit) return;
    let cancelled = false;
    const { code } = selectedSummit;
    fetchVolcanoMapDetail(code).then((detail) => {
      if (!cancelled) setSummitResult({ code, detail });
    });
    return () => {
      cancelled = true;
    };
  }, [selectedSummit]);

  if (state.view === "loading") {
    return (
      <div className="flex h-full min-h-[60dvh] items-center justify-center px-4 text-center text-sm font-semibold text-muted-foreground">
        Memuat Lingkar Keluarga...
      </div>
    );
  }

  // S-01 Beranda Awal: peta layar penuh + kartu mengambang (tengah di mobile, tengah-kiri di desktop)
  if (state.view === "S-01") {
    return (
      <div className="relative h-full w-full overflow-hidden bg-background">
        <div className="absolute inset-0 z-0">
          <CircleMapCanvas
            fullBleed
            catalogSummits={summits}
            onSelectSummit={(code, name, point) => {
              setSummitResult(null);
              setSelectedSummit({ code, name, point });
            }}
          />
        </div>
        <div className="pointer-events-none fixed inset-x-0 top-3 z-30 flex items-center justify-between px-3">
          <div className="flex items-center gap-2">
            <span className="pointer-events-none absolute left-1/2 inline-flex h-11 -translate-x-1/2 select-none items-center justify-center md:static md:translate-x-0 md:px-1">
              <img
                src="/Vulkas-Teks.png"
                alt="VULKAS"
                draggable={false}
                className="block h-5 w-auto select-none object-contain md:hidden"
              />
              <img
                src="/Vulkas-logo.png"
                alt="VULKAS"
                draggable={false}
                className="hidden h-6 w-auto select-none object-contain md:block"
              />
            </span>
            <ApkDownloadButton compact />
          </div>
          <a
            href="/operator"
            aria-label="Buka Dashboard Operator Pusdalops"
            title="Dashboard Operator Pusdalops"
            className="pointer-events-auto ml-auto inline-flex size-11 items-center justify-center rounded-full border border-border/80 bg-card/95 text-foreground shadow-floating transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:ml-0"
          >
            <User className="size-5" aria-hidden="true" />
          </a>
        </div>
        <section
          aria-label="Beranda Lingkar Keluarga"
          className="fixed inset-x-4 top-[calc(50%-1.75rem)] z-20 mx-auto max-h-[calc(100dvh-7.5rem)] max-w-[400px] -translate-y-1/2 overflow-y-auto rounded-[28px] border border-white/20 bg-primary p-4 text-primary-foreground shadow-floating md:inset-x-auto md:left-4 md:top-1/2 md:mx-0 md:w-[400px]"
        >
          <CircleHomeScreen
            onStartCreate={() => setState({ view: "S-02" })}
            onStartJoin={() => setState({ view: "S-04", initialCode: "" })}
          />
        </section>
        {selectedSummit && (
          <>
            <div
              className="fixed inset-0 z-30"
              aria-hidden="true"
              onClick={() => setSelectedSummit(null)}
            />
            <div
              role="dialog"
              aria-label={`Informasi Gunung ${selectedSummit.name}`}
              className="fixed z-40 w-[min(320px,calc(100vw-2rem))] shadow-2xl"
              style={
                selectedSummit.point
                  ? {
                      left: `${selectedSummit.point.x}px`,
                      top: `${selectedSummit.point.y}px`,
                      transform: "translate(-50%, calc(-100% - 14px))",
                    }
                  : {
                      left: "50%",
                      top: "50%",
                      transform: "translate(-50%, -50%)",
                    }
              }
            >
              <div className="relative">
                <button
                  type="button"
                  aria-label="Tutup informasi gunung"
                  onClick={() => setSelectedSummit(null)}
                  className="absolute top-3 right-3 z-10 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white/15 text-sm font-bold text-white transition-colors hover:bg-white/25"
                >
                  ✕
                </button>
                <VolcanoSummitInfo
                  name={selectedSummit.name}
                  detail={summitResult?.code === selectedSummit.code ? summitResult.detail : null}
                  loading={summitResult?.code !== selectedSummit.code}
                />
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  if (state.view === "S-02") {
    return (
      <div className="h-full w-full overflow-y-auto bg-background px-4 pb-28 pt-5">
        <CircleCreateScreen
          onBack={() => setState({ view: "S-01" })}
          onCreated={handleCreated}
        />
      </div>
    );
  }

  if (state.view === "S-03" && !circleState) {
    return (
      <div className="h-full w-full overflow-y-auto bg-background px-4 pb-28 pt-5">
        <CircleInviteScreen
          circleName={state.circleName}
          invite={state.invite}
          onContinue={async () => {
            if (inviteMode && typeof window !== "undefined") {
              window.location.href = "/?tab=keluarga";
              return;
            }
            await loadFullCircleState();
            setState({ view: "S-07" });
          }}
        />
      </div>
    );
  }

  if (state.view === "S-04") {
    return (
      <div className="h-full w-full overflow-y-auto bg-background px-4 pb-28 pt-5">
        <CircleJoinScreen
          initialCode={state.initialCode}
          onBack={inviteMode ? undefined : () => setState({ view: "S-01" })}
          onJoined={(data) =>
            handleApproved({
              state: "active",
              circle: data.circle,
              member: data.member,
            })
          }
        />
      </div>
    );
  }

  if (state.view === "S-05") {
    return (
      <div className="h-full w-full overflow-y-auto bg-background px-4 pb-28 pt-5">
        <CircleWaitingScreen
          request={state.request}
          status={state.status}
          onApproved={handleApproved}
          onCancelToHome={() => setState({ view: "S-01" })}
          onRetryJoin={() => setState({ view: "S-04", initialCode: "" })}
        />
      </div>
    );
  }

  if (state.view === "S-06") {
    return (
      <div className="h-full w-full overflow-y-auto bg-background px-4 pb-28 pt-5">
        <CircleLocationIntroScreen
          onDone={async (granted) => {
            setLocationDenied(!granted);
            if (state.nextAfterLocation === "S-03") {
              await openInviteScreen(state.circle.name);
            } else {
              if (inviteMode && typeof window !== "undefined") {
                window.location.href = "/?tab=keluarga";
                return;
              }
              await loadFullCircleState();
              setState({
                view: "S-07",
                joinedNotice: `Anda sudah bergabung di ${state.circle.name}.`,
              });
            }
          }}
        />
      </div>
    );
  }

  if (state.view === "S-17") {
    return (
      <div className="h-full w-full overflow-y-auto bg-primary px-4 pb-28 pt-5 text-primary-foreground">
        <CircleRecommendationScreen
          volcanoName={state.volcanoName}
          recommendation={state.recommendation}
          onBack={() => {
            if (state.returnTo === "S-08" && state.memberId) {
              setState({ view: "S-08", memberId: state.memberId });
            } else if (state.returnTo === "S-18") {
              setState({ view: "S-18" });
            } else {
              setState({ view: "S-07" });
            }
          }}
        />
      </div>
    );
  }

  if (state.view === "S-18" && circleState) {
    const emergencyRec =
      circleState.members.find((m) => m.risk_profile?.recommendation)
        ?.risk_profile?.recommendation ??
      circleState.fixed_pins.find((p) => p.risk_profile?.recommendation)
        ?.risk_profile?.recommendation ??
      null;

    return (
      <div className="h-full w-full overflow-y-auto bg-background px-4 pb-28 pt-5">
        <CircleEmergencyReportScreen
          state={circleState}
          onSubmitted={async (notice) => {
            if (circleState.emergency.until) {
              setDismissedEmergencyUntil(circleState.emergency.until);
            }
            await loadFullCircleState();
            setState({ view: "S-07", joinedNotice: notice });
          }}
          onOpenRecommendation={
            emergencyRec
              ? () =>
                  setState({
                    view: "S-17",
                    volcanoName:
                      circleState.emergency.volcano_name ?? "Gunung Api",
                    recommendation: emergencyRec,
                    returnTo: "S-18",
                  })
              : undefined
          }
          onLater={() => {
            setDismissedEmergencyUntil(
              circleState.emergency.until ?? "dismissed",
            );
            setState({ view: "S-07" });
          }}
        />
      </div>
    );
  }

  if (state.view === "S-13" && circleState) {
    const editingPin = state.pinId
      ? circleState.fixed_pins.find((p) => p.id === state.pinId) ?? null
      : null;
    const returnView = state.returnTo ?? "S-12";
    return (
      <div className="h-full w-full overflow-y-auto bg-primary px-4 pb-28 pt-5 text-primary-foreground">
        <CircleFixedPinFormScreen
          pin={editingPin}
          contextVolcanoCode={relatedVolcanoCode}
          onBack={() =>
            setState(
              returnView === "S-09" ? { view: "S-09" } : { view: "S-12" },
            )
          }
          onSaved={async (notice) => {
            await loadFullCircleState();
            setState(
              returnView === "S-09"
                ? { view: "S-09" }
                : { view: "S-12", notice },
            );
          }}
          onDeleted={async (notice) => {
            await loadFullCircleState();
            setState({ view: "S-12", notice });
          }}
        />
      </div>
    );
  }

  if (state.view === "S-15" && circleState) {
    return (
      <div className="h-full w-full overflow-y-auto bg-primary px-4 pb-28 pt-5 text-primary-foreground">
        <div className="space-y-3">
          {state.notice && (
            <div
              role="status"
              className="mx-auto flex max-w-xl items-center gap-2 rounded-2xl bg-card px-4 py-3 text-sm font-bold text-safe shadow-sm"
            >
              <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
              <span>{state.notice}</span>
            </div>
          )}
          <CircleSettingsScreen
            state={circleState}
            onBack={() => setState({ view: "S-07" })}
            onOpenInvite={() => openInviteScreen(circleState.circle.name)}
            onOpenJoinRequests={() =>
              setState({ view: "S-14", returnTo: "S-15" })
            }
            onRefresh={async (notice) => {
              await loadFullCircleState();
              setState({ view: "S-15", notice: notice ?? null });
            }}
            onLeftOrDissolved={async (message) => {
              await circleOfflineStore.clearAll();
              setPendingOutboxCount(0);
              setCircleState(null);
              setState({ view: "S-20", message });
            }}
          />
        </div>
      </div>
    );
  }

  if (state.view === "S-19") {
    return (
      <CirclePointSimScreen
        contextVolcanoCode={relatedVolcanoCode}
        onBack={() =>
          setState(
            state.returnTo === "S-07" ? { view: "S-07" } : { view: "S-01" },
          )
        }
      />
    );
  }

  if (state.view === "S-20") {
    return (
      <div className="h-full w-full overflow-y-auto bg-background px-4 pb-28 pt-5">
        <CircleRevokedScreen
          message={state.message}
          onRejoin={() => setState({ view: "S-04", initialCode: "" })}
          onGoHome={() => setState({ view: "S-01" })}
        />
      </div>
    );
  }

  // S-07 + Sheet Turunan (S-08 di dalam sheet utama; S-09, S-10, S-12, S-14, S-16, S-03 di shadcn Sheet)
  if (!circleState) {
    return (
      <div className="flex h-full min-h-[60dvh] items-center justify-center px-4 text-center text-sm font-semibold text-muted-foreground">
        Memuat peta &amp; daftar anggota keluarga...
      </div>
    );
  }

  const selectedMemberForDetail =
    state.view === "S-08"
      ? circleState.members.find((m) => m.id === state.memberId) ?? null
      : null;

  const isOverlaySheetView =
    state.view === "S-09" ||
    state.view === "S-10" ||
    state.view === "S-12" ||
    state.view === "S-14" ||
    state.view === "S-16" ||
    state.view === "S-03";

  const isTallSheet =
    state.view === "S-12" ||
    state.view === "S-14" ||
    state.view === "S-16" ||
    state.view === "S-03";

  return (
    <>
      <CircleMainMapScreen
        state={circleState}
        offline={offline}
        lastSavedTimeStr={lastSavedTimeStr}
        pendingOutboxCount={pendingOutboxCount}
        locationDenied={locationDenied}
        refreshing={refreshingState}
        joinedNotice={state.view === "S-07" ? state.joinedNotice : null}
        focusMemberId={selectedMemberForDetail?.id ?? null}
        forcedSnap={selectedMemberForDetail ? "mid" : null}
        sheetContentOverride={
          selectedMemberForDetail ? (
            <CircleMemberDetailScreen
              member={selectedMemberForDetail}
              isMe={selectedMemberForDetail.id === circleState.me.id}
              onBack={() => setState({ view: "S-07" })}
              onOpenRecommendation={(volcanoName, rec) =>
                setState({
                  view: "S-17",
                  volcanoName,
                  recommendation: rec,
                  returnTo: "S-08",
                  memberId: selectedMemberForDetail.id,
                })
              }
              onOpenSafetyStatus={(memberId) =>
                setState({ view: "S-10", initialMemberId: memberId })
              }
            />
          ) : null
        }
        onRefresh={loadFullCircleState}
        onSelectMember={(member: CircleMemberStateDto) =>
          setState({ view: "S-08", memberId: member.id })
        }
        onOpenInvite={() => openInviteScreen(circleState.circle.name)}
        onOpenRecommendation={(volcanoName, rec) => {
          if (!rec) return;
          setState({
            view: "S-17",
            volcanoName,
            recommendation: rec,
            returnTo: "S-07",
          });
        }}
        onOpenPointSim={() => setState({ view: "S-19", returnTo: "S-07" })}
        onOpenCheckin={() => setState({ view: "S-09" })}
        onOpenSafetyStatus={() => setState({ view: "S-10" })}
        onOpenFixedPins={() => setState({ view: "S-12" })}
        onOpenShareSummary={() => setState({ view: "S-16" })}
        onOpenJoinRequests={() =>
          setState({ view: "S-14", returnTo: "S-07" })
        }
        onOpenSettings={() => setState({ view: "S-15" })}
      />

      {/* Sheet Kecil (S-09, S-10) & Sheet Tinggi (S-12, S-14, S-16, S-03) berbasis shadcn Sheet */}
      <Sheet
        open={isOverlaySheetView}
        onOpenChange={(open) => {
          if (!open) {
            if (state.view === "S-14" && state.returnTo === "S-15") {
              setState({ view: "S-15" });
            } else {
              setState({ view: "S-07" });
            }
          }
        }}
      >
        <SheetContent
          side="bottom"
          showCloseButton={false}
          aria-label="Panel aksi Lingkar Keluarga"
          className={
            isTallSheet
              ? "max-h-[88dvh] border-t border-white/20 bg-primary text-primary-foreground pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
              : "max-h-[75dvh] border-t border-white/20 bg-primary text-primary-foreground pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
          }
        >
          {state.view === "S-09" && (
            <CircleCheckinScreen
              fixedPins={circleState.fixed_pins}
              locationDenied={locationDenied}
              onLocationDeniedChange={setLocationDenied}
              onAddFixedPin={() =>
                setState({ view: "S-13", returnTo: "S-09" })
              }
              onBack={() => setState({ view: "S-07" })}
              onSuccess={async (notice) => {
                await loadFullCircleState();
                setState({ view: "S-07", joinedNotice: notice });
              }}
            />
          )}

          {state.view === "S-10" && (
            <CircleSafetyStatusScreen
              members={circleState.members}
              meId={circleState.me.id}
              initialMemberId={state.initialMemberId}
              onBack={() => setState({ view: "S-07" })}
              onSuccess={async (notice) => {
                await loadFullCircleState();
                setState({ view: "S-07", joinedNotice: notice });
              }}
            />
          )}

          {state.view === "S-12" && (
            <div className="space-y-3">
              {state.notice && (
                <div
                  role="status"
                  className="mx-auto flex max-w-xl items-center gap-2 rounded-2xl bg-card px-4 py-3 text-sm font-bold text-safe shadow-sm"
                >
                  <CheckCircle2
                    className="size-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{state.notice}</span>
                </div>
              )}
              <CircleFixedPinsScreen
                fixedPins={circleState.fixed_pins}
                onBack={() => setState({ view: "S-07" })}
                onAddPin={() => setState({ view: "S-13", returnTo: "S-12" })}
                onEditPin={(pin) =>
                  setState({ view: "S-13", pinId: pin.id, returnTo: "S-12" })
                }
              />
            </div>
          )}

          {state.view === "S-14" && (
            <CircleJoinRequestsScreen
              requests={circleState.pending_requests ?? []}
              myNickname={circleState.me.nickname}
              onBack={() =>
                setState(
                  state.returnTo === "S-15"
                    ? { view: "S-15" }
                    : { view: "S-07" },
                )
              }
              onChanged={async (notice) => {
                await loadFullCircleState();
                setState(
                  state.returnTo === "S-15"
                    ? { view: "S-15", notice }
                    : { view: "S-07", joinedNotice: notice },
                );
              }}
            />
          )}

          {state.view === "S-16" && (
            <CircleShareSummaryScreen
              onBack={() => setState({ view: "S-07" })}
            />
          )}

          {state.view === "S-03" && (
            <CircleInviteScreen
              circleName={state.circleName}
              invite={state.invite}
              onContinue={async () => {
                if (inviteMode && typeof window !== "undefined") {
                  window.location.href = "/?tab=keluarga";
                  return;
                }
                await loadFullCircleState();
                setState({ view: "S-07" });
              }}
            />
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
