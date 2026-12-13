import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Radio,
  RotateCcw,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Badge, Button } from "@/components/ui";
import type { Volcano3dItem } from "@/lib/volcano3d-api";
import { cn } from "@/lib/utils";
import {
  createEduMarkersController,
  EDU_STEPS,
  type EduMarkersController,
  type EduStepNumber,
} from "./edu3d-choreography";
import type { Map3dEngine } from "./map3d-engine";

export interface Volcano3dEducationPlayerProps {
  volcano: Volcano3dItem;
  engine: Map3dEngine | null;
  embed?: boolean;
  onClose: () => void;
}

/**
 * Player interaktif 7 babak Edukasi Evakuasi Gunung Api di sisi kiri kanvas 3D:
 * - Zero React re-render selama pemutaran (progress bar memakai GPU `scaleX` + `requestAnimationFrame` langsung ke DOM).
 * - Pita wajib `SIMULASI LATIHAN EVAKUASI — BUKAN KEJADIAN NYATA`.
 * - Bebas `backdrop-filter: blur` demi menjaga FPS WebGL.
 */
export function Volcano3dEducationPlayer({
  volcano,
  engine,
  embed = false,
  onClose,
}: Volcano3dEducationPlayerProps) {
  const [step, setStep] = useState<EduStepNumber>(1);
  const [playing, setPlaying] = useState(true);
  const [finished, setFinished] = useState(false);

  const controllerRef = useRef<EduMarkersController | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const elapsedBeforePauseRef = useRef<number>(0);

  const currentMeta = EDU_STEPS[step - 1]!;

  // Inisialisasi & bersihkan marker DOM tepat 1x per sesi gunung
  useEffect(() => {
    if (!engine) return;
    const ctrl = createEduMarkersController(engine.getMap(), volcano);
    controllerRef.current = ctrl;
    setStep(1);
    setPlaying(true);
    setFinished(false);
    elapsedBeforePauseRef.current = 0;

    return () => {
      ctrl.destroy();
      controllerRef.current = null;
    };
  }, [engine, volcano]);

  // Terapkan koreografi setiap kali `step` berubah (tanpa pemanggilan ganda saat mount)
  useEffect(() => {
    if (!engine || !controllerRef.current) return;
    controllerRef.current.applyStep(step, engine, volcano);
    elapsedBeforePauseRef.current = 0;
    setFinished(false);
    if (progressBarRef.current) {
      progressBarRef.current.style.transform = "scaleX(0)";
    }
  }, [step, engine, volcano]);

  // Progress bar GPU (tanpa React setState per frame!) + auto-advance ke babak berikutnya
  useEffect(() => {
    if (!playing) return;
    const duration = currentMeta.durationMs;
    const initialElapsed = elapsedBeforePauseRef.current;
    const startedAt = performance.now() - initialElapsed;
    let rafId: number | null = null;

    const tick = (now: number) => {
      const elapsed = Math.max(0, now - startedAt);
      elapsedBeforePauseRef.current = elapsed;
      const ratio = Math.min(1, elapsed / duration);

      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${ratio})`;
      }

      if (elapsed >= duration) {
        elapsedBeforePauseRef.current = 0;
        if (step < 7) {
          setStep((prev) => (prev + 1) as EduStepNumber);
        } else {
          setPlaying(false);
          setFinished(true);
        }
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [playing, step, currentMeta.durationMs]);

  return (
    <>
      {/* Pita Peringatan Simulasi Wajib (R-DRILL: status resmi gunung tidak berubah) */}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-auto absolute inset-x-3 top-[92px] z-30 mx-auto flex w-fit max-w-[calc(100%-1.5rem)] items-center justify-center gap-2 rounded-2xl border border-ink/20 bg-accent px-4 py-1.5 text-center text-[11px] font-extrabold leading-snug text-ink shadow-floating sm:rounded-full md:top-[64px]"
      >
        <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
        <span>
          <span className="block sm:inline">
            SIMULASI LATIHAN EVAKUASI — BUKAN KEJADIAN NYATA
          </span>
          <span className="hidden sm:inline"> · </span>
          <span className="block text-[10.5px] font-bold sm:inline sm:text-[11px] sm:font-extrabold">
            Studi Kasus Gunung {volcano.name}
          </span>
        </span>
      </div>

      {/* Babak 6: Mini-Preview Dashboard Radar Prioritas Pusdalops (di kanan agar tidak bertabrakan dengan kartu player di kiri) */}
      {step === 6 && (
        <aside
          aria-label="Pratinjau Antrean Prioritas Radar Pusdalops"
          className="pointer-events-auto absolute inset-x-3 top-[142px] z-30 mx-auto max-w-sm rounded-[22px] border border-white/20 bg-ink p-3 text-white shadow-floating md:inset-x-auto md:right-3 md:top-[clamp(112px,22vh,220px)] md:mx-0 md:w-[330px]"
        >
          <div className="mb-2 flex items-center justify-between gap-2 border-b border-white/15 pb-1.5">
            <div className="flex items-center gap-1.5">
              <Radio className="size-3.5 text-accent" aria-hidden="true" />
              <span className="text-[11px] font-extrabold text-white">
                Radar Pusdalops — Urutan Prioritas
              </span>
            </div>
            <Badge variant="accent" className="px-2 py-0 text-[10px]">
              Real-Time
            </Badge>
          </div>

          <ul className="space-y-1.5 text-[11px]">
            <li className="flex items-center justify-between gap-2 rounded-xl border border-destructive/50 bg-destructive/20 px-2.5 py-1.5">
              <div className="min-w-0">
                <p className="truncate font-extrabold text-white">
                  #1 Pak Budi (Lansia · 7,8 km)
                </p>
                <p className="truncate text-[10px] text-white/80">
                  Lapor Butuh Bantuan · Di sektor tenggara 13 km
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-destructive px-2 py-0.5 text-[9.5px] font-extrabold text-white">
                Jemput #1
              </span>
            </li>

            <li className="flex items-center justify-between gap-2 rounded-xl border border-alert/45 bg-card px-2.5 py-1.5">
              <div className="min-w-0">
                <p className="truncate font-bold text-white">
                  #2 Riko (Umum · 6,8 km)
                </p>
                <p className="truncate text-[10px] text-white/75">
                  Lembah sektor tenggara · Belum merespons alarm
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-alert px-2 py-0.5 text-[9.5px] font-extrabold text-ink">
                Pantau
              </span>
            </li>

            <li className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-card/70 px-2.5 py-1.5">
              <div className="min-w-0">
                <p className="truncate font-bold text-white">
                  #3 Siti (Ibu Hamil · 5,6 km)
                </p>
                <p className="truncate text-[10px] text-white/75">
                  Sedang bergerak keluar radius 6,5 km → 9,2 km
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[9.5px] font-extrabold text-ink">
                Evakuasi
              </span>
            </li>
          </ul>
        </aside>
      )}

      {/* Kartu Player Edukasi 7 Babak: ditaruh di kiri tengah-atas pada tablet/desktop (baik standalone /3d maupun embed=1) agar tengah peta 3D tetap terbuka lega */}
      <section
        aria-label="Pemutar Simulasi Edukasi Evakuasi 3D"
        className={cn(
          "pointer-events-auto absolute inset-x-3 z-30 flex flex-col gap-2 rounded-[24px] border border-white/20 bg-ink p-3 text-white shadow-floating md:inset-x-auto md:left-3 md:top-[clamp(112px,22vh,220px)] md:bottom-auto md:w-[360px] md:p-3.5",
          embed ? "bottom-24" : "bottom-3",
        )}
      >
        {/* Baris Atas: Indikator Babak 1..7 + Tombol Tutup */}
        <div className="flex items-center justify-between gap-2">
          <div
            className="flex items-center gap-1"
            role="tablist"
            aria-label="Pilih babak edukasi"
          >
            {EDU_STEPS.map((s) => {
              const active = s.step === step;
              const passed = s.step < step;
              return (
                <button
                  key={s.step}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`Babak ${s.step}`}
                  onClick={() => {
                    elapsedBeforePauseRef.current = 0;
                    setStep(s.step);
                    setPlaying(false);
                  }}
                  className={cn(
                    "inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-[11px] font-extrabold transition-colors",
                    active
                      ? "bg-accent text-ink"
                      : passed
                        ? "bg-primary text-white"
                        : "bg-card text-white/70 hover:bg-secondary",
                  )}
                >
                  {s.step}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-label="Tutup mode edukasi"
            onClick={onClose}
            className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Progress bar babak aktif berbasis GPU transform scaleX (tanpa reflow) */}
        <div className="h-1 w-full overflow-hidden rounded-full bg-white/15">
          <div
            ref={progressBarRef}
            className="h-full w-full origin-left rounded-full bg-accent will-change-transform"
            style={{ transform: finished ? "scaleX(1)" : "scaleX(0)" }}
          />
        </div>

        {/* Badge Skenario + Judul & Poin-Poin Singkat Babak */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge
              variant={currentMeta.simLevel === 4 ? "danger" : "warning"}
              className="px-2 py-0 text-[10px]"
            >
              {currentMeta.simLevelLabel}
            </Badge>
          </div>
          <h3 className="text-xs font-extrabold leading-snug text-accent sm:text-[13px]">
            {currentMeta.title}
          </h3>
          <ul className="space-y-1 text-[11px] leading-snug text-white/95 sm:text-xs">
            {currentMeta.points.map((pt) => (
              <li key={pt} className="flex items-start gap-1.5">
                <span
                  aria-hidden="true"
                  className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent"
                />
                <span>{pt}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Tombol Kontrol Player */}
        <div className="flex items-center justify-between gap-1.5 pt-0.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={step === 1}
            onClick={() => {
              if (step > 1) {
                elapsedBeforePauseRef.current = 0;
                setStep((prev) => (prev - 1) as EduStepNumber);
                setPlaying(false);
              }
            }}
            className="h-8 border-white/20 bg-card px-2.5 text-[11px] text-white hover:bg-secondary hover:text-white disabled:opacity-40"
          >
            <ChevronLeft className="size-3.5" aria-hidden="true" />
            <span>Prev</span>
          </Button>

          <Button
            type="button"
            size="sm"
            variant="accent"
            onClick={() => {
              if (finished) {
                elapsedBeforePauseRef.current = 0;
                setStep(1);
                setFinished(false);
                setPlaying(true);
              } else {
                setPlaying((prev) => !prev);
              }
            }}
            className="h-8 px-3.5 text-[11px] font-extrabold"
          >
            {finished ? (
              <>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                <span>Ulangi</span>
              </>
            ) : playing ? (
              <>
                <Pause className="size-3.5" aria-hidden="true" />
                <span>Jeda</span>
              </>
            ) : (
              <>
                <Play className="size-3.5" aria-hidden="true" />
                <span>Putar</span>
              </>
            )}
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={step === 7}
            onClick={() => {
              if (step < 7) {
                elapsedBeforePauseRef.current = 0;
                setStep((prev) => (prev + 1) as EduStepNumber);
                setPlaying(false);
              }
            }}
            className="h-8 border-white/20 bg-card px-2.5 text-[11px] text-white hover:bg-secondary hover:text-white disabled:opacity-40"
          >
            <span>Next</span>
            <ChevronRight className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </section>
    </>
  );
}
