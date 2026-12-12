import { OFFICIAL_ATTRIBUTION } from "@vulkas/shared";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pause,
  Play,
  X,
} from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button } from "@/components/ui";
import {
  fetchVolcano3dHistory,
  type AshPlumeData,
  type Volcano3dDetail,
  type Volcano3dHistoryData,
  type Volcano3dHistoryEvent,
} from "@/lib/volcano3d-api";
import { cn } from "@/lib/utils";

const PLAY_INTERVAL_MS = 2500;
const LIVE_ASH_MAX_AGE_DAYS = 7;

export type TimelineMode = "live" | "replay";

export interface AshChipInfo {
  ash: AshPlumeData;
  contextLabel: string;
}

export interface Volcano3dTimelineProps {
  volcanoCode: string;
  detail: Volcano3dDetail | null;
  initialMode?: TimelineMode;
  onAshChange: (ash: AshPlumeData | null, chip: AshChipInfo | null) => void;
}

function vonaColorClass(color: string | null): string {
  switch ((color ?? "").toUpperCase()) {
    case "RED":
      return "bg-[#f65a4b] text-white";
    case "ORANGE":
      return "bg-[#f2994a] text-[#0f0b2c]";
    case "YELLOW":
      return "bg-[#fed41e] text-[#0f0b2c]";
    case "GREEN":
      return "bg-[#3c8558] text-white";
    default:
      return "bg-[#2a2456] text-white";
  }
}

function typeBadgeClass(type: Volcano3dHistoryEvent["type"]): string {
  if (type === "VEN") return "bg-[#f65a4b] text-white";
  if (type === "VONA") return "bg-[#fed41e] text-[#0f0b2c]";
  return "bg-[#303cec] text-white";
}

function isWithinDays(isoUtc: string, maxDays: number): boolean {
  const ts = Date.parse(isoUtc);
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts <= maxDays * 24 * 60 * 60 * 1000;
}

export const Volcano3dTimeline = memo(function Volcano3dTimeline({
  volcanoCode,
  detail,
  initialMode = "live",
  onAshChange,
}: Volcano3dTimelineProps) {
  const todayUtc = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const [mode, setMode] = useState<TimelineMode>(initialMode);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [dateError, setDateError] = useState<string | null>(null);

  const [loadingReplay, setLoadingReplay] = useState(false);
  const [replayError, setReplayError] = useState<string | null>(null);
  const [history, setHistory] = useState<Volcano3dHistoryData | null>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);

  const [photoModal, setPhotoModal] = useState<{
    url: string;
    title: string;
    caption: string;
  } | null>(null);

  const seqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const events = history?.events ?? [];
  const currentEvent: Volcano3dHistoryEvent | null =
    events.length > 0 ? (events[Math.min(index, events.length - 1)] ?? null) : null;

  // Mode Terkini (Live): tampilkan abu hanya jika VONA ada, umur <= 7 hari, dan vona.ash ada
  useEffect(() => {
    if (mode !== "live") return;
    setPlaying(false);

    const vona = detail?.vona_latest ?? null;
    if (
      vona &&
      vona.ash &&
      vona.ash.above_summit_m > 0 &&
      isWithinDays(vona.time_utc, LIVE_ASH_MAX_AGE_DAYS)
    ) {
      onAshChange(vona.ash, {
        ash: vona.ash,
        contextLabel: `Terkini · VONA ${vona.time_label}`,
      });
    } else {
      onAshChange(null, null);
    }
  }, [mode, detail, onAshChange]);

  const loadReplay = useCallback(
    async (code: string, sDate: string, eDate: string) => {
      if (sDate && eDate && eDate < sDate) {
        setDateError("Tanggal akhir tidak boleh sebelum tanggal mulai.");
        return;
      }
      setDateError(null);
      setReplayError(null);
      setPlaying(false);

      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      const mySeq = ++seqRef.current;

      setLoadingReplay(true);
      try {
        const res = await fetchVolcano3dHistory(
          code,
          { startDate: sDate || undefined, endDate: eDate || undefined },
          ac.signal,
        );
        if (seqRef.current !== mySeq) return;
        setHistory(res.data);
        setIndex(0);
        if (res.data.events.length === 0) {
          onAshChange(null, null);
        }
      } catch (err) {
        if (ac.signal.aborted || seqRef.current !== mySeq) return;
        setHistory(null);
        setIndex(0);
        onAshChange(null, null);
        setReplayError(
          err instanceof Error ? err.message : "Gagal memuat riwayat kejadian",
        );
      } finally {
        if (seqRef.current === mySeq) {
          setLoadingReplay(false);
        }
      }
    },
    [onAshChange],
  );

  // Reset saat gunung berganti
  useEffect(() => {
    setPlaying(false);
    setHistory(null);
    setIndex(0);
    setReplayError(null);
    setDateError(null);
    if (mode === "replay") {
      void loadReplay(volcanoCode, startDate, endDate);
    }
  }, [volcanoCode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sinkronkan abu 3D setiap kali indeks event Replay berubah
  useEffect(() => {
    if (mode !== "replay") return;
    if (!currentEvent || !currentEvent.ash || currentEvent.ash.above_summit_m <= 0) {
      onAshChange(null, null);
      return;
    }
    onAshChange(currentEvent.ash, {
      ash: currentEvent.ash,
      contextLabel: `Replay · ${currentEvent.type} ${currentEvent.time_label}`,
    });
  }, [mode, currentEvent, onAshChange]);

  // Timer auto-play Replay
  useEffect(() => {
    if (!playing || mode !== "replay" || events.length <= 1) return;
    const id = window.setInterval(() => {
      setIndex((prev) => {
        if (prev >= events.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, PLAY_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [playing, mode, events.length]);

  const handleModeSwitch = (nextMode: TimelineMode) => {
    if (nextMode === mode) return;
    setPlaying(false);
    setMode(nextMode);
    if (nextMode === "replay") {
      void loadReplay(volcanoCode, startDate, endDate);
    }
  };

  const handleStep = (delta: number) => {
    setPlaying(false);
    setIndex((prev) => Math.max(0, Math.min(events.length - 1, prev + delta)));
  };

  const handleTogglePlay = () => {
    if (events.length === 0) return;
    if (playing) {
      setPlaying(false);
      return;
    }
    if (index >= events.length - 1) {
      setIndex(0);
    }
    setPlaying(true);
  };

  const hasTruncatedCounts =
    history?.counts.some((c) => c.total > c.shown) ?? false;

  const liveVona = detail?.vona_latest ?? null;
  const liveHasRecentAsh =
    Boolean(liveVona?.ash && liveVona.ash.above_summit_m > 0) &&
    Boolean(liveVona && isWithinDays(liveVona.time_utc, LIVE_ASH_MAX_AGE_DAYS));

  return (
    <>
      <section
        id="timeline"
        aria-label="Timeline kejadian"
        className="pointer-events-auto absolute inset-x-3 bottom-3 z-10 mx-auto max-h-[46%] max-w-[860px] overflow-y-auto rounded-[20px] border border-[#2a2456] bg-[#0f0b2c]/95 p-3 text-xs text-white shadow-[0_8px_24px_rgba(15,11,44,0.45)]"
      >
        {/* Baris atas: Segmented Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Mode timeline"
            className="inline-flex rounded-full border border-[#2a2456] bg-[#18133d] p-0.5"
          >
            <button
              type="button"
              data-mode="live"
              aria-pressed={mode === "live"}
              onClick={() => handleModeSwitch("live")}
              className={cn(
                "cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold transition-colors",
                mode === "live"
                  ? "bg-[#fed41e] text-[#0f0b2c]"
                  : "text-[#b6b3cc] hover:text-white",
              )}
            >
              Terkini (Live)
            </button>
            <button
              type="button"
              data-mode="replay"
              aria-pressed={mode === "replay"}
              onClick={() => handleModeSwitch("replay")}
              className={cn(
                "cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold transition-colors",
                mode === "replay"
                  ? "bg-[#fed41e] text-[#0f0b2c]"
                  : "text-[#b6b3cc] hover:text-white",
              )}
            >
              Replay Riwayat Asli
            </button>
          </div>

          {mode === "replay" && history && (
            <div className="flex flex-wrap items-center gap-1.5">
              {history.counts.map((c) => (
                <span
                  key={c.type}
                  className="rounded-full bg-[#18133d] px-2 py-0.5 text-[10px] font-bold text-[#e7ecf2]"
                >
                  {c.type} {c.shown}
                  {c.total > c.shown ? `/${c.total}` : ""}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Body: Mode Live */}
        {mode === "live" && (
          <div id="tl-live" className="mt-2">
            <p id="tl-live-info" className="text-[11px] text-[#b6b3cc]">
              {!detail ? (
                "Memuat status VONA terkini…"
              ) : liveHasRecentAsh && liveVona ? (
                <>
                  <span
                    className={cn(
                      "mr-1.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-extrabold",
                      vonaColorClass(liveVona.aviation_color),
                    )}
                  >
                    VONA {liveVona.aviation_color ?? "—"}
                  </span>
                  Kolom abu aktif terdeteksi ({liveVona.time_label}) — ±{" "}
                  {liveVona.ash!.above_summit_m.toLocaleString("id-ID")} m di
                  atas puncak.
                </>
              ) : liveVona ? (
                <>
                  VONA terakhir tercatat {liveVona.time_label} (
                  {liveVona.aviation_color ?? "—"}), tanpa kolom abu aktif dalam{" "}
                  {LIVE_ASH_MAX_AGE_DAYS} hari terakhir. Pilih{" "}
                  <strong className="text-white">Replay Riwayat Asli</strong>{" "}
                  untuk memutar kronologi letusan sebelumnya.
                </>
              ) : (
                <>
                  Belum ada catatan VONA terkini untuk gunung ini. Pilih{" "}
                  <strong className="text-white">Replay Riwayat Asli</strong>{" "}
                  untuk melihat riwayat VAR/VEN/VONA.
                </>
              )}
            </p>
          </div>
        )}

        {/* Body: Mode Replay */}
        {mode === "replay" && (
          <div id="tl-replay" className="mt-2.5 space-y-2.5">
            {/* Filter Rentang Tanggal Opsional */}
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-[11px] text-[#b6b3cc]">
                <span>Dari</span>
                <input
                  id="tl-start"
                  type="date"
                  min="2015-05-01"
                  max={todayUtc}
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="h-7 rounded-full border border-[#2a2456] bg-[#18133d] px-2.5 text-[11px] text-white focus:border-[#303cec] focus:outline-none"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-[#b6b3cc]">
                <span>s/d</span>
                <input
                  id="tl-end"
                  type="date"
                  min="2015-05-01"
                  max={todayUtc}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="h-7 rounded-full border border-[#2a2456] bg-[#18133d] px-2.5 text-[11px] text-white focus:border-[#303cec] focus:outline-none"
                />
              </label>
              <Button
                id="tl-load"
                type="button"
                size="sm"
                variant="primary"
                disabled={loadingReplay}
                onClick={() => void loadReplay(volcanoCode, startDate, endDate)}
                className="h-7 px-3 text-[11px]"
              >
                {loadingReplay ? (
                  <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                ) : (
                  "Muat"
                )}
              </Button>
              <span className="text-[10px] text-[#b6b3cc]">
                Kosongkan tanggal untuk riwayat terbaru (UTC).
              </span>
            </div>

            {dateError && (
              <p className="text-[11px] font-semibold text-[#f65a4b]">
                {dateError}
              </p>
            )}
            {replayError && (
              <p className="text-[11px] font-semibold text-[#f65a4b]">
                {replayError}
              </p>
            )}

            {/* Kontrol Pemutar */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                id="tl-prev"
                type="button"
                aria-label="Kejadian sebelumnya"
                disabled={events.length === 0 || index <= 0}
                onClick={() => handleStep(-1)}
                className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full border border-[#2a2456] bg-[#18133d] text-white hover:bg-[#2a2456] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="size-3.5" aria-hidden="true" />
              </button>

              <button
                id="tl-play"
                type="button"
                aria-label={playing ? "Jeda" : "Putar"}
                disabled={events.length <= 1}
                onClick={handleTogglePlay}
                className={cn(
                  "inline-flex size-7 cursor-pointer items-center justify-center rounded-full font-bold disabled:cursor-not-allowed disabled:opacity-40",
                  playing
                    ? "bg-[#fed41e] text-[#0f0b2c]"
                    : "bg-[#303cec] text-white",
                )}
              >
                {playing ? (
                  <Pause className="size-3.5" aria-hidden="true" />
                ) : (
                  <Play className="size-3.5" aria-hidden="true" />
                )}
              </button>

              <button
                id="tl-next"
                type="button"
                aria-label="Kejadian berikutnya"
                disabled={events.length === 0 || index >= events.length - 1}
                onClick={() => handleStep(1)}
                className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full border border-[#2a2456] bg-[#18133d] text-white hover:bg-[#2a2456] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronRight className="size-3.5" aria-hidden="true" />
              </button>

              <label htmlFor="tl-slider" className="sr-only">
                Posisi timeline kejadian
              </label>
              <input
                id="tl-slider"
                type="range"
                min={0}
                max={Math.max(0, events.length - 1)}
                value={events.length > 0 ? index : 0}
                disabled={events.length <= 1}
                onChange={(e) => {
                  setPlaying(false);
                  setIndex(Number(e.target.value));
                }}
                className="min-w-[120px] flex-1 cursor-pointer accent-[#fed41e] disabled:cursor-not-allowed disabled:opacity-40"
              />

              <span
                id="tl-pos"
                className="min-w-[44px] text-right text-[11px] font-bold text-[#b6b3cc]"
              >
                {events.length > 0 ? `${index + 1} / ${events.length}` : "0 / 0"}
              </span>
            </div>

            {hasTruncatedCounts && (
              <p className="text-[10px] text-[#b6b3cc]">
                Menampilkan halaman pertama tiap jenis (terbaru).
              </p>
            )}

            {history?.warnings && history.warnings.length > 0 && (
              <p className="rounded-xl border border-[#f2994a]/40 bg-[#f2994a]/15 px-2.5 py-1 text-[10px] text-[#fed41e]">
                {history.warnings.join(" · ")}
              </p>
            )}

            {/* Banner Detail Kejadian */}
            <div
              id="tl-banner"
              aria-live="polite"
              className="rounded-2xl border border-[#2a2456] bg-[#18133d] p-2.5"
            >
              {loadingReplay ? (
                <p className="text-[11px] text-[#b6b3cc]">
                  Memuat riwayat VAR/VEN/VONA…
                </p>
              ) : !currentEvent ? (
                <p className="text-[11px] text-[#b6b3cc]">
                  Tidak ada kejadian VAR/VEN/VONA tercatat untuk {volcanoCode}{" "}
                  pada rentang tanggal tersebut. Kosongkan tanggal lalu klik{" "}
                  <strong className="text-white">Muat</strong> untuk menampilkan
                  riwayat terbaru.
                </p>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-extrabold",
                          typeBadgeClass(currentEvent.type),
                        )}
                      >
                        {currentEvent.type}
                      </span>
                      <strong className="text-[11px] text-white">
                        {currentEvent.time_label}
                      </strong>
                      {currentEvent.type === "VONA" &&
                        currentEvent.aviation_color && (
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[10px] font-extrabold",
                              vonaColorClass(currentEvent.aviation_color),
                            )}
                          >
                            {currentEvent.aviation_color}
                          </span>
                        )}
                      {currentEvent.type !== "VONA" &&
                        currentEvent.level_at_time && (
                          <Badge
                            variant="secondary"
                            className="bg-[#2a2456] px-2 py-0.5 text-[10px] text-white"
                          >
                            {currentEvent.level_at_time}
                          </Badge>
                        )}
                    </div>

                    {currentEvent.type !== "VONA" && currentEvent.photo && (
                      <button
                        type="button"
                        onClick={() =>
                          setPhotoModal({
                            url: currentEvent.photo!,
                            title: `${currentEvent.photo_kind ?? "Foto Letusan"} — ${currentEvent.type}`,
                            caption: currentEvent.time_label,
                          })
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#303cec] px-2.5 py-1 text-[10px] font-bold text-white hover:bg-[#2430d4]"
                      >
                        <Camera className="size-3" aria-hidden="true" />
                        <span>
                          Lihat {currentEvent.photo_kind ?? "Foto Letusan"}
                        </span>
                      </button>
                    )}
                  </div>

                  <p className="line-clamp-3 text-[11px] leading-relaxed text-[#e7ecf2]">
                    {currentEvent.type === "VONA"
                      ? currentEvent.description || currentEvent.summary
                      : currentEvent.visual ||
                        currentEvent.rekomendasi ||
                        "Tidak ada ringkasan visual pada laporan ini."}
                  </p>

                  {currentEvent.ash && (
                    <p className="text-[10px] font-semibold text-[#fed41e]">
                      Kolom abu: ±{" "}
                      {currentEvent.ash.above_summit_m.toLocaleString("id-ID")}{" "}
                      m di atas puncak
                      {currentEvent.ash.asl_m
                        ? ` (± ${currentEvent.ash.asl_m.toLocaleString("id-ID")} m dpl)`
                        : ""}
                      {currentEvent.ash.directions.length > 0
                        ? ` · arah ${currentEvent.ash.directions.join(", ")}`
                        : ""}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Modal Foto Letusan / Visual */}
      {photoModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="photo-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f0b2c]/90 p-4"
          onClick={() => setPhotoModal(null)}
        >
          <div
            className="w-full max-w-2xl overflow-hidden rounded-[24px] border border-[#2a2456] bg-[#18133d] text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#2a2456] px-4 py-3">
              <div>
                <h2 id="photo-modal-title" className="text-sm font-extrabold">
                  {photoModal.title}
                </h2>
                <p className="text-[11px] text-[#b6b3cc]">
                  {photoModal.caption}
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setPhotoModal(null)}
                className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full bg-[#0f0b2c] text-white hover:bg-[#2a2456]"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="bg-[#0f0b2c] p-3">
              <img
                src={photoModal.url}
                alt={photoModal.title}
                className="max-h-[65dvh] w-full rounded-2xl object-contain"
              />
            </div>
            <p className="border-t border-[#2a2456] px-4 py-2.5 text-[11px] text-[#b6b3cc]">
              Sumber: {OFFICIAL_ATTRIBUTION.provider} ·{" "}
              {OFFICIAL_ATTRIBUTION.disclaimer}
            </p>
          </div>
        </div>
      )}
    </>
  );
});
