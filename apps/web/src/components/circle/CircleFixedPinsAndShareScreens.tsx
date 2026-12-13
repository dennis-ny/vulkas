import { OFFICIAL_ATTRIBUTION } from "@vulkas/shared";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Compass,
  Copy,
  Home,
  Loader2,
  MapPin,
  MessageCircle,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { VolcanoLevelBadge } from "@/components/shared";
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
  Input,
} from "@/components/ui";
import {
  type CircleRiskProfileDto,
  type CircleShareTextResponse,
  type CircleStateResponse,
  composeFixedPinLabel,
  createCircleFixedPin,
  deleteCircleFixedPin,
  FIXED_PIN_LABEL_PRESETS,
  type FixedPinLabelPreset,
  fetchCircleShareText,
  fetchPublicRisk,
  formatDateId,
  formatWibClock,
  MAX_CIRCLE_FIXED_PINS,
  MAX_FIXED_PIN_LABEL_LENGTH,
  updateCircleFixedPin,
} from "@/lib/circle-api";
import { cn } from "@/lib/utils";
import { CirclePointPickerMap } from "./CirclePointPickerMap";

type CircleFixedPinItem = CircleStateResponse["fixed_pins"][number];

function parseInitialLabelPreset(label?: string): {
  preset: FixedPinLabelPreset;
  custom: string;
} {
  if (!label) return { preset: "Rumah", custom: "" };
  for (const p of FIXED_PIN_LABEL_PRESETS) {
    if (p === "Lainnya") continue;
    if (label === p) return { preset: p, custom: "" };
    if (label.startsWith(`${p} – `) || label.startsWith(`${p} - `)) {
      return { preset: p, custom: label.slice(p.length + 3).trim() };
    }
  }
  return { preset: "Lainnya", custom: label };
}

function readBrowserGpsForPin(): Promise<
  | { ok: true; lat: number; lng: number }
  | { ok: false; message: string }
> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    return Promise.resolve({
      ok: false,
      message: "Browser tidak mendukung GPS. Silakan ketuk lokasi langsung di peta.",
    });
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          ok: true,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        }),
      (err) =>
        resolve({
          ok: false,
          message:
            err.code === err.PERMISSION_DENIED
              ? "Izin lokasi belum diberikan. Ketuk lokasi langsung di peta di bawah."
              : "Sinyal GPS belum ditemukan. Ketuk lokasi langsung di peta di bawah.",
        }),
      {
        enableHighAccuracy: true,
        timeout: 12_000,
        maximumAge: 30_000,
      },
    );
  });
}

function PinRiskPreviewCard({ risk }: { risk: CircleRiskProfileDto }) {
  const regionLine = [risk.geohazard.regency, risk.geohazard.province]
    .filter(Boolean)
    .join(", ");

  return (
    <Card
      data-testid="pin-risk-preview"
      className="border-primary/30 bg-secondary/25"
    >
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">
            Pratinjau Profil Risiko Titik
          </CardTitle>
          <Badge variant="secondary">Belum disimpan</Badge>
        </div>
        <CardDescription>
          Periksa jarak, radius larangan resmi, dan KRB titik ini sebelum
          menekan Simpan.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {risk.volcano && (
          <div className="space-y-1.5 rounded-2xl bg-card p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <VolcanoLevelBadge level={risk.volcano.status_level} />
              {risk.volcano.status_since && (
                <span className="text-xs font-medium text-muted-foreground">
                  sejak {formatDateId(risk.volcano.status_since)}
                </span>
              )}
            </div>
            <p className="text-sm font-extrabold text-foreground">
              G. {risk.volcano.name} ({risk.volcano.code})
            </p>
            <p className="text-xs font-semibold text-foreground">
              {risk.volcano.distance_km.toFixed(1).replace(".", ",")} km arah{" "}
              {risk.volcano.sector_name} dari puncak
            </p>
            <p className="text-xs text-muted-foreground">
              {!risk.exclusion.unreadable &&
              risk.exclusion.primary_radius_km !== null
                ? risk.exclusion.inside_primary
                  ? `Berada di dalam radius larangan resmi ${risk.exclusion.primary_radius_km} km`
                  : `Berada di luar radius larangan resmi ${risk.exclusion.primary_radius_km} km`
                : "Radius larangan: lihat rekomendasi resmi"}
            </p>
            {risk.exclusion.sector_warnings.map((w) => (
              <p
                key={w}
                className="rounded-xl bg-warning/15 px-3 py-1.5 text-xs font-bold text-foreground"
              >
                ⚠ {w}
              </p>
            ))}
          </div>
        )}

        <div className="grid gap-2 rounded-2xl border border-border bg-card p-3.5 text-xs sm:grid-cols-2">
          {regionLine && (
            <div>
              <span className="block text-[11px] text-muted-foreground">
                Wilayah
              </span>
              <span className="font-bold text-foreground">{regionLine}</span>
            </div>
          )}
          <div>
            <span className="block text-[11px] text-muted-foreground">
              Kawasan Rawan Bencana (KRB)
            </span>
            <span className="font-bold text-foreground">
              {risk.hazard_unavailable
                ? "Data bahaya belum tersedia"
                : (risk.geohazard.krb_level ?? "Di luar KRB terpetakan")}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-muted-foreground">
              Kerentanan Gerakan Tanah
            </span>
            <span className="font-bold text-foreground">
              {risk.hazard_unavailable
                ? "Belum tersedia"
                : (risk.geohazard.landslide_class ?? "Tidak terpetakan")}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-muted-foreground">
              Kelas Rawan Gempa
            </span>
            <span className="font-bold text-foreground">
              {risk.geohazard.earthquake_class ?? "Tidak terpetakan"}
            </span>
          </div>
        </div>

        <p className="text-[11px] text-muted-foreground">
          Sumber: {OFFICIAL_ATTRIBUTION.provider}
          {risk.recommendation?.published_at
            ? ` · Diperbarui ${formatDateId(risk.recommendation.published_at)}`
            : ""}{" "}
          · {OFFICIAL_ATTRIBUTION.disclaimer}
        </p>
      </CardContent>
    </Card>
  );
}

// ============================================================================
// S-12: Daftar Tempat Penting Keluarga (Titik Tetap, Maksimal 10)
// ============================================================================

export function CircleFixedPinsScreen({
  fixedPins,
  onBack,
  onAddPin,
  onEditPin,
}: {
  fixedPins: CircleFixedPinItem[];
  onBack: () => void;
  onAddPin: () => void;
  onEditPin: (pin: CircleFixedPinItem) => void;
}) {
  const limitReached = fixedPins.length >= MAX_CIRCLE_FIXED_PINS;

  return (
    <div data-screen="S-12" className="mx-auto max-w-xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="text-white hover:bg-white/15 hover:text-white"
            aria-label="Kembali ke peta lingkar"
            onClick={onBack}
          >
            <ArrowLeft className="size-5" />
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-extrabold tracking-tight text-white">
                Tempat Penting Keluarga
              </h2>
              <Badge variant="accent">
                {fixedPins.length}/{MAX_CIRCLE_FIXED_PINS}
              </Badge>
            </div>
            <p className="text-xs text-white/85">
              Tandai Rumah, Ladang, Sekolah, atau Kebun agar mudah dipantau dan
              dipakai untuk check-in satu ketukan.
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant="accent"
          size="sm"
          disabled={limitReached}
          onClick={onAddPin}
        >
          <Plus className="size-4" aria-hidden="true" />
          <span>Tambah Tempat</span>
        </Button>
      </div>

      {limitReached && (
        <div
          role="status"
          className="rounded-2xl bg-accent px-4 py-3 text-xs font-bold text-accent-foreground"
        >
          Batas maksimal {MAX_CIRCLE_FIXED_PINS} tempat penting per lingkar
          sudah tercapai. Ubah atau hapus tempat yang ada untuk menambah titik
          baru.
        </div>
      )}

      {fixedPins.length === 0 ? (
        <Card className="border-dashed">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">
              Belum ada tempat penting tersimpan
            </CardTitle>
            <CardDescription>
              Tambahkan lokasi seperti Rumah, Ladang, atau Sekolah agar anggota
              keluarga (termasuk tanpa GPS) dapat langsung check-in.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button type="button" onClick={onAddPin}>
              <Plus className="size-4" aria-hidden="true" />
              <span>Tambah Tempat Pertama</span>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {fixedPins.map((pin) => (
            <button
              key={pin.id}
              type="button"
              onClick={() => onEditPin(pin)}
              className="w-full cursor-pointer rounded-[24px] border border-border bg-card p-4 text-left shadow-sm transition-colors hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Home
                      className="size-4 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <span className="text-base font-extrabold text-foreground">
                      {pin.label}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {pin.risk_profile?.status_line ??
                      "Profil risiko titik sedang diperbarui."}
                  </p>
                  {pin.risk_profile?.status_warnings.map((w) => (
                    <p
                      key={w}
                      className="rounded-xl bg-warning/15 px-2.5 py-1 text-[11px] font-bold text-foreground"
                    >
                      {w}
                    </p>
                  ))}
                </div>
                <ChevronRight
                  className="mt-1 size-5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// S-13: Tambah / Ubah Tempat Penting dengan Pratinjau Profil Risiko Langsung
// ============================================================================

export function CircleFixedPinFormScreen({
  pin,
  contextVolcanoCode,
  onBack,
  onSaved,
  onDeleted,
}: {
  pin?: CircleFixedPinItem | null;
  contextVolcanoCode?: string | null;
  onBack: () => void;
  onSaved: (notice: string) => void;
  onDeleted?: (notice: string) => void;
}) {
  const isEdit = Boolean(pin);
  const initialLabel = parseInitialLabelPreset(pin?.label);

  const [preset, setPreset] = useState<FixedPinLabelPreset>(
    initialLabel.preset,
  );
  const [customLabel, setCustomLabel] = useState<string>(initialLabel.custom);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    pin ? { lat: pin.lat, lng: pin.lng } : null,
  );
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewRisk, setPreviewRisk] = useState<CircleRiskProfileDto | null>(
    pin?.risk_profile ?? null,
  );
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const finalLabel = composeFixedPinLabel(preset, customLabel);

  const previewRequest = useRef(0);
  const loadPointRiskPreview = useCallback(async (lat: number, lng: number) => {
    const request = ++previewRequest.current;
    setCoords({ lat, lng });
    setPreviewLoading(true);
    setPreviewError(null);
    setErrorMsg(null);
    try {
      const res = await fetchPublicRisk(lat, lng);
      if (request !== previewRequest.current) return;
      if (!res.ok) {
        setPreviewRisk(null);
        setPreviewError(res.message);
        return;
      }
      setPreviewRisk(res.data.risk_profile);
    } finally {
      if (request === previewRequest.current) setPreviewLoading(false);
    }
  }, []);

  async function handleUseCurrentGps() {
    if (gpsBusy) return;
    setGpsBusy(true);
    setErrorMsg(null);
    try {
      const gps = await readBrowserGpsForPin();
      if (!gps.ok) {
        setErrorMsg(gps.message);
        return;
      }
      await loadPointRiskPreview(gps.lat, gps.lng);
    } finally {
      setGpsBusy(false);
    }
  }

  async function handleSave() {
    if (!finalLabel) {
      setErrorMsg("Isi nama tempat terlebih dahulu.");
      return;
    }
    if (!coords) {
      setErrorMsg("Pilih titik lokasi di peta atau gunakan GPS terlebih dahulu.");
      return;
    }
    if (saving) return;

    setSaving(true);
    setErrorMsg(null);
    try {
      if (pin) {
        const res = await updateCircleFixedPin(pin.id, {
          label: finalLabel,
          lat: coords.lat,
          lng: coords.lng,
        });
        if (!res.ok) {
          setErrorMsg(res.message);
          return;
        }
        onSaved(`Tempat "${finalLabel}" berhasil diperbarui.`);
      } else {
        const res = await createCircleFixedPin({
          label: finalLabel,
          lat: coords.lat,
          lng: coords.lng,
        });
        if (!res.ok) {
          setErrorMsg(res.message);
          return;
        }
        onSaved(`Tempat "${finalLabel}" berhasil disimpan.`);
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!pin || deleting) return;
    setDeleting(true);
    setErrorMsg(null);
    try {
      const res = await deleteCircleFixedPin(pin.id);
      if (!res.ok) {
        setConfirmDeleteOpen(false);
        setErrorMsg(res.message);
        return;
      }
      setConfirmDeleteOpen(false);
      onDeleted?.(`Tempat "${pin.label}" telah dihapus.`);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div data-screen="S-13" className="mx-auto max-w-xl space-y-4">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-white hover:bg-white/15 hover:text-white"
          aria-label="Kembali ke daftar tempat"
          onClick={onBack}
        >
          <ArrowLeft className="size-5" />
        </Button>
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-white">
            {isEdit ? `Ubah Tempat: ${pin?.label}` : "Tambah Tempat Penting"}
          </h2>
          <p className="text-xs text-white/85">
            Pilih label, ketuk lokasi di peta (atau pakai GPS), lalu lihat
            pratinjau profil risikonya sebelum menyimpan.
          </p>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-destructive/30 bg-card px-4 py-3 text-sm font-semibold text-destructive shadow-sm"
        >
          {errorMsg}
        </div>
      )}

      {/* Langkah 1: Label Tempat (Chip Siap Pakai) */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">1. Nama Tempat</CardTitle>
          <CardDescription>
            Pilih chip siap pakai atau ketik nama khusus.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {FIXED_PIN_LABEL_PRESETS.map((item) => {
              const selected = preset === item;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => setPreset(item)}
                  className={cn(
                    "cursor-pointer rounded-full border px-4 py-2 text-sm font-bold transition-colors",
                    selected
                      ? "border-ink bg-ink text-white"
                      : "border-border bg-background text-foreground hover:bg-muted",
                  )}
                >
                  {item}
                </button>
              );
            })}
          </div>

          <Input
            type="text"
            maxLength={
              preset === "Lainnya"
                ? MAX_FIXED_PIN_LABEL_LENGTH
                : Math.max(1, MAX_FIXED_PIN_LABEL_LENGTH - (preset.length + 3))
            }
            value={customLabel}
            onChange={(e) => setCustomLabel(e.target.value)}
            placeholder={
              preset === "Lainnya"
                ? "Contoh: Posko Desa, Rumah Kakek, Puskesmas"
                : `Keterangan tambahan opsional (mis. ${preset} Barat)`
            }
            aria-label="Keterangan nama tempat"
          />
        </CardContent>
      </Card>

      {/* Langkah 2: Pilih Lokasi (GPS atau Ketuk Peta) */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <MapPin className="size-4 text-primary" aria-hidden="true" />
            <span>2. Lokasi Titik di Peta</span>
          </CardTitle>
          <CardDescription>
            Ketuk langsung di peta untuk memilih posisi, atau gunakan GPS
            perangkat Anda saat ini.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full"
            disabled={gpsBusy}
            onClick={handleUseCurrentGps}
          >
            {gpsBusy ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Compass className="size-4" aria-hidden="true" />
            )}
            <span>Pakai lokasi saya sekarang (GPS)</span>
          </Button>

          <CirclePointPickerMap
            contextVolcanoCode={pin?.risk_profile?.volcano?.code ?? contextVolcanoCode}
            pointVolcanoCode={previewRisk?.volcano?.code}
            pickedPoint={coords}
            onMapClick={loadPointRiskPreview}
            heightClass="h-[290px]"
          />
        </CardContent>
      </Card>

      {/* Langkah 3: Kartu Pratinjau Profil Risiko Sebelum Simpan (AC Wajib) */}
      {previewLoading && (
        <Card>
          <CardContent className="flex items-center gap-2 p-4 text-sm font-semibold text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            <span>Menghitung pratinjau jarak, radius larangan, dan KRB titik…</span>
          </CardContent>
        </Card>
      )}

      {previewError && !previewLoading && (
        <div
          role="status"
          className="rounded-2xl border border-warning/50 bg-card px-4 py-3 text-xs font-semibold text-foreground shadow-sm"
        >
          {previewError}
        </div>
      )}

      {previewRisk && !previewLoading && (
        <PinRiskPreviewCard risk={previewRisk} />
      )}

      {/* Aksi Simpan & Hapus */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        {isEdit ? (
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={saving || deleting}
            onClick={() => setConfirmDeleteOpen(true)}
          >
            <Trash2 className="size-4" aria-hidden="true" />
            <span>Hapus Tempat</span>
          </Button>
        ) : (
          <span />
        )}

        <Button
          type="button"
          disabled={!finalLabel || !coords || saving}
          onClick={handleSave}
        >
          {saving && (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          )}
          <span>{isEdit ? "Simpan Perubahan" : "Simpan Tempat"}</span>
        </Button>
      </div>

      {/* Dialog Konfirmasi Hapus Tempat */}
      <Dialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Hapus tempat &ldquo;{pin?.label}&rdquo;?</DialogTitle>
            <DialogDescription>
              Tempat ini akan dihapus dari peta dan daftar check-in keluarga.
              Anggota lain tidak lagi bisa memilih tempat ini saat check-in.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={deleting}
              onClick={() => setConfirmDeleteOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleting}
              onClick={handleConfirmDelete}
            >
              {deleting && (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              )}
              <span>Ya, Hapus Tempat</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ============================================================================
// S-16: Bagikan Ringkasan Kondisi Keluarga ke WhatsApp (Tanpa Koordinat)
// ============================================================================

export function CircleShareSummaryScreen({ onBack }: { onBack: () => void }) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<CircleShareTextResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadShareText = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchCircleShareText();
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setData(res.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadShareText();
  }, [loadShareText]);

  async function handleCopy() {
    if (!data?.text) return;
    try {
      await navigator.clipboard.writeText(data.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setErrorMsg(
        "Browser membatasi salin otomatis. Silakan pilih dan salin teks secara manual.",
      );
    }
  }

  return (
    <div data-screen="S-16" className="mx-auto max-w-xl space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="text-white hover:bg-white/15 hover:text-white"
            aria-label="Kembali ke peta lingkar"
            onClick={onBack}
          >
            <ArrowLeft className="size-5" />
          </Button>
          <div>
            <h2 className="text-xl font-extrabold tracking-tight text-white">
              Bagikan Ringkasan Keluarga
            </h2>
            <p className="text-xs text-white/85">
              Ringkasan kondisi keluarga siap kirim ke grup WhatsApp atau posko,
              tanpa menyertakan koordinat GPS mentah.
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-white hover:bg-white/15 hover:text-white"
          aria-label="Muat ulang ringkasan"
          disabled={loading}
          onClick={() => void loadShareText()}
        >
          <RefreshCw
            className={cn("size-4", loading && "animate-spin")}
            aria-hidden="true"
          />
        </Button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-destructive/30 bg-card px-4 py-3 text-sm font-semibold text-destructive shadow-sm"
        >
          {errorMsg}
        </div>
      )}

      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">Pratinjau Pesan</CardTitle>
            <Badge variant="secondary" className="gap-1">
              <ShieldAlert className="size-3" aria-hidden="true" />
              <span>Bebas koordinat GPS</span>
            </Badge>
          </div>
          <CardDescription>
            Hanya memuat nama panggilan, jarak &amp; status KRB, laporan
            keselamatan terbaru, serta atribusi resmi PVMBG.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? (
            <div className="flex items-center gap-2 rounded-2xl bg-background p-4 text-sm font-semibold text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              <span>Menyiapkan ringkasan keluarga…</span>
            </div>
          ) : data ? (
            <>
              <pre className="overflow-x-auto whitespace-pre-wrap rounded-2xl border border-border bg-background p-4 font-sans text-sm leading-relaxed text-foreground">
                {data.text}
              </pre>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Button type="button" asChild>
                  <a
                    href={data.wa_url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <MessageCircle className="size-4" aria-hidden="true" />
                    <span>Kirim ke WhatsApp</span>
                  </a>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCopy}
                >
                  {copied ? (
                    <Check className="size-4 text-safe" aria-hidden="true" />
                  ) : (
                    <Copy className="size-4" aria-hidden="true" />
                  )}
                  <span>{copied ? "Teks Tersalin" : "Salin Teks"}</span>
                </Button>
              </div>
            </>
          ) : null}

          <p className="text-[11px] text-muted-foreground">
            Sumber: {OFFICIAL_ATTRIBUTION.provider} · Diperbarui{" "}
            {formatWibClock(new Date().toISOString())} WIB ·{" "}
            {OFFICIAL_ATTRIBUTION.disclaimer}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
