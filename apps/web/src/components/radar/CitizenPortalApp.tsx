import type { VulnerabilityCategory } from "@vulkas/shared";
import { useEffect, useState } from "react";
import { CircleTabApp } from "@/components/circle";
import { CitizenPortalShell } from "@/components/portal/CitizenPortalShell";
import type { DataSourceMode } from "@/components/shared";
import {
  type CitizenDeviceDto,
  type CitizenLocationResponse,
  type CitizenMeResponse,
  type CitizenRiskProfileDto,
  fetchCitizenMe,
  readOnboardingSkipped,
} from "@/lib/citizen-api";
import { CitizenMyRiskView } from "./CitizenMyRiskView";
import {
  CitizenOnboardingScreen,
  type OnboardingCompletePayload,
} from "./CitizenOnboardingScreen";
import { CitizenProfileSheet } from "./CitizenProfileSheet";

export interface CitizenPortalAppProps {
  initialUpdatedAt?: string | null;
  initialDataMode?: DataSourceMode;
}

/**
 * Orkestrator Portal Warga (W-01 Orientasi Awal + W-05 Panel Profil & Privasi)
 * di atas CitizenPortalShell.
 */
export function CitizenPortalApp({
  initialUpdatedAt = null,
  initialDataMode = "snapshot",
}: CitizenPortalAppProps) {
  const [hydrated, setHydrated] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(true);
  const [profileSheetOpen, setProfileSheetOpen] = useState(false);

  const [device, setDevice] = useState<CitizenDeviceDto | null>(null);
  const [vulnerability, setVulnerability] =
    useState<VulnerabilityCategory>("general");
  const [riskProfile, setRiskProfile] =
    useState<CitizenRiskProfileDto | null>(null);
  const [activeEmergency, setActiveEmergency] =
    useState<CitizenMeResponse["active_emergency"]>(null);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(initialUpdatedAt);
  const [dataMode, setDataMode] = useState<DataSourceMode>(initialDataMode);
  const [drillActive, setDrillActive] = useState(false);
  const [drillVolcanoName, setDrillVolcanoName] = useState<string | undefined>(
    undefined,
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
        setDevice(me.device);
        setVulnerability(me.device.vulnerability);
        setActiveEmergency(me.active_emergency ?? null);
        setShowOnboarding(false);
        if (me.active_emergency?.is_drill) {
          setDrillActive(true);
          setDrillVolcanoName(me.active_emergency.volcano.name);
        }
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
  }, []);

  function handleOnboardingComplete(payload: OnboardingCompletePayload) {
    setVulnerability(payload.vulnerability);
    setDevice(payload.device);
    setRiskProfile(payload.riskProfile);
    setLocationNotice(payload.notice ?? null);
    if (payload.updatedAt) setUpdatedAt(payload.updatedAt);
    if (payload.dataMode) setDataMode(payload.dataMode);
    setShowOnboarding(false);
  }

  function handleProfileUpdated(payload: {
    vulnerability: VulnerabilityCategory;
    device: CitizenDeviceDto | null;
    riskProfile?: CitizenRiskProfileDto | null;
    notice?: string | null;
  }) {
    setVulnerability(payload.vulnerability);
    setDevice(payload.device);
    if (payload.riskProfile !== undefined) {
      setRiskProfile(payload.riskProfile);
    }
    if (payload.notice !== undefined) {
      setLocationNotice(payload.notice);
    }
  }

  function handleLocationUpdated(response: CitizenLocationResponse) {
    setDevice(response.device);
    setRiskProfile(response.risk_profile);
    setActiveEmergency(response.active_emergency ?? null);
    setLocationNotice(null);
    if (response.sources) {
      setUpdatedAt(response.sources.updated_at);
      setDataMode(response.sources.mode === "LIVE API" ? "live" : "snapshot");
    }
    if (response.active_emergency?.is_drill) {
      setDrillActive(true);
      setDrillVolcanoName(response.active_emergency.volcano.name);
    } else {
      setDrillActive(false);
      setDrillVolcanoName(undefined);
    }
  }

  function handleDataDeleted() {
    setDevice(null);
    setRiskProfile(null);
    setActiveEmergency(null);
    setVulnerability("general");
    setLocationNotice(null);
    setDrillActive(false);
    setDrillVolcanoName(undefined);
    setShowOnboarding(true);
  }

  if (!hydrated) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-4 text-sm font-semibold text-muted-foreground">
        Memuat Portal Warga VULKAS...
      </div>
    );
  }

  if (showOnboarding) {
    return (
      <CitizenOnboardingScreen
        initialVulnerability={vulnerability}
        updatedAt={updatedAt}
        dataMode={dataMode}
        onComplete={handleOnboardingComplete}
      />
    );
  }

  const risikoPanel = (
    <CitizenMyRiskView
      device={device}
      vulnerability={vulnerability}
      riskProfile={riskProfile}
      activeEmergency={activeEmergency}
      locationNotice={locationNotice}
      onOpenProfile={() => setProfileSheetOpen(true)}
      onLocationUpdated={handleLocationUpdated}
      onLocationErrorNotice={setLocationNotice}
    />
  );

  return (
    <>
      <CitizenPortalShell
        dataMode={dataMode}
        updatedAt={updatedAt}
        drillActive={drillActive}
        drillVolcanoName={drillVolcanoName}
        panels={{
          risiko: risikoPanel,
          keluarga: <CircleTabApp />,
        }}
      />

      <CitizenProfileSheet
        open={profileSheetOpen}
        onOpenChange={setProfileSheetOpen}
        device={device}
        vulnerability={vulnerability}
        onProfileUpdated={handleProfileUpdated}
        onDataDeleted={handleDataDeleted}
      />
    </>
  );
}
