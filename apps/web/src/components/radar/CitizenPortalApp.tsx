import type { VulnerabilityCategory } from "@vulkas/shared";
import {
  AlertTriangle,
  MapPin,
  MapPinOff,
  SlidersHorizontal,
} from "lucide-react";
import { useEffect, useState } from "react";
import { CitizenPortalShell } from "@/components/portal/CitizenPortalShell";
import {
  type DataSourceMode,
  VolcanoLevelBadge,
} from "@/components/shared";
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
  type CitizenDeviceDto,
  type CitizenRiskProfileDto,
  fetchCitizenMe,
  getVulnerabilityOption,
  readOnboardingSkipped,
} from "@/lib/citizen-api";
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

  function handleDataDeleted() {
    setDevice(null);
    setRiskProfile(null);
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

  const vulnOption = getVulnerabilityOption(vulnerability);
  const hasGpsLocation = Boolean(device?.location_updated_at || riskProfile);

  const risikoPanel = (
    <div className="space-y-4">
      {/* Baris status profil cepat (ketuk untuk membuka W-05) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setProfileSheetOpen(true)}
          className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-xs font-bold text-foreground shadow-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span
            aria-hidden="true"
            className="size-2.5 rounded-full"
            style={{ backgroundColor: vulnOption.dotColor }}
          />
          <span>Kategori: {vulnOption.label}</span>
          <SlidersHorizontal
            className="size-3.5 text-muted-foreground"
            aria-hidden="true"
          />
        </button>

        <Badge variant={hasGpsLocation ? "safe-soft" : "warning-soft"}>
          {hasGpsLocation ? (
            <>
              <MapPin className="size-3" aria-hidden="true" />
              <span>GPS Aktif</span>
            </>
          ) : (
            <>
              <MapPinOff className="size-3" aria-hidden="true" />
              <span>Lokasi Belum Aktif</span>
            </>
          )}
        </Badge>
      </div>

      {/* Banner pengingat non-blocking bila GPS ditolak / masuk tanpa lokasi */}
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
              onClick={() => setProfileSheetOpen(true)}
            >
              Atur Lokasi &amp; Profil
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Ringkasan Risiko Faktual (tanpa vonis buatan) */}
      {riskProfile?.volcano ? (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <VolcanoLevelBadge
                level={
                  Math.min(4, Math.max(1, riskProfile.volcano.status_level)) as
                    | 1
                    | 2
                    | 3
                    | 4
                }
              />
              {riskProfile.volcano.status_since && (
                <span className="text-xs font-medium text-muted-foreground">
                  sejak {riskProfile.volcano.status_since}
                </span>
              )}
            </div>
            <CardTitle className="mt-1 text-xl">
              G. {riskProfile.volcano.name} ({riskProfile.volcano.code})
            </CardTitle>
            <CardDescription>{riskProfile.factual_summary}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {riskProfile.exclusion.sector_warnings.length > 0 && (
              <div className="rounded-2xl bg-warning/15 px-3.5 py-2.5 text-xs font-semibold text-foreground">
                {riskProfile.exclusion.sector_warnings.map((warning) => (
                  <p key={warning}>⚠ {warning}</p>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {riskProfile.geohazard.krb_level && (
                <Badge variant="outline">
                  {riskProfile.geohazard.krb_level}
                </Badge>
              )}
              {riskProfile.geohazard.landslide_class && (
                <Badge variant="outline">
                  Longsor: {riskProfile.geohazard.landslide_class}
                </Badge>
              )}
              <Badge variant="secondary">
                Jarak: {riskProfile.volcano.distance_km.toFixed(1).replace(".", ",")} km ({riskProfile.volcano.sector_name})
              </Badge>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card variant="hero">
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="accent">Pilar 1 · Risiko Saya</Badge>
              {device && (
                <Badge
                  variant="outline"
                  className="border-white/30 bg-white/10 text-white"
                >
                  Perangkat #{device.public_tag}
                </Badge>
              )}
            </div>
            <CardTitle className="mt-2 text-2xl">
              Pemantauan Risiko Gunung Api di Sekitar Anda
            </CardTitle>
            <CardDescription className="text-white/85">
              {hasGpsLocation
                ? "Profil perangkat Anda aktif. Peta interaktif Risiko Saya siap menampilkan jarak faktual terhadap puncak gunung api terdekat."
                : "Aktifkan izin lokasi di panel profil untuk menghitung jarak faktual ke puncak gunung api terdekat dan menerima alarm darurat Level IV."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              type="button"
              variant="accent"
              size="sm"
              onClick={() => setProfileSheetOpen(true)}
            >
              <SlidersHorizontal className="size-4" aria-hidden="true" />
              <span>Buka Pengaturan Profil &amp; Lokasi</span>
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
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
