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
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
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
        "Anda masuk tanpa mengaktifkan lokasi GPS. Anda tetap dapat melihat daftar gunung, rekomendasi resmi, peta 3D, dan Lingkar Keluarga.",
    });
  }

  return (
    <div
      data-screen="W-01"
      className="flex min-h-dvh flex-col bg-background text-foreground"
    >
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-5 px-4 py-8">
        {/* Header identitas ringkas + badge Tanpa Daftar Akun */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Badge variant="accent" className="px-3.5 py-1.5 text-xs">
              Tanpa Daftar Akun
            </Badge>
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold tracking-tight text-foreground">
              <span className="inline-flex size-6 items-center justify-center rounded-full bg-ink text-accent">
                <Mountain className="size-3.5" aria-hidden="true" />
              </span>
              VULKAS
            </span>
          </div>

          <h1 className="text-[28px] font-extrabold leading-[1.18] tracking-tight text-foreground">
            Deteksi Risiko Gunung Api di Sekitar Anda
          </h1>

          <p className="text-[15px] leading-relaxed text-muted-foreground">
            Ketahui jarak posisi Anda dari puncak gunung api dan terima
            peringatan darurat layar penuh saat aktivitas meningkat.
          </p>
        </div>

        {/* Kartu Kategori Kerentanan Pribadi (1-ketukan, 2x2 grid) */}
        <Card className="border-border/80">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">Kategori Saya (Opsional)</CardTitle>
            <CardDescription className="text-sm">
              Membantu petugas mengenali kebutuhan prioritas bila terjadi
              evakuasi darurat.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <VulnerabilityPicker
              value={vulnerability}
              onChange={setVulnerability}
              disabled={submitting}
            />
            <p className="rounded-2xl bg-background px-3.5 py-2.5 text-xs font-medium text-muted-foreground">
              Pilihan aktif:{" "}
              <span className="font-bold text-foreground">
                {selectedOption.label}
              </span>{" "}
              — {selectedOption.description}.
            </p>
          </CardContent>
        </Card>

        {/* Kartu Kotak Centang Persetujuan Lokasi Berjenjang (Teks Baku Bagian 7) */}
        <Card className="border-border/80">
          <CardContent className="p-4">
            <label
              htmlFor="citizen-consent-checkbox"
              className="flex cursor-pointer items-start gap-3"
            >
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
              <span className="space-y-1.5 text-[13px] leading-relaxed text-foreground">
                <span className="flex items-center gap-1.5 font-bold">
                  <ShieldCheck
                    className="size-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  Persetujuan Lokasi Anonim Berjenjang
                </span>
                <span className="block text-muted-foreground">
                  {CITIZEN_LOCATION_CONSENT_TEXT}
                </span>
              </span>
            </label>
            {consentError && (
              <p
                role="alert"
                className="mt-2.5 rounded-xl bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive"
              >
                {consentError}
              </p>
            )}
          </CardContent>
        </Card>

        {/* Aksi Utama & Sekunder */}
        <div className="space-y-2.5 pt-1">
          <Button
            type="button"
            size="default"
            className="w-full"
            disabled={submitting}
            onClick={handleActivateLocation}
          >
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>Mengaktifkan Lokasi...</span>
              </>
            ) : (
              <>
                <MapPin className="size-4" aria-hidden="true" />
                <span>Aktifkan Lokasi &amp; Mulai</span>
              </>
            )}
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-full text-muted-foreground hover:text-foreground"
            disabled={submitting}
            onClick={handleEnterWithoutLocation}
          >
            Masuk Tanpa Lokasi
          </Button>
        </div>
      </main>

      <AttributionFooter updatedAt={updatedAt} dataMode={dataMode} />
    </div>
  );
}
