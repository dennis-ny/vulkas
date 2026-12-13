import type { VulnerabilityCategory } from "@vulkas/shared";
import { Loader2, MapPin, Mountain, ShieldCheck } from "lucide-react";
import { useState } from "react";
import {
  AttributionFooter,
  type DataSourceMode,
} from "@/components/shared";
import {
  Badge,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui";
import {
  CITIZEN_LOCATION_CONSENT_TEXT,
  type CitizenDeviceDto,
  type CitizenRiskProfileDto,
  getVulnerabilityOption,
  requestBrowserLocationOnce,
  requestNotificationPermissionSafe,
  saveCitizenProfile,
  submitCitizenLocation,
  writeOnboardingSkipped,
} from "@/lib/citizen-api";
import { VulnerabilityPicker } from "./VulnerabilityPicker";

export interface OnboardingCompletePayload {
  mode: "location_enabled" | "location_denied" | "without_location";
  vulnerability: VulnerabilityCategory;
  device: CitizenDeviceDto | null;
  riskProfile: CitizenRiskProfileDto | null;
  notice?: string | null;
  updatedAt?: string | null;
  dataMode?: DataSourceMode;
}

export interface CitizenOnboardingScreenProps {
  initialVulnerability?: VulnerabilityCategory;
  updatedAt?: string | Date | null;
  dataMode?: DataSourceMode;
  onComplete: (payload: OnboardingCompletePayload) => void;
}

/**
 * Layar W-01: Orientasi Awal Ramah-Lansia (Tanpa Daftar Akun / Tanpa Login).
 * Meminta pilihan 1-ketukan kategori kerentanan, persetujuan lokasi berjenjang,
 * izin Geolocation & Notification, atau opsi Masuk Tanpa Lokasi.
 */
export function CitizenOnboardingScreen({
  initialVulnerability = "general",
  updatedAt,
  dataMode = "snapshot",
  onComplete,
}: CitizenOnboardingScreenProps) {
  const [vulnerability, setVulnerability] =
    useState<VulnerabilityCategory>(initialVulnerability);
  const [consentChecked, setConsentChecked] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);

  const selectedOption = getVulnerabilityOption(vulnerability);

  async function handleActivateLocation() {
    if (!consentChecked) {
      setConsentError(
        "Centang kotak persetujuan terlebih dahulu, atau pilih Masuk Tanpa Lokasi.",
      );
      return;
    }

    setConsentError(null);
    setSubmitting(true);

    try {
      // 1. Simpan profil perangkat anonim (tanpa akun/email/kata sandi)
      const profileRes = await saveCitizenProfile({
        consent: true,
        vulnerability,
      });

      const device = profileRes.ok ? profileRes.data.device : null;
      const latestSources = profileRes.ok ? profileRes.data.sources : undefined;

      // 2. Minta izin notifikasi darurat & lokasi GPS secara paralel (non-blocking)
      const [geoResult] = await Promise.all([
        requestBrowserLocationOnce(10_000),
        requestNotificationPermissionSafe(),
      ]);

      writeOnboardingSkipped(false);

      if (geoResult.ok) {
        const locRes = await submitCitizenLocation({
          lat: geoResult.lat,
          lng: geoResult.lng,
          accuracy_m: geoResult.accuracy_m,
        });

        const sources = locRes.ok ? locRes.data.sources : latestSources;
        onComplete({
          mode: "location_enabled",
          vulnerability,
          device: locRes.ok ? (locRes.data.device ?? device) : device,
          riskProfile: locRes.ok ? locRes.data.risk_profile : null,
          notice: locRes.ok
            ? null
            : "Lokasi aktif, namun pembaruan ke server tertunda. Anda tetap dapat menggunakan aplikasi.",
          updatedAt: sources?.updated_at ?? null,
          dataMode: sources
            ? sources.mode === "LIVE API"
              ? "live"
              : "snapshot"
            : dataMode,
        });
        return;
      }

      // Kondisi: izin GPS ditolak atau tidak tersedia — TIDAK memblokir layar!
      const reasonMessage =
        geoResult.reason === "denied"
          ? "Izin lokasi browser ditolak. Aplikasi tetap dapat digunakan; Anda dapat mengaktifkan lokasi kapan saja dari panel profil."
          : geoResult.reason === "timeout"
            ? "Sinyal GPS membutuhkan waktu terlalu lama. Aplikasi tetap terbuka dan Anda dapat mencoba lagi nanti."
            : "Lokasi perangkat tidak tersedia saat ini. Anda tetap dapat menjelajahi seluruh fitur aplikasi.";

      onComplete({
        mode: "location_denied",
        vulnerability,
        device,
        riskProfile: null,
        notice: reasonMessage,
        updatedAt: latestSources?.updated_at ?? null,
        dataMode: latestSources
          ? latestSources.mode === "LIVE API"
            ? "live"
            : "snapshot"
          : dataMode,
      });
    } finally {
      setSubmitting(false);
    }
  }

  function handleEnterWithoutLocation() {
    writeOnboardingSkipped(true);
    onComplete({
      mode: "without_location",
      vulnerability,
      device: null,
      riskProfile: null,
      notice:
        "Anda masuk tanpa mengaktifkan lokasi GPS. Anda tetap dapat melihat daftar gunung dan Peta 3D serta mengakses Lingkar Keluarga.",
    });
  }

  return (
    <Dialog open>
      <div aria-hidden="true" className="min-h-dvh bg-background" />
      <DialogContent
        data-screen="W-01"
        showCloseButton={false}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
        className="flex max-h-[calc(100dvh-2rem)] max-w-3xl flex-col gap-0 overflow-hidden p-0"
      >
        <div className="min-h-0 overflow-y-auto overscroll-contain">
          <header className="space-y-2.5 px-4 pb-4 pt-4 sm:px-6 sm:pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold tracking-tight">
                <span className="inline-flex size-6 items-center justify-center rounded-full bg-ink text-accent">
                  <Mountain className="size-3.5" aria-hidden="true" />
                </span>
                VULKAS
              </span>
              <Badge variant="accent" className="px-3 py-1 text-xs">
                Tanpa Daftar Akun
              </Badge>
            </div>
            <DialogTitle>Deteksi Risiko Gunung Api di Sekitar Anda</DialogTitle>
            <DialogDescription>
              Ketahui jarak Anda dari puncak gunung api dan terima peringatan
              saat aktivitas meningkat.
            </DialogDescription>
          </header>

          <div className="grid gap-3 px-4 pb-4 sm:grid-cols-2 sm:px-6">
            <section aria-labelledby="onboarding-category-title" className="min-w-0 space-y-2 rounded-[24px] border border-border p-3">
              <h2 id="onboarding-category-title" className="text-sm font-extrabold">
                Kategori Saya (Opsional)
              </h2>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Membantu petugas mengenali kebutuhan prioritas saat evakuasi.
              </p>
              <VulnerabilityPicker
                value={vulnerability}
                onChange={setVulnerability}
                disabled={submitting}
                className="gap-1.5 [&_button]:min-h-11 [&_button]:gap-1 [&_button]:px-2 [&_button]:py-2 [&_button>span]:gap-1 [&_.truncate]:whitespace-normal [&_.truncate]:text-xs"
              />
              <p className="text-xs leading-relaxed text-muted-foreground">
                {selectedOption.description}.
              </p>
            </section>

            <section className="min-w-0 rounded-[24px] border border-border bg-background p-3">
              <label htmlFor="citizen-consent-checkbox" className="flex cursor-pointer items-start gap-2.5">
                <Checkbox
                  id="citizen-consent-checkbox"
                  checked={consentChecked}
                  onCheckedChange={(checked) => {
                    setConsentChecked(checked === true);
                    if (checked === true) setConsentError(null);
                  }}
                  disabled={submitting}
                  className="mt-0.5"
                />
                <span className="min-w-0 space-y-1.5 text-[13px] leading-relaxed">
                  <span className="flex items-start gap-1.5 font-bold">
                    <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                    Persetujuan Lokasi Anonim Berjenjang
                  </span>
                  <span className="block text-muted-foreground">{CITIZEN_LOCATION_CONSENT_TEXT}</span>
                </span>
              </label>
            </section>
          </div>

          <AttributionFooter updatedAt={updatedAt} dataMode={dataMode} />
        </div>

        <div className="shrink-0 border-t border-border bg-card p-3 sm:px-6">
          {consentError && (
            <p role="alert" className="mb-2 text-xs font-semibold text-destructive">
              {consentError}
            </p>
          )}
          <div className="grid gap-1.5 sm:grid-cols-2 sm:gap-3">
            <Button
              type="button"
              className="min-h-11 w-full"
              disabled={submitting}
              onClick={handleActivateLocation}
            >
              {submitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Mengaktifkan Lokasi...
                </>
              ) : (
                <>
                  <MapPin className="size-4" aria-hidden="true" />
                  Aktifkan Lokasi &amp; Mulai
                </>
              )}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full"
              disabled={submitting}
              onClick={handleEnterWithoutLocation}
            >
              Masuk Tanpa Lokasi
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
