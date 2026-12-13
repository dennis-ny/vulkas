import { CircleTabApp } from "@/components/circle";
import {
  CitizenPortalShell,
  type CitizenTabId,
} from "@/components/portal/CitizenPortalShell";
import { type DataSourceMode, PwaInstallBanner } from "@/components/shared";
import { toast, Toaster } from "@/components/ui";
import {
  type ActiveEmergencyDto,
  type CitizenDeviceDto,
  type CitizenEmergencyResponseResult,
  type CitizenLocationResponse,
  type CitizenRiskProfileDto,
  fetchCitizenMe,
  readOnboardingSkipped,
} from "@/lib/citizen-api";
import {
  determineReconfirmPrompt,
  parseCitizenEmergencyAlertEvent,
  parseCitizenEmergencyClearedEvent,
  type ReconfirmPromptReason,
  SAFETY_STATUS_LABELS,
  shouldShowFullScreenAlarm,
} from "@/lib/emergency-alarm";
import { initCapacitorEmergencyBridge } from "@/lib/capacitor-bridge";
import {
  clearEmergencyNotifications,
  syncEmergencyStatusNotification,
} from "@/lib/pwa";
import type { SafetyStatus, VulnerabilityCategory } from "@vulkas/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { CitizenEmergencyAlarmOverlay } from "./CitizenEmergencyAlarmOverlay";
import { CitizenMyRiskView } from "./CitizenMyRiskView";
import {
  CitizenOnboardingScreen,
  type OnboardingCompletePayload,
} from "./CitizenOnboardingScreen";
import { CitizenProfileSheet } from "./CitizenProfileSheet";
import { CitizenReconfirmSheet } from "./CitizenReconfirmSheet";

export interface CitizenPortalAppProps {
  initialUpdatedAt?: string | null;
  initialDataMode?: DataSourceMode;
}

/**
 * Orkestrator Portal Warga (W-01 Orientasi Awal, W-02 Peta Risiko Saya,
 * W-03 Alarm Darurat Layar Penuh + SSE, W-04 Konfirmasi Ulang Anti-Basi,
 * dan W-05 Panel Profil & Privasi) di atas CitizenPortalShell.
 */
export function CitizenPortalApp({
  initialUpdatedAt = null,
  initialDataMode = "snapshot",
}: CitizenPortalAppProps) {
  const [hydrated, setHydrated] = useState(false);
  const [activeTab, setActiveTab] = useState<CitizenTabId>("risiko");
  const [showOnboarding, setShowOnboarding] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const param = new URLSearchParams(window.location.search).get("tab");
    if (param === "risiko" || param === "keluarga" || param === "peta-3d") {
      setActiveTab(param);
    }
  }, []);

  const handleTabChange = useCallback((tab: CitizenTabId) => {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", tab);
      window.history.replaceState({}, "", url);
    }
  }, []);
  const [profileSheetOpen, setProfileSheetOpen] = useState(false);
  const [manualAlarmOpen, setManualAlarmOpen] = useState(false);

  const [device, setDevice] = useState<CitizenDeviceDto | null>(null);
  const [vulnerability, setVulnerability] =
    useState<VulnerabilityCategory>("general");
  const [riskProfile, setRiskProfile] = useState<CitizenRiskProfileDto | null>(
    null,
  );
  const [activeEmergency, setActiveEmergency] =
    useState<ActiveEmergencyDto | null>(null);
  const [lastKnownCoords, setLastKnownCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(initialUpdatedAt);
  const [dataMode, setDataMode] = useState<DataSourceMode>(initialDataMode);
  const [drillActive, setDrillActive] = useState(false);
  const [drillVolcanoName, setDrillVolcanoName] = useState<string | undefined>(
    undefined,
  );

  const [recheckClockMs, setRecheckClockMs] = useState(() => Date.now());
  const [dismissedExitedIncident, setDismissedExitedIncident] = useState<
    string | null
  >(null);
  const [dismissedStaleIncident, setDismissedStaleIncident] = useState<
    string | null
  >(null);

  const activeEmergencyRef = useRef<ActiveEmergencyDto | null>(null);
  activeEmergencyRef.current = activeEmergency;

  const syncDrillBanner = useCallback(
    (emergency: ActiveEmergencyDto | null) => {
      if (emergency?.is_drill) {
        setDrillActive(true);
        setDrillVolcanoName(
          `${emergency.volcano.name} (${emergency.volcano.status_label})`,
        );
      } else {
        setDrillActive(false);
        setDrillVolcanoName(undefined);
        if (!emergency) {
          void clearEmergencyNotifications();
        }
      }
    },
    [],
  );

  const applyMeResponse = useCallback(
    (me: Awaited<ReturnType<typeof fetchCitizenMe>>) => {
      if (!me) return;

      if (me.sources) {
        setUpdatedAt(me.sources.updated_at);
        setDataMode(me.sources.mode === "LIVE API" ? "live" : "snapshot");
      }

      if (me.registered && me.device) {
        setDevice(me.device);
        setVulnerability(me.device.vulnerability);
        const nextEmergency = me.active_emergency ?? null;
        setActiveEmergency(nextEmergency);
        syncDrillBanner(nextEmergency);
        if (!nextEmergency) {
          setManualAlarmOpen(false);
        }
        setShowOnboarding(false);
        setRecheckClockMs(Date.now());
      }
    },
    [syncDrillBanner],
  );

  useEffect(() => {
    let active = true;
    const skipped = readOnboardingSkipped();

    fetchCitizenMe().then((me) => {
      if (!active) return;

      if (me?.sources) {
        setUpdatedAt(me.sources.updated_at);
        setDataMode(me.sources.mode === "LIVE API" ? "live" : "snapshot");
      }

      if (me?.registered && me.device) {
        applyMeResponse(me);
      } else if (skipped) {
        setShowOnboarding(false);
        setLocationNotice(
          "Anda masuk tanpa mengaktifkan lokasi GPS. Aktifkan lokasi kapan saja melalui tombol Kategori di atas.",
        );
      } else {
        setShowOnboarding(true);
      }
      setHydrated(true);
    });

    return () => {
      active = false;
    };
  }, [applyMeResponse]);

  // Tangani klik notifikasi Web Push dari Service Worker agar langsung memfokuskan layar darurat
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }
    const handleSwMessage = (event: MessageEvent) => {
      if (
        event.data &&
        (event.data.type === "VULKAS_PUSH_CLICK" ||
          event.data.type === "VULKAS_PUSH_RECEIVED")
      ) {
        void fetchCitizenMe().then((me) => {
          applyMeResponse(me);
          if (me?.active_emergency && !me.active_emergency.my_state) {
            setManualAlarmOpen(true);
          }
        });
      }
    };
    navigator.serviceWorker.addEventListener("message", handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener("message", handleSwMessage);
    };
  }, [applyMeResponse]);

  // Jembatan Capacitor Android APK (registrasi token FCM native + Full-Screen Intent alarm; no-op di browser)
  useEffect(() => {
    if (!device?.id) return;
    return initCapacitorEmergencyBridge({
      onEmergencySignal: () => {
        void fetchCitizenMe().then((me) => {
          applyMeResponse(me);
          if (me?.active_emergency && !me.active_emergency.my_state) {
            setManualAlarmOpen(true);
          }
        });
      },
    });
  }, [device?.id, applyMeResponse]);

  // Sinkronkan notifikasi persisten di mobile (tetap tampil untuk need_help / evacuating sampai keluar zona atau diubah ke safe)
  const emergencyIncidentRef = activeEmergency?.incident_ref ?? null;
  const emergencyReportedStatus =
    activeEmergency?.my_state?.reported_status ?? null;
  const emergencyMobilityState =
    activeEmergency?.my_state?.mobility_state ?? null;
  const emergencyPromptReconfirm = activeEmergency?.prompt_reconfirm ?? null;
  useEffect(() => {
    if (!hydrated) return;
    void syncEmergencyStatusNotification(activeEmergencyRef.current);
  }, [
    hydrated,
    emergencyIncidentRef,
    emergencyReportedStatus,
    emergencyMobilityState,
    emergencyPromptReconfirm,
  ]);

  // Sinkronisasi cepat saat tab kembali aktif & polling ringan (4 dtk) HANYA ketika darurat/drill sedang aktif
  // agar pita kuning & overlay langsung hilang walau SSE mobile sempat terputus oleh proxy/jaringan
  const hasActiveEmergency = activeEmergency !== null;
  useEffect(() => {
    if (!device?.id || typeof window === "undefined") return;

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void fetchCitizenMe().then((me) => applyMeResponse(me));
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    let pollTimer: ReturnType<typeof setInterval> | null = null;
    if (hasActiveEmergency) {
      pollTimer = setInterval(() => {
        if (document.visibilityState !== "visible") return;
        void fetchCitizenMe().then((me) => applyMeResponse(me));
      }, 4_000);
    }

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      if (pollTimer !== null) clearInterval(pollTimer);
    };
  }, [device?.id, hasActiveEmergency, applyMeResponse]);

  // Koneksi SSE 1-arah `/api/events/citizen` selama perangkat warga terdaftar
  const registeredDeviceId = device?.id ?? null;
  useEffect(() => {
    if (
      !registeredDeviceId ||
      typeof window === "undefined" ||
      typeof EventSource === "undefined"
    ) {
      return;
    }

    const source = new EventSource("/api/events/citizen", {
      withCredentials: true,
    });
    let hadError = false;

    const handleEmergencyAlert = (event: MessageEvent<string>) => {
      const next = parseCitizenEmergencyAlertEvent(
        event.data,
        activeEmergencyRef.current,
      );
      if (!next) return;

      const isNewIncident =
        activeEmergencyRef.current?.incident_ref !== next.incident_ref;
      setActiveEmergency(next);
      syncDrillBanner(next);
      if (isNewIncident) {
        setDismissedExitedIncident(null);
        setDismissedStaleIncident(null);
        setManualAlarmOpen(false);
      }
    };

    const handleEmergencyCleared = (event: MessageEvent<string>) => {
      const cleared = parseCitizenEmergencyClearedEvent(event.data);
      if (!cleared) return;

      const current = activeEmergencyRef.current;
      if (
        !current ||
        current.incident_ref === cleared.incident_ref ||
        current.volcano.code === cleared.volcano_code
      ) {
        setActiveEmergency(null);
        syncDrillBanner(null);
        setManualAlarmOpen(false);
        setDismissedExitedIncident(null);
        setDismissedStaleIncident(null);
        void clearEmergencyNotifications();
        toast.info(
          cleared.is_drill
            ? "Simulasi latihan evakuasi telah dihentikan oleh Pusdalops."
            : "Status darurat Level IV telah dicabut.",
        );
      }
    };

    const handleOpen = () => {
      if (!hadError) return;
      hadError = false;
      void fetchCitizenMe().then((me) => applyMeResponse(me));
    };

    const handleError = () => {
      hadError = true;
    };

    source.addEventListener("emergency_alert", handleEmergencyAlert);
    source.addEventListener("emergency_cleared", handleEmergencyCleared);
    source.addEventListener("open", handleOpen);
    source.addEventListener("error", handleError);

    return () => {
      source.removeEventListener("emergency_alert", handleEmergencyAlert);
      source.removeEventListener("emergency_cleared", handleEmergencyCleared);
      source.removeEventListener("open", handleOpen);
      source.removeEventListener("error", handleError);
      source.close();
    };
  }, [registeredDeviceId, applyMeResponse, syncDrillBanner]);

  // Saat warga membuka kembali aplikasi (tab visible), sinkronkan ulang status & cek pengingat > 15 mnt
  useEffect(() => {
    if (!registeredDeviceId || typeof document === "undefined") return;

    let lastVisibilitySyncAt = Date.now();
    const handleVisibilityChange = () => {
      if (document.visibilityState !== "visible") return;
      const nowMs = Date.now();
      setRecheckClockMs(nowMs);
      if (nowMs - lastVisibilitySyncAt >= 30_000) {
        lastVisibilitySyncAt = nowMs;
        void fetchCitizenMe().then((me) => applyMeResponse(me));
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [registeredDeviceId, applyMeResponse]);

  // Sinkronkan ulang saat durasi simulasi drill berakhir otomatis
  const drillExpiresAt = activeEmergency?.is_drill
    ? activeEmergency.drill_expires_at
    : null;
  useEffect(() => {
    if (!drillExpiresAt) return;
    const expiresMs = Date.parse(drillExpiresAt);
    if (!Number.isFinite(expiresMs)) return;

    const delayMs = Math.max(500, expiresMs - Date.now() + 1_000);
    const timer = setTimeout(() => {
      void fetchCitizenMe().then((me) => applyMeResponse(me));
    }, delayMs);

    return () => {
      clearTimeout(timer);
    };
  }, [drillExpiresAt, applyMeResponse]);

  function handleOnboardingComplete(payload: OnboardingCompletePayload) {
    setVulnerability(payload.vulnerability);
    setDevice(payload.device);
    setRiskProfile(payload.riskProfile);
    setLocationNotice(payload.notice ?? null);
    if (payload.updatedAt) setUpdatedAt(payload.updatedAt);
    if (payload.dataMode) setDataMode(payload.dataMode);
    setShowOnboarding(false);
    if (payload.device) {
      void fetchCitizenMe().then((me) => applyMeResponse(me));
    }
  }

  function handleProfileUpdated(payload: {
    vulnerability: VulnerabilityCategory;
    device: CitizenDeviceDto | null;
    riskProfile?: CitizenRiskProfileDto | null;
    activeEmergency?: ActiveEmergencyDto | null;
    coords?: { lat: number; lng: number };
    notice?: string | null;
  }) {
    setVulnerability(payload.vulnerability);
    setDevice(payload.device);
    if (payload.coords) {
      setLastKnownCoords(payload.coords);
    }
    if (payload.riskProfile !== undefined) {
      setRiskProfile(payload.riskProfile);
    }
    if (payload.activeEmergency !== undefined) {
      setActiveEmergency(payload.activeEmergency);
      syncDrillBanner(payload.activeEmergency);
      setRecheckClockMs(Date.now());
    }
    if (payload.notice !== undefined) {
      setLocationNotice(payload.notice);
    }
  }

  const handleLocationUpdated = useCallback(
    (
      response: CitizenLocationResponse,
      coords: { lat: number; lng: number },
    ) => {
      setLastKnownCoords(coords);
      setDevice((prev) => {
        if (response.device) return response.device;
        if (!prev) return prev;
        return {
          ...prev,
          nearest_volcano_code:
            response.risk_profile.within_volcano_area &&
            response.risk_profile.volcano
              ? response.risk_profile.volcano.code
              : null,
          distance_km: response.risk_profile.volcano?.distance_km ?? null,
          bearing_deg: response.risk_profile.volcano?.bearing_deg ?? null,
          sector_name: response.risk_profile.volcano?.sector_name ?? null,
          inside_primary_zone:
            response.risk_profile.exclusion.inside_primary_zone,
          in_sector_warning: response.risk_profile.exclusion.in_sector_warning,
          location_updated_at: new Date().toISOString(),
        };
      });
      setRiskProfile(response.risk_profile);
      const nextEmergency = response.active_emergency ?? null;
      setActiveEmergency(nextEmergency);
      syncDrillBanner(nextEmergency);
      setLocationNotice(null);
      setRecheckClockMs(Date.now());
      if (response.sources) {
        setUpdatedAt(response.sources.updated_at);
        setDataMode(response.sources.mode === "LIVE API" ? "live" : "snapshot");
      }
    },
    [syncDrillBanner],
  );

  function applySavedEmergencyState(payload: {
    status: SafetyStatus;
    result: CitizenEmergencyResponseResult;
    capturedCoords?: { lat: number; lng: number; accuracy_m?: number };
    locationHint?: string | null;
  }) {
    const saved = payload.result.emergency_state;
    setActiveEmergency((prev) =>
      prev?.incident_ref === saved.incident_ref
        ? {
            ...prev,
            my_state: {
              reported_status: saved.reported_status,
              mobility_state: saved.mobility_state,
              displacement_m: saved.displacement_m,
              reported_at: saved.reported_at,
            },
            prompt_reconfirm: null,
          }
        : prev,
    );

    if (payload.capturedCoords) {
      setLastKnownCoords({
        lat: payload.capturedCoords.lat,
        lng: payload.capturedCoords.lng,
      });
    }

    setDevice((prev) =>
      prev
        ? {
            ...prev,
            distance_km: saved.anchor_distance_km ?? prev.distance_km,
            location_updated_at: saved.reconfirmed_at,
          }
        : prev,
    );

    if (payload.result.sources) {
      setUpdatedAt(payload.result.sources.updated_at);
      setDataMode(
        payload.result.sources.mode === "LIVE API" ? "live" : "snapshot",
      );
    }

    setManualAlarmOpen(false);
    setRecheckClockMs(Date.now());

    const label = SAFETY_STATUS_LABELS[payload.status];
    toast.success(`Status terkirim: ${label}`, {
      description:
        payload.locationHint ??
        "Lokasi GPS & status kondisi Anda telah diterima sistem Pusdalops.",
    });
  }

  function handleAlarmResponseSaved(payload: {
    status: SafetyStatus;
    result: CitizenEmergencyResponseResult;
    capturedCoords?: { lat: number; lng: number; accuracy_m?: number };
    locationHint?: string | null;
  }) {
    setDismissedExitedIncident(null);
    setDismissedStaleIncident(null);
    applySavedEmergencyState(payload);
  }

  function handleReconfirmed(payload: {
    reason: ReconfirmPromptReason;
    status: SafetyStatus;
    result: CitizenEmergencyResponseResult;
    capturedCoords?: { lat: number; lng: number; accuracy_m?: number };
  }) {
    const incidentRef = payload.result.emergency_state.incident_ref;
    if (payload.reason === "exited_zone" && payload.status === "need_help") {
      setDismissedExitedIncident(incidentRef);
    } else if (payload.reason === "exited_zone") {
      setDismissedExitedIncident(null);
    }
    if (payload.reason === "stale_need_help") {
      setDismissedStaleIncident(incidentRef);
    }
    applySavedEmergencyState(payload);
  }

  function handleReconfirmSheetOpenChange(nextOpen: boolean) {
    if (nextOpen || !activeEmergency || !reconfirmReason) return;
    if (reconfirmReason === "exited_zone") {
      setDismissedExitedIncident(activeEmergency.incident_ref);
    } else if (reconfirmReason === "stale_need_help") {
      setDismissedStaleIncident(activeEmergency.incident_ref);
    }
  }

  function handleDataDeleted() {
    setDevice(null);
    setRiskProfile(null);
    setActiveEmergency(null);
    setLastKnownCoords(null);
    setVulnerability("general");
    setLocationNotice(null);
    setDrillActive(false);
    setDrillVolcanoName(undefined);
    setManualAlarmOpen(false);
    setDismissedExitedIncident(null);
    setDismissedStaleIncident(null);
    setShowOnboarding(true);
  }

  const alarmOverlayOpen =
    Boolean(activeEmergency) &&
    (shouldShowFullScreenAlarm(activeEmergency) || manualAlarmOpen);

  const reconfirmReason = alarmOverlayOpen
    ? null
    : determineReconfirmPrompt({
        activeEmergency,
        locationUpdatedAt: device?.location_updated_at ?? null,
        nowMs: recheckClockMs,
        dismissedExitedIncidentRef: dismissedExitedIncident,
        dismissedStaleIncidentRef: dismissedStaleIncident,
      });

  if (!hydrated) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-4 text-sm font-semibold text-muted-foreground">
        Memuat Portal Warga VULKAS...
      </div>
    );
  }

  const risikoPanel = (
    <div className="space-y-4">
      <PwaInstallBanner
        deviceRegistered={Boolean(device)}
        serverPushSubscribed={Boolean(device?.push_subscribed)}
        onPushMessage={(msg, ok) => {
          if (ok) {
            toast.success(msg);
          } else {
            toast.error(msg);
          }
        }}
      />
      <CitizenMyRiskView
        device={device}
        vulnerability={vulnerability}
        riskProfile={riskProfile}
        activeEmergency={activeEmergency}
        externalUserCoords={lastKnownCoords}
        locationNotice={locationNotice}
        onOpenProfile={() => setProfileSheetOpen(true)}
        onOpenAlarmOverlay={() => setManualAlarmOpen(true)}
        onOpenFamilyTab={() => handleTabChange("keluarga")}
        onLocationUpdated={handleLocationUpdated}
        onLocationErrorNotice={setLocationNotice}
      />
    </div>
  );

  const peta3dVolcanoCode =
    riskProfile?.volcano?.code ??
    device?.nearest_volcano_code ??
    activeEmergency?.volcano.code ??
    "SMR";

  return (
    <>
      <Toaster />

      <CitizenPortalShell
        activeTab={activeTab}
        onTabChange={handleTabChange}
        dataMode={dataMode}
        updatedAt={updatedAt}
        drillActive={drillActive}
        drillVolcanoName={drillVolcanoName}
        panels={{
          risiko: risikoPanel,
          keluarga: <CircleTabApp radarEmergency={activeEmergency} />,
          "peta-3d": (
            <iframe
              src={`/3d?embed=1&code=${encodeURIComponent(peta3dVolcanoCode)}`}
              title="Peta Topografi 3D Gunung Api"
              className="absolute inset-0 block h-full w-full border-0 bg-ink"
              allow="geolocation"
            />
          ),
        }}
      />

      {showOnboarding && (
        <CitizenOnboardingScreen
          initialVulnerability={vulnerability}
          updatedAt={updatedAt}
          dataMode={dataMode}
          onComplete={handleOnboardingComplete}
        />
      )}

      <CitizenProfileSheet
        open={profileSheetOpen}
        onOpenChange={setProfileSheetOpen}
        device={device}
        vulnerability={vulnerability}
        onProfileUpdated={handleProfileUpdated}
        onDataDeleted={handleDataDeleted}
      />

      <CitizenEmergencyAlarmOverlay
        open={alarmOverlayOpen}
        activeEmergency={activeEmergency}
        device={device}
        vulnerability={vulnerability}
        riskProfile={riskProfile}
        lastKnownCoords={lastKnownCoords}
        updatedAt={updatedAt}
        dataMode={dataMode}
        onResponseSaved={handleAlarmResponseSaved}
      />

      <CitizenReconfirmSheet
        open={reconfirmReason !== null}
        reason={reconfirmReason}
        activeEmergency={activeEmergency}
        device={device}
        riskProfile={riskProfile}
        lastKnownCoords={lastKnownCoords}
        onOpenChange={handleReconfirmSheetOpenChange}
        onReconfirmed={handleReconfirmed}
      />
    </>
  );
}
