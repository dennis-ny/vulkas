import { OFFICIAL_ATTRIBUTION, type SafetyStatus } from "@vulkas/shared";
import { CheckCircle2, Clock, Loader2, Navigation, Siren } from "lucide-react";
import { useState } from "react";
import {
  Badge,
  Button,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui";
import {
  type ActiveEmergencyDto,
  type CitizenDeviceDto,
  type CitizenEmergencyResponseResult,
  type CitizenRiskProfileDto,
  requestBrowserLocationOnce,
  submitCitizenEmergencyResponse,
} from "@/lib/citizen-api";
import type { ReconfirmPromptReason } from "@/lib/emergency-alarm";

export interface CitizenReconfirmSheetProps {
  open: boolean;
  reason: ReconfirmPromptReason | null;
  activeEmergency: ActiveEmergencyDto | null;
  device: CitizenDeviceDto | null;
  riskProfile: CitizenRiskProfileDto | null;
  lastKnownCoords: { lat: number; lng: number } | null;
  onOpenChange: (open: boolean) => void;
  onReconfirmed: (payload: {
    reason: ReconfirmPromptReason;
    status: SafetyStatus;
    result: CitizenEmergencyResponseResult;
    capturedCoords?: { lat: number; lng: number; accuracy_m?: number };
  }) => void;
}

/**
 * Bottom Sheet W-04: Kartu Konfirmasi Ulang Kondisi (Anti-Status-Basi).
 * Muncul ringan di atas W-02 pada 2 kondisi:
 * - `exited_zone`: GPS mendeteksi warga keluar dari radius larangan utama & sektor bahaya
 * - `stale_need_help`: warga berstatus `need_help` membuka kembali aplikasi setelah sinyal > 15 menit
 */
export function CitizenReconfirmSheet({
  open,
  reason,
  activeEmergency,
  device,
  riskProfile,
  lastKnownCoords,
  onOpenChange,
  onReconfirmed,
}: CitizenReconfirmSheetProps) {
  const [submitting, setSubmitting] = useState<SafetyStatus | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!activeEmergency || !reason) {
    return null;
  }

  const volcanoName = activeEmergency.volcano.name;
  const distanceKm =
    riskProfile?.volcano?.distance_km ?? device?.distance_km ?? null;
  const primaryRadiusKm = riskProfile?.exclusion.primary_radius_km ?? null;

  const isExitedZone = reason === "exited_zone";
  const previousStatusLabel =
    activeEmergency.my_state?.reported_status === "evacuating"
      ? "Sedang Mengungsi Mandiri"
      : "Butuh Bantuan Evakuasi";
  const distanceFormatted =
    distanceKm !== null ? distanceKm.toFixed(1).replace(".", ",") : null;

  async function handleChoice(status: SafetyStatus) {
    if (!activeEmergency || !reason || submitting !== null) return;

    setErrorMessage(null);
    setSubmitting(status);

    try {
      const geo = await requestBrowserLocationOnce(5_000);
      const payloadCoords = geo.ok
        ? { lat: geo.lat, lng: geo.lng, accuracy_m: geo.accuracy_m }
        : lastKnownCoords
          ? { lat: lastKnownCoords.lat, lng: lastKnownCoords.lng }
          : undefined;

      const res = await submitCitizenEmergencyResponse({
        incident_ref: activeEmergency.incident_ref,
        status,
        ...(payloadCoords ?? {}),
      });

      if (!res.ok) {
        setErrorMessage(res.message);
        setSubmitting(null);
        return;
      }

      setSubmitting(null);
      onReconfirmed({
        reason,
        status,
        result: res.data,
        capturedCoords: geo.ok
          ? { lat: geo.lat, lng: geo.lng, accuracy_m: geo.accuracy_m }
          : undefined,
      });
    } catch {
      setErrorMessage(
        "Gagal mengirim konfirmasi ulang. Periksa koneksi Anda lalu coba kembali.",
      );
      setSubmitting(null);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" data-screen="W-04" className="mx-auto max-w-lg">
        <SheetHeader className="space-y-2">
          <div>
            {isExitedZone ? (
              <Badge variant="safe-soft">
                <Navigation className="size-3" aria-hidden="true" />
                <span>Pembaruan Posisi GPS Otomatis</span>
              </Badge>
            ) : (
              <Badge variant="warning-soft">
                <Clock className="size-3" aria-hidden="true" />
                <span>Konfirmasi Ulang Berkala (&gt; 15 Menit)</span>
              </Badge>
            )}
          </div>

          <SheetTitle>
            {isExitedZone
              ? "Anda Terdeteksi di Luar Radius Larangan"
              : "Konfirmasi Cepat Kondisi Anda"}
          </SheetTitle>

          <SheetDescription className="text-sm leading-relaxed text-foreground/85">
            {isExitedZone ? (
              <>
                Sebelumnya Anda menekan{" "}
                <strong>&ldquo;{previousStatusLabel}&rdquo;</strong>.{" "}
                {distanceFormatted !== null
                  ? `GPS mendeteksi posisi Anda sekarang berjarak ${distanceFormatted} km dari puncak G. ${volcanoName}`
                  : `GPS mendeteksi posisi Anda kini berada di kawasan luar radius larangan G. ${volcanoName}`}
                {primaryRadiusKm !== null
                  ? ` (di luar radius larangan utama ${primaryRadiusKm} km).`
                  : "."}
              </>
            ) : (
              <>
                Anda masih tercatat berstatus{" "}
                <strong>&ldquo;Butuh Bantuan Evakuasi&rdquo;</strong> di sekitar{" "}
                G. {volcanoName}, namun sinyal lokasi terakhir berusia lebih dari
                15 menit. Konfirmasi cepat: apakah Anda masih membutuhkan bantuan
                evakuasi di titik ini?
              </>
            )}
          </SheetDescription>
        </SheetHeader>

        <p className="text-sm font-bold text-foreground">
          {isExitedZone
            ? "Apakah kondisi Anda saat ini sudah aman?"
            : "Pilih status kondisi Anda saat ini:"}
        </p>

        {errorMessage && (
          <p
            role="alert"
            className="rounded-2xl bg-destructive/10 px-3.5 py-2.5 text-xs font-semibold text-destructive"
          >
            {errorMessage}
          </p>
        )}

        <div className="flex flex-col gap-2.5">
          {isExitedZone ? (
            <>
              <Button
                type="button"
                variant="safe"
                size="default"
                disabled={submitting !== null}
                onClick={() => void handleChoice("safe")}
                className="w-full"
              >
                {submitting === "safe" ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                )}
                <span>Ya, Sudah di Tempat Aman</span>
              </Button>

              <Button
                type="button"
                variant="accent"
                size="default"
                disabled={submitting !== null}
                onClick={() => void handleChoice("evacuating")}
                className="w-full"
              >
                {submitting === "evacuating" ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Navigation className="size-4" aria-hidden="true" />
                )}
                <span>Sedang Mengungsi Mandiri</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                size="default"
                disabled={submitting !== null}
                onClick={() => void handleChoice("need_help")}
                className="w-full border-[#F65A4B] text-[#F65A4B] hover:bg-[#F65A4B]/10"
              >
                {submitting === "need_help" ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Siren className="size-4" aria-hidden="true" />
                )}
                <span>Masih Butuh Bantuan di Sini</span>
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="destructive"
                size="default"
                disabled={submitting !== null}
                onClick={() => void handleChoice("need_help")}
                className="w-full"
              >
                {submitting === "need_help" ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Siren className="size-4" aria-hidden="true" />
                )}
                <span>Ya, Masih di Sini (Butuh Bantuan)</span>
              </Button>

              <Button
                type="button"
                variant="accent"
                size="default"
                disabled={submitting !== null}
                onClick={() => void handleChoice("evacuating")}
                className="w-full"
              >
                {submitting === "evacuating" ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Navigation className="size-4" aria-hidden="true" />
                )}
                <span>Sedang Mengungsi Mandiri</span>
              </Button>

              <Button
                type="button"
                variant="safe"
                size="default"
                disabled={submitting !== null}
                onClick={() => void handleChoice("safe")}
                className="w-full"
              >
                {submitting === "safe" ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                )}
                <span>Sudah Mengungsi / Aman</span>
              </Button>
            </>
          )}
        </div>

        <p className="border-t border-border pt-3 text-[11px] leading-relaxed text-muted-foreground">
          Sumber: {OFFICIAL_ATTRIBUTION.provider} ·{" "}
          {OFFICIAL_ATTRIBUTION.disclaimer}
        </p>
      </SheetContent>
    </Sheet>
  );
}
