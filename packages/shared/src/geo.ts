export const EARTH_RADIUS_KM = 6371.0088;

export type LngLat = readonly [lng: number, lat: number];

export type GeoPoint = LngLat | { readonly lat: number; readonly lng: number };

export interface BearingArc {
  readonly from: number;
  readonly to: number;
}

export const DIRECTIONS = [
  "utara",
  "timur laut",
  "timur",
  "tenggara",
  "selatan",
  "barat daya",
  "barat",
  "barat laut",
] as const;

export type CompassDirection = (typeof DIRECTIONS)[number];

export const DIR_SHORT: Readonly<Record<CompassDirection, string>> = {
  utara: "U",
  "timur laut": "TL",
  timur: "T",
  tenggara: "TG",
  selatan: "S",
  "barat daya": "BD",
  barat: "B",
  "barat laut": "BL",
};

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

function toLngLat(point: GeoPoint): LngLat {
  if ("lat" in point) {
    return [point.lng, point.lat];
  }
  return point;
}

export function normalizeBearing(deg: number): number {
  const normalized = ((deg % 360) + 360) % 360;
  return normalized === 360 ? 0 : normalized;
}

export function bearingToSector(bearing: number): CompassDirection {
  const idx = Math.floor(((normalizeBearing(bearing) + 22.5) % 360) / 45);
  return DIRECTIONS[idx]!;
}

export const compassName = bearingToSector;

export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const [lng1, lat1] = toLngLat(a);
  const [lng2, lat2] = toLngLat(b);

  const phi1 = lat1 * DEG_TO_RAD;
  const phi2 = lat2 * DEG_TO_RAD;
  const dPhi = (lat2 - lat1) * DEG_TO_RAD;
  const dLambda = (lng2 - lng1) * DEG_TO_RAD;

  const sinDPhi = Math.sin(dPhi / 2);
  const sinDLambda = Math.sin(dLambda / 2);

  const h =
    sinDPhi * sinDPhi +
    Math.cos(phi1) * Math.cos(phi2) * sinDLambda * sinDLambda;

  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearingDeg(a: GeoPoint, b: GeoPoint): number {
  const [lng1, lat1] = toLngLat(a);
  const [lng2, lat2] = toLngLat(b);

  const phi1 = lat1 * DEG_TO_RAD;
  const phi2 = lat2 * DEG_TO_RAD;
  const dLambda = (lng2 - lng1) * DEG_TO_RAD;

  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);

  return normalizeBearing(Math.atan2(y, x) * RAD_TO_DEG);
}

export function destination(
  origin: GeoPoint,
  distanceKm: number,
  bearing: number,
): LngLat {
  const [lng1, lat1] = toLngLat(origin);
  const angularDist = distanceKm / EARTH_RADIUS_KM;
  const theta = bearing * DEG_TO_RAD;
  const phi1 = lat1 * DEG_TO_RAD;
  const lambda1 = lng1 * DEG_TO_RAD;

  const sinPhi1 = Math.sin(phi1);
  const cosPhi1 = Math.cos(phi1);
  const sinAd = Math.sin(angularDist);
  const cosAd = Math.cos(angularDist);

  const phi2 = Math.asin(
    Math.max(-1, Math.min(1, sinPhi1 * cosAd + cosPhi1 * sinAd * Math.cos(theta))),
  );
  const lambda2 =
    lambda1 +
    Math.atan2(
      Math.sin(theta) * sinAd * cosPhi1,
      cosAd - sinPhi1 * Math.sin(phi2),
    );

  const lng2 = ((((lambda2 * RAD_TO_DEG + 540) % 360) + 360) % 360) - 180;
  return [lng2, phi2 * RAD_TO_DEG];
}

export function inArc(bearing: number, arc: BearingArc): boolean {
  const span = arc.to - arc.from;
  if (span >= 360) {
    return true;
  }
  if (span < 0) {
    return false;
  }
  return normalizeBearing(bearing - arc.from) <= span;
}

export function circleRing(
  center: GeoPoint,
  radiusKm: number,
  steps = 96,
): LngLat[] {
  const count = Math.max(3, Math.floor(steps));
  const ring: LngLat[] = [];
  for (let i = 0; i < count; i++) {
    ring.push(destination(center, radiusKm, (i / count) * 360));
  }
  ring.push(ring[0]!);
  return ring;
}

export function sectorRing(
  center: GeoPoint,
  radiusKm: number,
  fromDeg: number,
  toDeg: number,
  stepDeg = 3,
): LngLat[] {
  const origin = toLngLat(center);
  const span = toDeg - fromDeg;
  const steps = Math.max(2, Math.ceil(Math.abs(span) / Math.max(stepDeg, 0.1)));
  const ring: LngLat[] = [origin];
  for (let i = 0; i <= steps; i++) {
    const angle = fromDeg + (span * i) / steps;
    ring.push(destination(origin, radiusKm, angle));
  }
  ring.push(origin);
  return ring;
}

export function boundsAround(center: GeoPoint, halfKm: number): [LngLat, LngLat] {
  const west = destination(center, halfKm, 270)[0];
  const south = destination(center, halfKm, 180)[1];
  const east = destination(center, halfKm, 90)[0];
  const north = destination(center, halfKm, 0)[1];
  return [
    [west, south],
    [east, north],
  ];
}

export function meanBearing(
  bearings: readonly number[],
): { bearing: number; strength: number } | null {
  if (bearings.length === 0) {
    return null;
  }
  let sumSin = 0;
  let sumCos = 0;
  for (const b of bearings) {
    const rad = b * DEG_TO_RAD;
    sumSin += Math.sin(rad);
    sumCos += Math.cos(rad);
  }
  const strength = Math.hypot(sumSin, sumCos) / bearings.length;
  const bearing = normalizeBearing(Math.atan2(sumSin, sumCos) * RAD_TO_DEG);
  return { bearing, strength };
}

export const GRID_STEP_DEG = 0.002;

/**
 * R-GRID: kotak ~220 m kelipatan 0.002 derajat dengan 3 desimal.
 */
export function gridKey(lat: number, lng: number): string {
  const snapLat = Math.round(lat / GRID_STEP_DEG) * GRID_STEP_DEG + 0;
  const snapLng = Math.round(lng / GRID_STEP_DEG) * GRID_STEP_DEG + 0;
  return `${snapLat.toFixed(3)},${snapLng.toFixed(3)}`;
}
