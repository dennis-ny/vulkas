import type {
  EmergencyMobilityState,
  EmergencyReportedStatus,
} from "@prisma/client";
import { haversineKm } from "@vulkas/shared";

export const MOVING_AWAY_DISPLACEMENT_M = 300;
export const MOVING_AWAY_RADIAL_GAIN_M = 150;
export const SIGNAL_FRESHNESS_THRESHOLD_SEC = 900; // 15 menit = 900 detik

export type SignalFreshness = "live" | "stale";

export type OperatorPriorityBucket =
  | "need_help_active"
  | "need_help_stale"
  | "moving_or_evacuating"
  | "safe_or_exited"
  | "unresponsive";

export interface EvaluateMobilityInput {
  reportedStatus: EmergencyReportedStatus;
  anchorLat: number | null;
  anchorLng: number | null;
  anchorDistanceKm: number | null;
  newLat: number;
  newLng: number;
  newDistanceKm: number | null;
  primaryRadiusKm: number | null;
  inSectorWarning: boolean;
  /** True bila warga sudah mengonfirmasi ulang tetap butuh bantuan/mengungsi di luar zona. */
  skipAutoExit?: boolean;
}

export interface EvaluateMobilityResult {
  mobilityState: EmergencyMobilityState;
  displacementM: number;
  radialGainM: number;
  promptReconfirm: "exited_zone" | null;
}

/**
 * Algoritma Anti-Status-Basi (Bagian 4.2 radar-evakuasi-technical-spec.md):
 * Mencegah petugas menyambangi titik "Butuh Bantuan" yang ternyata warganya
 * sudah bergerak menjauhi kawah (>= 300 m pindah & >= 150 m menjauh) atau
 * sudah keluar dari radius larangan resmi & sektor bahaya.
 */
export function evaluateEmergencyMobility(
  input: EvaluateMobilityInput,
): EvaluateMobilityResult {
  if (input.reportedStatus === "safe") {
    return {
      mobilityState: "stationary",
      displacementM: 0,
      radialGainM: 0,
      promptReconfirm: null,
    };
  }

  const displacementM =
    input.anchorLat !== null && input.anchorLng !== null
      ? Math.round(
          haversineKm(
            [input.anchorLng, input.anchorLat],
            [input.newLng, input.newLat],
          ) * 1000,
        )
      : 0;

  const radialGainM =
    input.anchorDistanceKm !== null && input.newDistanceKm !== null
      ? Math.round((input.newDistanceKm - input.anchorDistanceKm) * 1000)
      : 0;

  // 1) Sudah keluar dari radius larangan utama DAN tidak berada di sektor bahaya
  //    (berlaku baik untuk warga "need_help" maupun "evacuating", kecuali sudah konfirmasi ulang di luar zona)
  if (
    !input.skipAutoExit &&
    input.primaryRadiusKm !== null &&
    input.newDistanceKm !== null &&
    input.newDistanceKm > input.primaryRadiusKm &&
    !input.inSectorWarning
  ) {
    return {
      mobilityState: "auto_exited_zone",
      displacementM,
      radialGainM,
      promptReconfirm: "exited_zone",
    };
  }

  if (input.reportedStatus !== "need_help") {
    return {
      mobilityState: "stationary",
      displacementM,
      radialGainM,
      promptReconfirm: null,
    };
  }

  // 2) Masih di dalam zona, namun sudah berpindah >= 300 m & menjauhi kawah >= 150 m
  if (
    displacementM >= MOVING_AWAY_DISPLACEMENT_M &&
    radialGainM >= MOVING_AWAY_RADIAL_GAIN_M
  ) {
    return {
      mobilityState: "moving_away",
      displacementM,
      radialGainM,
      promptReconfirm: null,
    };
  }

  return {
    mobilityState: "stationary",
    displacementM,
    radialGainM,
    promptReconfirm: null,
  };
}

/**
 * Klasifikasi kesegaran sinyal GPS (Bagian 4.3): ambang 15 menit (900 detik).
 */
export function classifySignalFreshness(
  locationUpdatedAt: Date | null,
  now: Date = new Date(),
): { ageSeconds: number; freshness: SignalFreshness } {
  if (!locationUpdatedAt) {
    return { ageSeconds: Number.POSITIVE_INFINITY, freshness: "stale" };
  }
  const ageSeconds = Math.max(
    0,
    Math.floor((now.getTime() - locationUpdatedAt.getTime()) / 1000),
  );
  return {
    ageSeconds,
    freshness: ageSeconds <= SIGNAL_FRESHNESS_THRESHOLD_SEC ? "live" : "stale",
  };
}

/**
 * Mengelompokkan perangkat warga ke dalam 5 bucket prioritas operator Pusdalops
 * (Bagian 4.3 radar-evakuasi-technical-spec.md).
 */
export function classifyOperatorBucket(input: {
  activeIncidentRef: string | null;
  emergencyState: {
    incidentRef: string;
    reportedStatus: EmergencyReportedStatus;
    mobilityState: EmergencyMobilityState;
  } | null;
  freshness: SignalFreshness;
}): OperatorPriorityBucket {
  const { activeIncidentRef, emergencyState, freshness } = input;

  if (
    !emergencyState ||
    (activeIncidentRef !== null &&
      emergencyState.incidentRef !== activeIncidentRef)
  ) {
    return "unresponsive";
  }

  if (
    emergencyState.reportedStatus === "safe" ||
    emergencyState.mobilityState === "auto_exited_zone"
  ) {
    return "safe_or_exited";
  }

  if (
    emergencyState.reportedStatus === "evacuating" ||
    (emergencyState.reportedStatus === "need_help" &&
      emergencyState.mobilityState === "moving_away")
  ) {
    return "moving_or_evacuating";
  }

  if (
    emergencyState.reportedStatus === "need_help" &&
    emergencyState.mobilityState === "stationary"
  ) {
    return freshness === "live" ? "need_help_active" : "need_help_stale";
  }

  return "unresponsive";
}
