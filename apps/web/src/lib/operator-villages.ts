import {
  bearingDeg,
  compassName,
  haversineKm,
  inArc,
  type BearingArc,
  type CompassDirection,
} from "@vulkas/shared";
import type {
  OperatorRadarPinDto,
  OperatorVolcanoRadarResponse,
} from "./operator-radar";

export interface RawVillageRef {
  name: string;
  district: string;
  lat: number;
  lng: number;
}

export interface NearbyVillageInfo extends RawVillageRef {
  distanceKm: number;
  bearing: number;
  direction: CompassDirection;
  insidePrimary: boolean;
  inSector: boolean;
}

export type CitizenComplianceState =
  | "staying_in_zone"
  | "evacuating_out"
  | "other";

export const COMPLIANCE_LABELS = {
  staying_in_zone: "Masih di Dalam Radius Larangan (Diam)",
  evacuating_out: "Bergerak Keluar Radius / Mengungsi",
} as const;

/**
 * Dataset terbuka desa/kelurahan terdekat di sekitar lereng gunung api aktif utama
 * (referensi koordinat OpenStreetMap ODbL).
 */
export const VOLCANO_VILLAGES: Readonly<Record<string, readonly RawVillageRef[]>> =
  {
    SMR: [
      { name: "Supiturang", district: "Pronojiwo", lat: -8.1795, lng: 112.9522 },
      { name: "Oro-Oro Ombo", district: "Pronojiwo", lat: -8.2044, lng: 112.9548 },
      { name: "Sumberwuluh", district: "Candipuro", lat: -8.1912, lng: 113.0258 },
      { name: "Sumbermujur", district: "Candipuro", lat: -8.1585, lng: 113.0205 },
      { name: "Penanggal", district: "Candipuro", lat: -8.1492, lng: 113.0462 },
      { name: "Ranupani", district: "Senduro", lat: -8.0168, lng: 112.9482 },
    ],
    MER: [
      { name: "Kaliurang", district: "Pakem", lat: -7.5978, lng: 110.4272 },
      { name: "Glagaharjo", district: "Cangkringan", lat: -7.6102, lng: 110.4648 },
      { name: "Kepuharjo", district: "Cangkringan", lat: -7.6195, lng: 110.4495 },
      { name: "Umbulharjo", district: "Cangkringan", lat: -7.6145, lng: 110.4352 },
      { name: "Tlogolele", district: "Selo", lat: -7.5108, lng: 110.4152 },
      { name: "Krinjing", district: "Dukun", lat: -7.5355, lng: 110.3862 },
    ],
    IBU: [
      { name: "Goin", district: "Ibu", lat: 1.4915, lng: 127.5882 },
      { name: "Sangaji Nyeku", district: "Tabaru", lat: 1.5245, lng: 127.6042 },
      { name: "Tokuoko", district: "Tabaru", lat: 1.5198, lng: 127.5712 },
      { name: "Togoreba Sungi", district: "Ibu", lat: 1.4562, lng: 127.5855 },
      { name: "Duono", district: "Tabaru", lat: 1.5378, lng: 127.6245 },
    ],
    LEW: [
      { name: "Klatanlo", district: "Wulanggitang", lat: -8.5675, lng: 122.7422 },
      { name: "Hokeng Jaya", district: "Wulanggitang", lat: -8.5612, lng: 122.7582 },
      { name: "Nawakote", district: "Wulanggitang", lat: -8.5322, lng: 122.7435 },
      { name: "Dulipali", district: "Ile Bura", lat: -8.5145, lng: 122.7962 },
      { name: "Nobokonga", district: "Ile Bura", lat: -8.5558, lng: 122.8112 },
    ],
    AGU: [
      { name: "Besakih", district: "Rendang", lat: -8.3742, lng: 115.4518 },
      { name: "Sebudi", district: "Selat", lat: -8.3895, lng: 115.4892 },
      { name: "Jungutan", district: "Bebandem", lat: -8.4045, lng: 115.5342 },
      { name: "Dukuh", district: "Kubu", lat: -8.2992, lng: 115.5398 },
      { name: "Ban", district: "Kubu", lat: -8.2945, lng: 115.4822 },
    ],
    SIN: [
      { name: "Naman Teran", district: "Naman Teran", lat: 3.1755, lng: 98.4312 },
      { name: "Sigarang-garang", district: "Naman Teran", lat: 3.1922, lng: 98.4198 },
      { name: "Sukanalu", district: "Naman Teran", lat: 3.1682, lng: 98.4425 },
      { name: "Berastagi", district: "Berastagi", lat: 3.1852, lng: 98.5082 },
    ],
    BRO: [
      { name: "Cemoro Lawang", district: "Sukapura", lat: -7.9212, lng: 112.9632 },
      { name: "Ngadisari", district: "Sukapura", lat: -7.9125, lng: 112.9812 },
      { name: "Tosari", district: "Tosari", lat: -7.8878, lng: 112.8995 },
      { name: "Ngadas", district: "Poncokusumo", lat: -7.9912, lng: 112.9098 },
    ],
    KRA: [
      { name: "Pulau Sebesi", district: "Rajabasa", lat: -5.9482, lng: 105.4882 },
      { name: "Anyer", district: "Anyar", lat: -6.0702, lng: 105.8842 },
      { name: "Carita", district: "Carita", lat: -6.2982, lng: 105.8398 },
    ],
    MAR: [
      { name: "Batu Palano", district: "Sungai Pua", lat: -0.3542, lng: 100.4152 },
      { name: "Bukik Batabuah", district: "Candung", lat: -0.3358, lng: 100.4368 },
      { name: "Lasi", district: "Candung", lat: -0.3275, lng: 100.4642 },
      { name: "Pariangan", district: "Pariangan", lat: -0.4498, lng: 100.4872 },
    ],
    AWU: [
      { name: "Tahuna", district: "Tahuna", lat: 3.6062, lng: 125.4872 },
      { name: "Kendahe", district: "Kendahe", lat: 3.6942, lng: 125.4698 },
      { name: "Tabukan Utara", district: "Tabukan Utara", lat: 3.6812, lng: 125.5452 },
    ],
    RUA: [
      { name: "Pumpente", district: "Tagulandang", lat: 2.3095, lng: 125.3792 },
      { name: "Laingpatehi", district: "Tagulandang", lat: 2.3012, lng: 125.3578 },
      { name: "Bahoi", district: "Tagulandang", lat: 2.3382, lng: 125.4192 },
    ],
    KRN: [
      { name: "Tarorane", district: "Siau Timur", lat: 2.7545, lng: 125.4112 },
      { name: "Bebali", district: "Siau Timur", lat: 2.7422, lng: 125.4018 },
      { name: "Kinali", district: "Siau Barat", lat: 2.7755, lng: 125.3672 },
    ],
  };

interface MinimalZone {
  type?: string;
  radius_km?: number;
  arcs?: readonly BearingArc[];
}

export function getNearbyVillagesForVolcano(
  volcano: OperatorVolcanoRadarResponse["volcano"] | null,
): NearbyVillageInfo[] {
  if (!volcano) return [];
  const rawList = VOLCANO_VILLAGES[volcano.code.toUpperCase()];
  if (!rawList || rawList.length === 0) return [];

  const crater: [number, number] = [volcano.lng, volcano.lat];
  const primaryKm = volcano.primary_radius_km;
  const zones = (volcano.zones ?? []) as readonly MinimalZone[];

  return rawList
    .map((v) => {
      const target: [number, number] = [v.lng, v.lat];
      const distanceKm = haversineKm(crater, target);
      const bearing = bearingDeg(crater, target);
      const direction = compassName(bearing);
      const insidePrimary = primaryKm !== null && distanceKm <= primaryKm;
      const inSector = zones.some(
        (z) =>
          z.type === "sector" &&
          typeof z.radius_km === "number" &&
          distanceKm <= z.radius_km &&
          Array.isArray(z.arcs) &&
          z.arcs.some((arc) => inArc(bearing, arc)),
      );
      return {
        ...v,
        distanceKm,
        bearing,
        direction,
        insidePrimary,
        inSector,
      };
    })
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

/**
 * Klasifikasi operasional kepatuhan evakuasi warga (istilah non-menghakimi):
 * - staying_in_zone: masih diam di dalam radius larangan utama / butuh bantuan aktif
 * - evacuating_out: bergerak menjauh, sedang mengungsi, atau sudah keluar/aman
 */
export function classifyCitizenCompliance(
  pin: OperatorRadarPinDto,
): CitizenComplianceState {
  const bucket = pin.emergency.effective_bucket;
  const mobility = pin.emergency.mobility_state;

  if (
    bucket === "moving_or_evacuating" ||
    bucket === "safe_or_exited" ||
    mobility === "moving_away" ||
    mobility === "auto_exited_zone"
  ) {
    return "evacuating_out";
  }

  if (
    bucket === "need_help_active" ||
    (pin.inside_primary_zone &&
      (mobility === "stationary" || mobility === null))
  ) {
    return "staying_in_zone";
  }

  return "other";
}

export function summarizeCitizenCompliance(
  pins: readonly OperatorRadarPinDto[],
): { stayingInZone: number; evacuatingOut: number } {
  let stayingInZone = 0;
  let evacuatingOut = 0;
  for (const pin of pins) {
    const state = classifyCitizenCompliance(pin);
    if (state === "staying_in_zone") stayingInZone++;
    else if (state === "evacuating_out") evacuatingOut++;
  }
  return { stayingInZone, evacuatingOut };
}
