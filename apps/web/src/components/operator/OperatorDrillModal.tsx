import {
  AlertTriangle,
  ChevronDown,
  Mountain,
  Search,
  Loader2,
  Radio,
  Smartphone,
  Sparkles,
  Square,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { VolcanoLevelBadge } from "@/components/shared";
import {
  Badge,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
} from "@/components/ui";
import {
  type DrillParticipantMode,
  startOperatorDrill,
  stopOperatorDrill,
  type VolcanoSelectorOption,
} from "@/lib/operator-radar";
import { cn } from "@/lib/utils";

export interface OperatorDrillModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  volcanoes: readonly VolcanoSelectorOption[];
  defaultVolcanoCode: string;
  onDrillStarted: (volcanoCode: string) => void;
  onDrillStopped: (volcanoCode: string) => void;
}

type DrillModalMode = DrillParticipantMode | "all_devices";

const DURATION_OPTIONS: readonly (5 | 10 | 15)[] = [5, 10, 15];

/**
 * Modal R-03: Kontrol Simulasi Latihan (Drill Level IV) Khusus Admin Pusdalops.
 * Tidak pernah mengubah status resmi gunung api dari MAGMA Indonesia.
 */
export function OperatorDrillModal({
  open,
  onOpenChange,
  volcanoes,
  defaultVolcanoCode,
  onDrillStarted,
  onDrillStopped,
}: OperatorDrillModalProps) {
  const [selectedCode, setSelectedCode] = useState(defaultVolcanoCode);
  const [volcanoPickerOpen, setVolcanoPickerOpen] = useState(false);
  const [volcanoSearch, setVolcanoSearch] = useState("");
  const [durationMinutes, setDurationMinutes] = useState<5 | 10 | 15>(10);
  const [drillMode, setDrillMode] = useState<DrillModalMode>("real");
  const [consentChecked, setConsentChecked] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setSelectedCode(defaultVolcanoCode);
      setVolcanoSearch("");
      setVolcanoPickerOpen(false);
      setErrorMessage(null);
      setConsentChecked(true);
    }
  }, [open, defaultVolcanoCode]);

  const targetVolcano =
    volcanoes.find((v) => v.code === selectedCode) ?? volcanoes[0] ?? null;
  const search = volcanoSearch.trim().toLowerCase();
  const matchingVolcanoes = volcanoes
    .filter((volcano) =>
      [volcano.name, volcano.code, volcano.regency, volcano.province]
        .join(" ").toLowerCase().includes(search),
    )
    .sort((a, b) =>
      b.official_status_level - a.official_status_level ||
      a.name.localeCompare(b.name, "id"),
    );
  const activeDrill = targetVolcano?.active_drill ?? null;

  async function handleStart() {
    if (!targetVolcano || submitting) return;
    if (!consentChecked) {
      setErrorMessage(
        "Centang persetujuan simulasi latihan terlebih dahulu sebelum memulai.",
      );
      return;
    }

    setErrorMessage(null);
    setSubmitting(true);
    try {
      const res = await startOperatorDrill({
        volcano_code: targetVolcano.code,
        duration_minutes: durationMinutes,
        mode: drillMode === "simulated" ? "simulated" : "real",
        ...(drillMode === "simulated" ? { simulated_count: 16 } : {}),
        broadcast_all: drillMode === "all_devices",
      });
      if (!res.ok) {
        setErrorMessage(res.message);
        return;
      }
      onOpenChange(false);
      onDrillStarted(targetVolcano.code);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStopActive() {
    if (!targetVolcano || !activeDrill || submitting) return;
    setErrorMessage(null);
    setSubmitting(true);
    try {
      const res = await stopOperatorDrill(activeDrill.id);
      if (!res.ok) {
        setErrorMessage(res.message);
        return;
      }
      onOpenChange(false);
      onDrillStopped(targetVolcano.code);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-screen="R-03"
        className="flex max-h-[calc(100dvh_-_1.5rem)] w-[calc(100%_-_1.5rem)] max-w-2xl flex-col gap-0 overflow-hidden p-0 sm:max-h-[90dvh]"
      >
        <DialogHeader className="shrink-0 border-b border-primary/20 bg-primary py-4 pl-4 pr-16 text-primary-foreground sm:pl-6">
          <DialogTitle>
            Simulasi Gunung Meletus
          </DialogTitle>
          <DialogDescription className="text-white/80">
            Atur peserta dan durasi latihan alarm evakuasi.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
          {/* 1. Mode Peserta Latihan (3 opsi) */}
          <div className="space-y-1.5">
            <span className="block text-xs font-bold text-foreground">
              Mode Peserta Latihan
            </span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                disabled={submitting}
                aria-pressed={drillMode === "real"}
                onClick={() => setDrillMode("real")}
                className={cn(
                  "flex cursor-pointer flex-col items-start gap-1 rounded-[24px] border-[1.5px] p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  drillMode === "real"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:bg-muted",
                )}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold">
                  <Smartphone className="size-3.5 shrink-0" aria-hidden="true" />
                  Perangkat Sekitar
                </span>
                <span
                  className={cn(
                    "text-[11px] leading-snug",
                    drillMode === "real"
                      ? "text-white/75"
                      : "text-muted-foreground",
                  )}
                >
                  HP nyata yang masuk radius larangan atau sektor bahaya (lava/awan panas) gunung terpilih.
                </span>
              </button>

              <button
                type="button"
                disabled={submitting}
                aria-pressed={drillMode === "simulated"}
                onClick={() => setDrillMode("simulated")}
                className={cn(
                  "flex cursor-pointer flex-col items-start gap-1 rounded-[24px] border-[1.5px] p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  drillMode === "simulated"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:bg-muted",
                )}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold">
                  <Users className="size-3.5 shrink-0" aria-hidden="true" />
                  Simulasi Acak
                </span>
                <span
                  className={cn(
                    "text-[11px] leading-snug",
                    drillMode === "simulated"
                      ? "text-white/80"
                      : "text-muted-foreground",
                  )}
                >
                  Tebar 16 titik acak (SIM-01..16) di sekitar gunung; hapus otomatis saat stop.
                </span>
              </button>

              <button
                type="button"
                disabled={submitting}
                aria-pressed={drillMode === "all_devices"}
                onClick={() => setDrillMode("all_devices")}
                className={cn(
                  "flex cursor-pointer flex-col items-start gap-1 rounded-[24px] border-[1.5px] p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  drillMode === "all_devices"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:bg-muted",
                )}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold">
                  <Radio className="size-3.5 shrink-0" aria-hidden="true" />
                  Semua Perangkat
                </span>
                <span
                  className={cn(
                    "text-[11px] leading-snug",
                    drillMode === "all_devices"
                      ? "text-white/80"
                      : "text-muted-foreground",
                  )}
                >
                  Semua HP nyata terdaftar tanpa filter zona (khusus demo/juri).
                </span>
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {/* 2. Durasi latihan */}
            <div className="space-y-1.5">
              <span className="block text-xs font-bold text-foreground">
                Durasi latihan
              </span>
              <div className="grid grid-cols-3 gap-2">
                {DURATION_OPTIONS.map((minutes) => {
                  const selected = durationMinutes === minutes;
                  return (
                    <button
                      key={minutes}
                      type="button"
                      disabled={submitting}
                      aria-pressed={selected}
                      onClick={() => setDurationMinutes(minutes)}
                      className={cn(
                        "min-h-12 cursor-pointer rounded-full border-[1.5px] px-1.5 py-2.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        selected
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-foreground hover:bg-muted",
                      )}
                    >
                      {minutes} Menit
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2b. Pilih Gunung Api Sasaran Latihan (di bawah durasi latihan; sembunyi saat mode Semua Perangkat) */}
            {drillMode !== "all_devices" && (
              <fieldset className="min-w-0 space-y-2">
                <legend className="text-xs font-bold">Gunung Api Sasaran Latihan</legend>
                <Button
                  type="button"
                  variant="outline"
                  aria-expanded={volcanoPickerOpen}
                  aria-controls={volcanoPickerOpen ? "drill-volcano-options" : undefined}
                  disabled={submitting}
                  className="min-h-12 w-full justify-start px-3 text-xs"
                  onClick={() => setVolcanoPickerOpen((expanded) => !expanded)}
                >
                  <Mountain className="text-primary" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-left">
                    {targetVolcano ? `G. ${targetVolcano.name} (${targetVolcano.code})` : "Pilih gunung api"}
                  </span>
                  <ChevronDown className={cn("text-muted-foreground", volcanoPickerOpen && "rotate-180")} aria-hidden="true" />
                </Button>
                {targetVolcano && (
                  <p className="text-xs text-muted-foreground">{targetVolcano.official_status_label}</p>
                )}
                {volcanoPickerOpen && (
                  <div id="drill-volcano-options" className="space-y-2 rounded-[24px] border border-border bg-card p-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                      <Input
                        type="search"
                        aria-label="Cari nama, kode, atau provinsi gunung"
                        placeholder="Cari gunung, kode, provinsi..."
                        className="pl-9"
                        autoFocus
                        value={volcanoSearch}
                        onChange={(event) => setVolcanoSearch(event.target.value)}
                      />
                    </div>
                    <div className="max-h-48 divide-y divide-border overflow-y-auto rounded-[24px] border border-border bg-card">
                      {matchingVolcanoes.map((volcano) => {
                        const level = volcano.official_status_level;
                        return (
                          <label key={volcano.code} className="flex min-h-12 cursor-pointer items-center gap-2 px-3 py-2 hover:bg-muted">
                            <input
                              type="radio"
                              name="drill-volcano"
                              value={volcano.code}
                              checked={targetVolcano?.code === volcano.code}
                              disabled={submitting}
                              onChange={() => {
                                setSelectedCode(volcano.code);
                                setVolcanoPickerOpen(false);
                                setVolcanoSearch("");
                              }}
                              className="size-4 shrink-0 accent-primary"
                            />
                            <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs font-bold">
                              <span>G. {volcano.name} ({volcano.code})</span>
                              {level === 1 || level === 2 || level === 3 || level === 4 ? (
                                <VolcanoLevelBadge level={level} label={volcano.official_status_label} compact />
                              ) : (
                                <Badge variant="outline">{volcano.official_status_label}</Badge>
                              )}
                              {volcano.active_drill && <Badge variant="warning">Latihan aktif</Badge>}
                              <span className="basis-full font-medium text-muted-foreground">
                                {volcano.total_devices_24h.toLocaleString("id-ID")} perangkat aktif (24 jam)
                              </span>
                            </span>
                          </label>
                        );
                      })}
                      {matchingVolcanoes.length === 0 && (
                        <p role="status" className="px-3 py-4 text-xs text-muted-foreground">
                          Gunung api tidak ditemukan.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </fieldset>
            )}
          </div>

          {/* 3. Kotak Pemberitahuan Kepatuhan */}
          <div className="space-y-1.5 rounded-[24px] border border-accent bg-warning-soft p-3.5 text-xs leading-relaxed text-foreground">
            <p className="flex items-center gap-1.5 font-extrabold text-foreground">
              <AlertTriangle
                className="size-4 shrink-0 text-ink"
                aria-hidden="true"
              />
              <span>Dampak Simulasi Latihan</span>
            </p>
            <ul className="list-disc space-y-1 pl-4 text-ink">
              <li>
                {drillMode === "all_devices" ? (
                  <>
                    Mengirim alarm layar penuh &amp; sirene berlabel{" "}
                    <strong className="text-foreground">SIMULASI LATIHAN</strong>{" "}
                    ke <strong className="text-foreground">seluruh perangkat nyata terdaftar</strong>{" "}
                    di mana pun lokasinya (tanpa titik simulasi acak).
                  </>
                ) : (
                  <>
                    Mengirim alarm layar penuh &amp; sirene berlabel{" "}
                    <strong className="text-foreground">SIMULASI LATIHAN</strong>{" "}
                    ke perangkat warga yang masuk radius larangan atau sektor
                    bahaya dari G. {targetVolcano?.name ?? selectedCode}.
                  </>
                )}
              </li>
              <li>
                Membuka tampilan titik respons warga secara real-time di peta
                Radar Evakuasi.
              </li>
              <li>
                <strong className="text-foreground">TIDAK mengubah</strong>{" "}
                status resmi gunung api dari MAGMA Indonesia.
              </li>
            </ul>
          </div>

          {/* 4. Kotak Centang Persetujuan */}
          <label
            htmlFor="drill-consent-checkbox"
            className="flex cursor-pointer items-start gap-2.5 rounded-[24px] border border-border bg-card p-3 text-xs leading-relaxed text-foreground"
          >
            <Checkbox
              id="drill-consent-checkbox"
              checked={consentChecked}
              onCheckedChange={(checked) => {
                setConsentChecked(checked === true);
                if (checked === true) setErrorMessage(null);
              }}
              disabled={submitting}
              className="mt-0.5"
            />
            <span>
              Saya memahami ini adalah simulasi latihan dan seluruh tampilan
              akan memuat penanda latihan.
            </span>
          </label>

          {errorMessage && (
            <p
              role="alert"
              className="rounded-[24px] border border-destructive/30 bg-destructive-soft px-3.5 py-2.5 text-xs font-bold text-ink"
            >
              {errorMessage}
            </p>
          )}
        </div>

        <DialogFooter className="grid shrink-0 grid-cols-2 gap-2 border-t border-border bg-card px-4 py-3 sm:flex sm:px-6">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-12"
            disabled={submitting}
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>

          {activeDrill && (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="order-first col-span-2 min-h-12 sm:order-none"
              disabled={submitting}
              onClick={() => void handleStopActive()}
            >
              {submitting ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Square className="size-3.5" aria-hidden="true" />
              )}
              <span>Hentikan Simulasi Sekarang</span>
            </Button>
          )}

          <Button
            type="button"
            variant="accent"
            size="sm"
            className="min-h-12"
            disabled={submitting || !targetVolcano}
            onClick={() => void handleStart()}
          >
            {submitting ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="size-4" aria-hidden="true" />
            )}
            <span>Mulai Simulasi</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
