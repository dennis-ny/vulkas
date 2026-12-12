import type { SafetyStatus, VulnerabilityCategory } from "@vulkas/shared";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Navigation,
  Siren,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AttributionFooter, type DataSourceMode } from "@/components/shared";
import { Badge, Button } from "@/components/ui";
import {
  type ActiveEmergencyDto,
  type CitizenDeviceDto,
  type CitizenEmergencyResponseResult,
  type CitizenRiskProfileDto,
  getVulnerabilityOption,
  requestBrowserLocationOnce,
  submitCitizenEmergencyResponse,
} from "@/lib/citizen-api";
import {
  type EmergencySirenHandle,
  formatDrillBannerText,
  startEmergencySiren,
  startEmergencyVibration,
  startEmergencyWakeLock,
} from "@/lib/emergency-alarm";

export interface CitizenEmergencyAlarmOverlayProps {
  open: boolean;
  activeEmergency: ActiveEmergencyDto | null;
  device: CitizenDeviceDto | null;
  vulnerability: VulnerabilityCategory;
  riskProfile: CitizenRiskProfileDto | null;
  lastKnownCoords: { lat: number; lng: number } | null;
  updatedAt?: string | null;
  dataMode?: DataSourceMode;
  onResponseSaved: (payload: {
    status: SafetyStatus;
    result: CitizenEmergencyResponseResult;
    capturedCoords?: { lat: number; lng: number; accuracy_m?: number };
    locationHint?: string | null;
  }) => void;
}

function formatDistanceText(
  riskProfile: CitizenRiskProfileDto | null,
  device: CitizenDeviceDto | null,
  vulnerabilityLabel: string,
): string {
  const distanceKm =
    riskProfile?.volcano?.distance_km ?? device?.distance_km ?? null;
  const primaryRadiusKm = riskProfile?.exclusion.primary_radius_km ?? null;
  const insidePrimary =
    riskProfile?.exclusion.inside_primary_zone ??
    device?.inside_primary_zone ??
    false;

  if (distanceKm === null) {
    return `Posisi GPS belum terbaca • Kategori: ${vulnerabilityLabel}`;
  }

  const distLabel = `${distanceKm.toFixed(1).replace(".", ",")} km dari puncak`;
  if (primaryRadiusKm !== null) {
    const zonePhrase = insidePrimary
      ? `di dalam radius larangan ${primaryRadiusKm} km`
      : `di luar radius larangan utama ${primaryRadiusKm} km`;
    return `Posisi Anda: ${distLabel} (${zonePhrase}) • Kategori: ${vulnerabilityLabel}`;
  }

  return `Posisi Anda: ${distLabel} • Kategori: ${vulnerabilityLabel}`;
}

/**
 * Layar W-03: Alarm Darurat Penuh Level IV / Simulasi Drill (*Full-Screen Emergency Takeover*).
 * - Latar #0F0B2C + kartu peringatan utama #F65A4B + pita kuning wajib saat is_drill = true
 * - Menahan layar tetap menyala (`navigator.wakeLock`), menggetarkan perangkat, dan
 *   membunyikan sirene dua-nada (`Web Audio API`) dengan tombol Bisukan Sirene
 * - 3 tombol kapsul ekstra besar (60px) yang langsung mematikan sirene, meminta Live GPS,
 *   dan menyimpan respons darurat ke server.
 */
export function CitizenEmergencyAlarmOverlay({
  open,
  activeEmergency,
  device,
  vulnerability,
  riskProfile,
  lastKnownCoords,
  updatedAt,
  dataMode = "snapshot",
  onResponseSaved,
}: CitizenEmergencyAlarmOverlayProps) {
  const [muted, setMuted] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [submittingStatus, setSubmittingStatus] = useState<SafetyStatus | null>(
    null,
  );
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const sirenRef = useRef<EmergencySirenHandle | null>(null);
  const stopVibrationRef = useRef<(() => void) | null>(null);
  const stopWakeLockRef = useRef<(() => void) | null>(null);

  const stopAudibleFeedback = useCallback(() => {
    if (sirenRef.current) {
      sirenRef.current.stop();
      sirenRef.current = null;
    }
    if (stopVibrationRef.current) {
      stopVibrationRef.current();
      stopVibrationRef.current = null;
    }
    setAudioBlocked(false);
  }, []);

  // Reset mute & pesan error saat insiden baru terbuka
  useEffect(() => {
    if (open && activeEmergency) {
      setMuted(false);
      setSubmittingStatus(null);
      setStatusFeedback(null);
      setErrorMessage(null);
    }
  }, [open, activeEmergency?.incident_ref]);

  // Screen Wake Lock aktif selama layar W-03 terbuka
  useEffect(() => {
    if (!open || !activeEmergency) return;
    stopWakeLockRef.current = startEmergencyWakeLock();
    return () => {
      stopWakeLockRef.current?.();
      stopWakeLockRef.current = null;
    };
  }, [open, activeEmergency?.incident_ref]);

  // Sirene dua-nada & pola getar selama W-03 terbuka dan tidak dibisukan
  useEffect(() => {
    if (!open || !activeEmergency || muted || submittingStatus !== null) {
      stopAudibleFeedback();
      return;
    }

    const siren = startEmergencySiren({
      onBlockedChange: (blocked) => setAudioBlocked(blocked),
    });
    sirenRef.current = siren;
    stopVibrationRef.current = startEmergencyVibration();

    // Jika browser memblokir autoplay audio, buka kunci pada gestur pengguna pertama
    const handleGestureUnlock = () => {
      if (sirenRef.current?.isBlocked()) {
        void sirenRef.current.unlock();
      }
    };
    window.addEventListener("pointerdown", handleGestureUnlock, { passive: true });
    window.addEventListener("keydown", handleGestureUnlock, { passive: true });

    return () => {
      window.removeEventListener("pointerdown", handleGestureUnlock);
      window.removeEventListener("keydown", handleGestureUnlock);
      stopAudibleFeedback();
    };
  }, [
    open,
    activeEmergency?.incident_ref,
    muted,
    submittingStatus,
    stopAudibleFeedback,
  ]);

  if (!open || !activeEmergency) {
    return null;
  }

  const vulnOption = getVulnerabilityOption(vulnerability);
  const positionFactLine = formatDistanceText(
    riskProfile,
    device,
    vulnOption.label,
  );
  const drillBanner = activeEmergency.is_drill
    ? formatDrillBannerText(
        activeEmergency.volcano.name,
        activeEmergency.volcano.status_label,
      )
    : null;

  async function handleSelectStatus(status: SafetyStatus) {
    if (!activeEmergency || submittingStatus !== null) return;

    // 1. Segera hentikan sirene & getaran pada ketukan pertama
    setMuted(true);
    stopAudibleFeedback();
    setErrorMessage(null);
    setSubmittingStatus(status);
    setStatusFeedback("Mengambil titik GPS langsung untuk petugas...");

    try {
      // 2. Minta Live GPS (non-blocking: tetap kirim respons walau izin ditolak/timeout)
      const geo = await requestBrowserLocationOnce(6_000);
      let locationHint: string | null = null;

      if (!geo.ok) {
        locationHint =
          geo.reason === "denied"
            ? "Izinkan lokasi agar petugas mengetahui titik Anda."
            : "Sinyal GPS belum terbaca; status kondisi tetap dikirim ke petugas.";
        setStatusFeedback(locationHint);
      }

      const payloadCoords = geo.ok
        ? { lat: geo.lat, lng: geo.lng, accuracy_m: geo.accuracy_m }
        : lastKnownCoords
          ? { lat: lastKnownCoords.lat, lng: lastKnownCoords.lng }
          : undefined;

      setStatusFeedback("Menyimpan status kondisi Anda...");
      const res = await submitCitizenEmergencyResponse({
        incident_ref: activeEmergency.incident_ref,
        status,
        ...(payloadCoords ?? {}),
      });

      if (!res.ok) {
        setErrorMessage(res.message);
        setStatusFeedback(null);
        setSubmittingStatus(null);
        return;
      }

      onResponseSaved({
        status,
        result: res.data,
        capturedCoords: geo.ok
          ? { lat: geo.lat, lng: geo.lng, accuracy_m: geo.accuracy_m }
          : undefined,
        locationHint,
      });
    } catch {
      setErrorMessage(
        "Terjadi kendala saat mengirim status darurat. Silakan ketuk ulang tombol pilihan Anda.",
      );
      setStatusFeedback(null);
      setSubmittingStatus(null);
    }
  }

  function handleToggleMute() {
    if (!muted && audioBlocked && sirenRef.current) {
      void sirenRef.current.unlock();
      return;
    }
    setMuted((prev) => !prev);
  }

  return (
    <div
      data-screen="W-03"
      role="dialog"
      aria-modal="true"
      aria-labelledby="w03-alarm-title"
      className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-[#0F0B2C] text-white"
    >
      {/* Pita kuning wajib di paling atas apabila dipicu Mode Simulasi Drill */}
      {drillBanner && (
        <div
          role="status"
          aria-live="assertive"
          data-slot="w03-drill-ribbon"
          className="w-full border-b-2 border-[#0F0B2C] bg-[#FED41E] px-4 py-3 text-[#0F0B2C]"
        >
          <div className="mx-auto flex max-w-xl items-center gap-2.5 text-xs font-extrabold leading-snug sm:text-sm">
            <AlertTriangle className="size-5 shrink-0" aria-hidden="true" />
            <span>{drillBanner}</span>
          </div>
        </div>
      )}

      {/* Konten utama layar penuh #0F0B2C */}
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-between gap-6 px-4 py-5 sm:px-6 sm:py-7">
        {/* Baris atas: indikator darurat & tombol Bisukan Sirene */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-bold text-white/90">
            <span className="size-2 animate-pulse rounded-full bg-[#F65A4B]" />
            <span>Alarm Darurat Real-Time</span>
          </span>

          <button
            type="button"
            onClick={handleToggleMute}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/40 bg-white/10 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FED41E]"
          >
            {muted ? (
              <>
                <Volume2 className="size-4 text-[#FED41E]" aria-hidden="true" />
                <span>Bunyikan Sirene</span>
              </>
            ) : audioBlocked ? (
              <>
                <Volume2 className="size-4 text-[#FED41E]" aria-hidden="true" />
                <span>Aktifkan Suara Sirene</span>
              </>
            ) : (
              <>
                <VolumeX className="size-4" aria-hidden="true" />
                <span>Bisukan Sirene</span>
              </>
            )}
          </button>
        </div>

        {/* Kartu Peringatan Utama Merah (#F65A4B, radius 24px) */}
        <div className="space-y-5">
          <section
            aria-label="Informasi Peringatan Gunung Api"
            className="rounded-[24px] bg-[#F65A4B] p-5 text-white shadow-[0_12px_32px_rgba(246,90,75,0.35)] sm:p-6"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="animate-pulse border border-white/30 bg-[#0F0B2C] px-3 py-1 text-[11px] font-extrabold text-white">
                <Siren className="size-3.5 text-[#FED41E]" aria-hidden="true" />
                <span>PERINGATAN DARURAT • LEVEL IV (AWAS)</span>
              </Badge>

              {activeEmergency.is_drill && (
                <Badge className="bg-[#FED41E] px-3 py-1 text-[11px] font-extrabold text-[#0F0B2C]">
                  SIMULASI DRILL
                </Badge>
              )}
            </div>

            <h1
              id="w03-alarm-title"
              className="mt-3 text-[26px] font-extrabold leading-[1.15] tracking-tight text-white sm:text-[30px]"
            >
              G. {activeEmergency.volcano.name} — Jauhi Zona Bahaya
            </h1>

            <p className="mt-3 rounded-2xl bg-[#0F0B2C]/25 px-3.5 py-2.5 text-sm font-semibold leading-relaxed text-white">
              {positionFactLine}
            </p>

            {activeEmergency.is_drill && (
              <p className="mt-2.5 text-xs font-bold text-white/95">
                Status resmi MAGMA untuk G. {activeEmergency.volcano.name}:{" "}
                {activeEmergency.volcano.status_label} (tidak diubah oleh simulasi).
              </p>
            )}
          </section>

          {/* Pertanyaan Tunggal Kontras Tinggi */}
          <div className="space-y-1.5 text-center sm:text-left">
            <h2 className="text-2xl font-extrabold tracking-tight text-white">
              Bagaimana kondisi Anda sekarang?
            </h2>
            <p className="text-sm font-medium text-white/80">
              Ketuk satu pilihan untuk mematikan sirene &amp; mengirim lokasi GPS
              langsung ke petugas.
            </p>
          </div>

          {statusFeedback && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-2.5 rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-xs font-semibold text-white"
            >
              <Loader2 className="size-4 shrink-0 animate-spin text-[#FED41E]" />
              <span>{statusFeedback}</span>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="rounded-2xl border border-[#F65A4B] bg-[#F65A4B]/20 px-4 py-3 text-xs font-bold text-white"
            >
              {errorMessage}
            </div>
          )}

          {/* 3 Tombol Kapsul Ekstra Besar (min 60px) */}
          <div className="flex flex-col gap-3.5">
            <Button
              type="button"
              variant="destructive"
              size="lg"
              disabled={submittingStatus !== null}
              onClick={() => void handleSelectStatus("need_help")}
              className="w-full shadow-[0_8px_20px_rgba(246,90,75,0.35)]"
            >
              {submittingStatus === "need_help" ? (
                <Loader2 className="size-5 animate-spin" aria-hidden="true" />
              ) : (
                <Siren className="size-5" aria-hidden="true" />
              )}
              <span>BUTUH BANTUAN EVAKUASI</span>
            </Button>

            <Button
              type="button"
              variant="accent"
              size="lg"
              disabled={submittingStatus !== null}
              onClick={() => void handleSelectStatus("evacuating")}
              className="w-full"
            >
              {submittingStatus === "evacuating" ? (
                <Loader2 className="size-5 animate-spin" aria-hidden="true" />
              ) : (
                <Navigation className="size-5" aria-hidden="true" />
              )}
              <span>SEDANG MENGUNGSI MANDIRI</span>
            </Button>

            <Button
              type="button"
              variant="safe"
              size="lg"
              disabled={submittingStatus !== null}
              onClick={() => void handleSelectStatus("safe")}
              className="w-full"
            >
              {submittingStatus === "safe" ? (
                <Loader2 className="size-5 animate-spin" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="size-5" aria-hidden="true" />
              )}
              <span>SUDAH DI TEMPAT AMAN</span>
            </Button>
          </div>
        </div>

        {/* Footer Atribusi Resmi Wajib (varian gelap) */}
        <AttributionFooter
          variant="dark"
          updatedAt={updatedAt}
          dataMode={dataMode}
          className="rounded-2xl border border-white/10"
        />
      </div>
    </div>
  );
}
