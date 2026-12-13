import {
  type SafetyStatus,
  VOLCANO_LEVEL_LABELS,
  type VolcanoLevel,
} from "@vulkas/shared";
import type { ActiveEmergencyDto } from "./citizen-api";

/** Ambang sinyal GPS lama untuk memicu konfirmasi ulang W-04 (> 15 menit). */
export const STALE_SIGNAL_THRESHOLD_MS = 15 * 60 * 1000;

export type ReconfirmPromptReason = "exited_zone" | "stale_need_help";

export interface CitizenEmergencyClearedSsePayload {
  type?: "emergency_cleared";
  volcano_code: string;
  volcano_name?: string;
  incident_ref: string;
  drill_id?: string | null;
  is_drill?: boolean;
  stopped_at?: string;
}

export const SAFETY_STATUS_LABELS: Readonly<Record<SafetyStatus, string>> = {
  need_help: "Butuh Bantuan Evakuasi",
  evacuating: "Sedang Mengungsi Mandiri",
  safe: "Sudah di Tempat Aman",
};

function clampVolcanoLevel(level: number | undefined): VolcanoLevel {
  if (!level || level <= 1) return 1;
  if (level === 2) return 2;
  if (level === 3) return 3;
  return 4;
}

/**
 * Teks pita kuning wajib (Bagian 7 radar-evakuasi-alur-aplikasi.md)
 * saat Mode Simulasi Latihan (Drill) aktif.
 */
export function formatDrillBannerText(
  volcanoName: string,
  officialStatusLabel: string,
): string {
  return `SIMULASI LATIHAN EVAKUASI — BUKAN KEJADIAN NYATA (Status resmi G. ${volcanoName} tetap ${officialStatusLabel})`;
}

/**
 * Menentukan apakah layar penuh W-03 harus mengambil alih layar warga.
 * W-03 tampil jika terdapat darurat Level IV / Simulasi Drill aktif
 * dan perangkat belum mengirim konfirmasi untuk insiden tersebut.
 */
export function shouldShowFullScreenAlarm(
  activeEmergency: ActiveEmergencyDto | null | undefined,
): boolean {
  if (!activeEmergency) return false;
  return activeEmergency.my_state === null;
}

/**
 * Mengevaluasi apakah bottom sheet konfirmasi ulang W-04 perlu ditampilkan:
 * 1) `exited_zone`: server mengembalikan `prompt_reconfirm === 'exited_zone'`
 * 2) `stale_need_help`: warga berstatus `need_help` membuka kembali layar saat sinyal > 15 menit
 */
export function determineReconfirmPrompt(input: {
  activeEmergency: ActiveEmergencyDto | null | undefined;
  locationUpdatedAt: string | null | undefined;
  nowMs?: number;
  dismissedExitedIncidentRef?: string | null;
  dismissedStaleIncidentRef?: string | null;
}): ReconfirmPromptReason | null {
  const { activeEmergency, locationUpdatedAt } = input;
  if (!activeEmergency || !activeEmergency.my_state) {
    return null;
  }

  if (
    activeEmergency.prompt_reconfirm === "exited_zone" &&
    input.dismissedExitedIncidentRef !== activeEmergency.incident_ref
  ) {
    return "exited_zone";
  }

  if (
    activeEmergency.my_state.reported_status === "need_help" &&
    activeEmergency.my_state.mobility_state !== "auto_exited_zone" &&
    input.dismissedStaleIncidentRef !== activeEmergency.incident_ref
  ) {
    const referenceIso =
      locationUpdatedAt ?? activeEmergency.my_state.reported_at;
    const refMs = Date.parse(referenceIso);
    const nowMs = input.nowMs ?? Date.now();
    if (
      Number.isFinite(refMs) &&
      nowMs - refMs > STALE_SIGNAL_THRESHOLD_MS
    ) {
      return "stale_need_help";
    }
  }

  return null;
}

/**
 * Mem-parse payload SSE `emergency_alert` dari `/api/events/citizen` menjadi `ActiveEmergencyDto`.
 */
export function parseCitizenEmergencyAlertEvent(
  rawData: string,
  currentEmergency?: ActiveEmergencyDto | null,
): ActiveEmergencyDto | null {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawData) as Record<string, unknown>;
  } catch {
    return null;
  }

  const volcanoCode =
    typeof parsed.volcano_code === "string"
      ? parsed.volcano_code.trim().toUpperCase()
      : "";
  const volcanoName =
    typeof parsed.volcano_name === "string"
      ? parsed.volcano_name.trim()
      : "";
  const incidentRef =
    typeof parsed.incident_ref === "string"
      ? parsed.incident_ref.trim()
      : "";

  if (!volcanoCode || !volcanoName || !incidentRef) {
    return null;
  }

  const isDrill = parsed.is_drill === true;
  const officialLevel = clampVolcanoLevel(
    typeof parsed.official_status_level === "number"
      ? parsed.official_status_level
      : isDrill
        ? 3
        : 4,
  );
  const officialLabel =
    typeof parsed.official_status_label === "string" &&
    parsed.official_status_label.trim().length > 0
      ? parsed.official_status_label.trim()
      : VOLCANO_LEVEL_LABELS[officialLevel];

  const sameIncident =
    currentEmergency && currentEmergency.incident_ref === incidentRef;

  return {
    incident_ref: incidentRef,
    is_drill: isDrill,
    drill_id: typeof parsed.drill_id === "string" ? parsed.drill_id : null,
    drill_expires_at:
      typeof parsed.expires_at === "string" ? parsed.expires_at : null,
    volcano: {
      code: volcanoCode,
      name: volcanoName,
      status_level: officialLevel,
      status_label: officialLabel,
    },
    my_state: sameIncident ? currentEmergency.my_state : null,
    prompt_reconfirm: sameIncident ? currentEmergency.prompt_reconfirm : null,
  };
}

/**
 * Mem-parse payload SSE `emergency_cleared` dari `/api/events/citizen`.
 */
export function parseCitizenEmergencyClearedEvent(
  rawData: string,
): CitizenEmergencyClearedSsePayload | null {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawData) as Record<string, unknown>;
  } catch {
    return null;
  }

  const volcanoCode =
    typeof parsed.volcano_code === "string"
      ? parsed.volcano_code.trim().toUpperCase()
      : "";
  const incidentRef =
    typeof parsed.incident_ref === "string"
      ? parsed.incident_ref.trim()
      : "";

  if (!volcanoCode || !incidentRef) {
    return null;
  }

  return {
    type: "emergency_cleared",
    volcano_code: volcanoCode,
    volcano_name:
      typeof parsed.volcano_name === "string" ? parsed.volcano_name : undefined,
    incident_ref: incidentRef,
    drill_id: typeof parsed.drill_id === "string" ? parsed.drill_id : null,
    is_drill: parsed.is_drill === true,
    stopped_at:
      typeof parsed.stopped_at === "string" ? parsed.stopped_at : undefined,
  };
}

export interface EmergencySirenHandle {
  /** Berhenti dan membebaskan resource Web Audio API. */
  stop: () => void;
  /** Mencoba membunyikan ulang apabila sebelumnya tertahan kebijakan autoplay browser. */
  unlock: () => Promise<boolean>;
  /** Mengembalikan true jika konteks audio masih suspended akibat autoplay policy. */
  isBlocked: () => boolean;
}

type AudioContextCtor = new () => AudioContext;

function getAudioContextConstructor(): AudioContextCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

/**
 * Menghasilkan alarm peringatan dini berdenyut ("tot-tot-tot") bergaya
 * Cell Broadcast / Emergency Alert (dual-tone 853 Hz + 960 Hz) dengan Web Audio API.
 * Aman di lingkungan tanpa AudioContext dan menangani kebijakan autoplay browser.
 */
export function startEmergencySiren(options?: {
  onBlockedChange?: (blocked: boolean) => void;
}): EmergencySirenHandle {
  const Ctor = getAudioContextConstructor();
  if (!Ctor) {
    options?.onBlockedChange?.(false);
    return {
      stop: () => {},
      unlock: async () => false,
      isBlocked: () => false,
    };
  }

  let stopped = false;
  let audioCtx: AudioContext | null = null;
  let oscA: OscillatorNode | null = null;
  let oscB: OscillatorNode | null = null;
  let pulseTimer: ReturnType<typeof setTimeout> | null = null;

  try {
    audioCtx = new Ctor();
    const filter = audioCtx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 1650;

    const gain = audioCtx.createGain();
    gain.gain.value = 0;

    oscA = audioCtx.createOscillator();
    oscA.type = "square";
    oscA.frequency.value = 853;

    oscB = audioCtx.createOscillator();
    oscB.type = "triangle";
    oscB.frequency.value = 960;

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);
    oscA.start();
    oscB.start();

    // Pola ritme: TOT (280ms) - diam (150ms) - TOT (280ms) - diam (150ms) - TOT (280ms) - jeda (680ms)
    const steps: readonly { on: boolean; ms: number }[] = [
      { on: true, ms: 280 },
      { on: false, ms: 150 },
      { on: true, ms: 280 },
      { on: false, ms: 150 },
      { on: true, ms: 280 },
      { on: false, ms: 680 },
    ];
    let stepIndex = 0;

    const runPulse = () => {
      if (stopped || !audioCtx) return;
      const step = steps[stepIndex]!;
      stepIndex = (stepIndex + 1) % steps.length;
      const targetGain = step.on ? 0.24 : 0;
      try {
        gain.gain.setTargetAtTime(targetGain, audioCtx.currentTime, 0.012);
      } catch {
        gain.gain.value = targetGain;
      }
      pulseTimer = setTimeout(runPulse, step.ms);
    };

    runPulse();

    const notifyBlocked = () => {
      if (stopped || !audioCtx) return;
      options?.onBlockedChange?.(audioCtx.state === "suspended");
    };

    if (audioCtx.state === "suspended") {
      notifyBlocked();
      void audioCtx
        .resume()
        .then(() => notifyBlocked())
        .catch(() => notifyBlocked());
    } else {
      options?.onBlockedChange?.(false);
    }
  } catch {
    options?.onBlockedChange?.(false);
    return {
      stop: () => {},
      unlock: async () => false,
      isBlocked: () => false,
    };
  }

  return {
    isBlocked: () => Boolean(audioCtx && audioCtx.state === "suspended"),
    async unlock() {
      if (stopped || !audioCtx) return false;
      try {
        await audioCtx.resume();
        const unlocked = audioCtx.state === "running";
        options?.onBlockedChange?.(!unlocked);
        return unlocked;
      } catch {
        options?.onBlockedChange?.(true);
        return false;
      }
    },
    stop() {
      if (stopped) return;
      stopped = true;
      if (pulseTimer !== null) {
        clearTimeout(pulseTimer);
        pulseTimer = null;
      }
      for (const osc of [oscA, oscB]) {
        if (osc) {
          try {
            osc.stop();
            osc.disconnect();
          } catch {
            // Abaikan bila oscillator sudah berhenti
          }
        }
      }
      oscA = null;
      oscB = null;
      if (audioCtx) {
        void audioCtx.close().catch(() => {});
        audioCtx = null;
      }
      options?.onBlockedChange?.(false);
    },
  };
}

/**
 * Memicu pola getar darurat berulang menggunakan Vibration API (`navigator.vibrate`).
 */
export function startEmergencyVibration(): () => void {
  if (
    typeof navigator === "undefined" ||
    typeof navigator.vibrate !== "function"
  ) {
    return () => {};
  }

  const pattern = [400, 200, 400, 200, 700, 500];
  let stopped = false;

  try {
    navigator.vibrate(pattern);
  } catch {
    return () => {};
  }

  const timer = setInterval(() => {
    if (stopped) return;
    try {
      navigator.vibrate(pattern);
    } catch {
      // Abaikan jika browser menolak vibrate di background
    }
  }, 2600);

  return () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    try {
      navigator.vibrate(0);
    } catch {
      // Abaikan
    }
  };
}

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
}

/**
 * Menjaga layar tetap menyala selama alarm darurat W-03 aktif (`navigator.wakeLock`).
 * Otomatis meminta ulang saat tab kembali visible.
 */
export function startEmergencyWakeLock(): () => void {
  if (
    typeof navigator === "undefined" ||
    !("wakeLock" in navigator) ||
    typeof (navigator as Navigator & { wakeLock?: { request?: unknown } }).wakeLock
      ?.request !== "function"
  ) {
    return () => {};
  }

  let stopped = false;
  let sentinel: WakeLockSentinelLike | null = null;

  const requestLock = async () => {
    if (stopped) return;
    if (
      typeof document !== "undefined" &&
      document.visibilityState !== "visible"
    ) {
      return;
    }
    try {
      const navWithWakeLock = navigator as Navigator & {
        wakeLock: {
          request: (type: "screen") => Promise<WakeLockSentinelLike>;
        };
      };
      const next = await navWithWakeLock.wakeLock.request("screen");
      if (stopped) {
        void next.release().catch(() => {});
        return;
      }
      sentinel = next;
    } catch {
      // Tidak memblokir UI jika perangkat / mode hemat daya menolak WakeLock
    }
  };

  const handleVisibility = () => {
    if (document.visibilityState === "visible" && (!sentinel || sentinel.released)) {
      void requestLock();
    }
  };

  void requestLock();
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", handleVisibility);
  }

  return () => {
    stopped = true;
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", handleVisibility);
    }
    if (sentinel) {
      const current = sentinel;
      sentinel = null;
      void current.release().catch(() => {});
    }
  };
}
