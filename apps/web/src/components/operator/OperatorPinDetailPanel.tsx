import {
  Check,
  Clock,
  Compass,
  Copy,
  MapPin,
  ShieldAlert,
} from "lucide-react";
import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  toast,
} from "@/components/ui";
import {
  formatPinBucketBadge,
  formatPinMobilitySummary,
  formatRelativeTimeId,
  type OperatorRadarPinDto,
  VULNERABILITY_COLOR_MAP,
} from "@/lib/operator-radar";
import { cn } from "@/lib/utils";

export interface OperatorPinDetailPanelProps {
  privacyLocked: boolean;
  volcanoName: string;
  officialStatusLabel: string;
  primaryRadiusKm: number | null;
  pins: readonly OperatorRadarPinDto[];
  selectedPinTag: string | null;
  onSelectPin: (publicTag: string) => void;
}

/**
 * Panel Samping R-02: Detail Titik Warga (Anonim) + Daftar Prioritas Penjangkauan.
 */
export function OperatorPinDetailPanel({
  privacyLocked,
  volcanoName,
  officialStatusLabel,
  primaryRadiusKm,
  pins,
  selectedPinTag,
  onSelectPin,
}: OperatorPinDetailPanelProps) {
  const [copiedTag, setCopiedTag] = useState<string | null>(null);

  const selectedPin =
    pins.find((p) => p.public_tag === selectedPinTag) ?? pins[0] ?? null;

  async function handleCopyCoords(pin: OperatorRadarPinDto) {
    const coordText = `${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)}`;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(coordText);
      }
      setCopiedTag(pin.public_tag);
      toast.success(`Koordinat ${coordText} disalin ke papan klip.`);
      setTimeout(() => {
        setCopiedTag((prev) => (prev === pin.public_tag ? null : prev));
      }, 2_000);
    } catch {
      toast.info(`Koordinat Warga #${pin.public_tag}: ${coordText}`);
    }
  }

  if (privacyLocked) {
    return (
      <Card className="h-full border-border/80">
        <CardHeader>
          <CardTitle className="text-lg">Detail Titik Warga</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <div className="rounded-2xl bg-background p-4 leading-relaxed">
            <p className="font-bold text-foreground">
              Koordinat individu terkunci di server
            </p>
            <p className="mt-1.5 text-xs">
              G. {volcanoName} berstatus {officialStatusLabel}. Daftar titik
              warga hanya dibuka saat Level III/IV, letusan baru (VEN), atau
              Simulasi Latihan aktif.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const nowMs = Date.now();

  return (
    <div data-screen="R-02" className="flex h-full flex-col gap-4">
      {/* Kartu Detail Titik Terpilih */}
      <Card className="border-border/80">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-lg">
              {selectedPin
                ? `Detail Titik Warga #${selectedPin.public_tag}`
                : "Detail Titik Warga"}
            </CardTitle>
            {selectedPin && (
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold text-white"
                style={{
                  backgroundColor:
                    VULNERABILITY_COLOR_MAP[selectedPin.vulnerability].color,
                }}
              >
                {VULNERABILITY_COLOR_MAP[selectedPin.vulnerability].label}
              </span>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {!selectedPin ? (
            <p className="rounded-2xl bg-background p-4 text-xs font-medium text-muted-foreground">
              Belum ada perangkat warga terdeteksi yang cocok dengan filter
              aktif pada kawasan G. {volcanoName}.
            </p>
          ) : (
            <>
              <div>
                <Badge
                  variant={
                    formatPinBucketBadge(
                      selectedPin.emergency.effective_bucket,
                    ).variant
                  }
                >
                  {
                    formatPinBucketBadge(
                      selectedPin.emergency.effective_bucket,
                    ).label
                  }
                </Badge>
              </div>

              {/* Evaluasi Pergerakan Otomatis */}
              <div className="rounded-2xl bg-background p-3 text-xs font-semibold leading-relaxed text-foreground">
                {formatPinMobilitySummary(selectedPin, primaryRadiusKm, nowMs)}
              </div>

              {/* Fakta Spasial */}
              <div className="space-y-2 text-xs text-foreground">
                <div className="flex items-start gap-2">
                  <Compass
                    className="mt-0.5 size-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span>
                    {selectedPin.distance_km !== null
                      ? `${selectedPin.distance_km.toFixed(1).replace(".", ",")} km arah ${selectedPin.sector_name ?? "-"} dari puncak`
                      : "Jarak ke puncak belum dihitung"}{" "}
                    •{" "}
                    {selectedPin.inside_primary_zone && primaryRadiusKm !== null
                      ? `Di dalam radius larangan ${primaryRadiusKm} km`
                      : selectedPin.in_sector_warning
                        ? "Di dalam sektor bahaya rekomendasi"
                        : primaryRadiusKm !== null
                          ? `Di luar radius larangan utama ${primaryRadiusKm} km`
                          : "Kawasan sekitar gunung"}
                  </span>
                </div>

                {(selectedPin.krb_level || selectedPin.landslide_class) && (
                  <div className="flex items-start gap-2">
                    <ShieldAlert
                      className="mt-0.5 size-4 shrink-0 text-alert"
                      aria-hidden="true"
                    />
                    <span>
                      {[
                        selectedPin.krb_level,
                        selectedPin.landslide_class
                          ? `Gerakan Tanah: ${selectedPin.landslide_class}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </div>
                )}

                <div className="flex items-start gap-2 text-muted-foreground">
                  <Clock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span>
                    {selectedPin.accuracy_m !== null
                      ? `Akurasi ±${Math.round(selectedPin.accuracy_m)} m · `
                      : ""}
                    Sinyal{" "}
                    {formatRelativeTimeId(
                      selectedPin.location_updated_at,
                      nowMs,
                    )}
                    {selectedPin.freshness === "stale" ? " (Sinyal Lama)" : ""}
                  </span>
                </div>
              </div>

              {/* Koordinat + Tombol Salin Koordinat */}
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-card px-3 py-2">
                <div className="flex items-center gap-2 font-mono text-xs font-bold text-foreground">
                  <MapPin
                    className="size-3.5 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span>
                    {selectedPin.lat.toFixed(5)}, {selectedPin.lng.toFixed(5)}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 px-3 text-[11px]"
                  onClick={() => void handleCopyCoords(selectedPin)}
                >
                  {copiedTag === selectedPin.public_tag ? (
                    <>
                      <Check
                        className="size-3.5 text-safe"
                        aria-hidden="true"
                      />
                      <span>Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="size-3.5" aria-hidden="true" />
                      <span>Salin Koordinat</span>
                    </>
                  )}
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Daftar Prioritas Penjangkauan */}
      <Card className="flex-1 border-border/80">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">
            Daftar Prioritas Penjangkauan ({pins.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {pins.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Tidak ada titik untuk filter ini.
            </p>
          ) : (
            <div className="max-h-[300px] space-y-2 overflow-y-auto pr-1">
              {pins.map((pin) => {
                const isSelected = selectedPin?.public_tag === pin.public_tag;
                const vulnMeta = VULNERABILITY_COLOR_MAP[pin.vulnerability];
                const bucketMeta = formatPinBucketBadge(
                  pin.emergency.effective_bucket,
                );
                return (
                  <button
                    key={pin.public_tag}
                    type="button"
                    onClick={() => onSelectPin(pin.public_tag)}
                    className={cn(
                      "w-full cursor-pointer rounded-2xl border p-2.5 text-left transition-colors",
                      isSelected
                        ? "border-primary bg-primary/5"
                        : "border-border bg-card hover:bg-muted/60",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="size-2.5 rounded-full"
                          style={{ backgroundColor: vulnMeta.color }}
                        />
                        <span className="text-xs font-extrabold text-foreground">
                          Warga #{pin.public_tag} · {vulnMeta.label}
                        </span>
                      </div>
                      <span className="text-[11px] font-semibold text-muted-foreground">
                        {pin.distance_km !== null
                          ? `${pin.distance_km.toFixed(1).replace(".", ",")} km`
                          : "-"}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] font-medium text-muted-foreground">
                      {bucketMeta.label}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
