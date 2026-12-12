import {
  DIRECTIONS,
  type BearingArc,
  type CompassDirection,
} from "@vulkas/shared";

const DIR_RE =
  /(timur\s*laut|barat\s*laut|barat\s*daya|tenggara|utara|selatan|timur|barat)/gi;
const EN_DIR_RE =
  /(north\s*-?\s*east|north\s*-?\s*west|south\s*-?\s*east|south\s*-?\s*west|north|south|east|west)/gi;
const EN_TO_ID: Readonly<Record<string, CompassDirection>> = {
  north: "utara",
  northeast: "timur laut",
  east: "timur",
  southeast: "tenggara",
  south: "selatan",
  southwest: "barat daya",
  west: "barat",
  northwest: "barat laut",
};

const RANGE_GAP = /^\s*(-|–|—|hingga|sampai|s\.?\s?d\.?|to)\s*$/i;
const LIST_GAP =
  /^(\s|,|dan|serta|atau|-|–|—|hingga|sampai|ke|arah|sektor(?:al)?|and|or|to)*$/i;

const DIST_RE =
  /(\d+(?:[.,]\d+)?)(?:\s*(?:-|–|s\.?d\.?|hingga|sampai)\s*(\d+(?:[.,]\d+)?))?\s*(kilometer|kilo\s?meter|km|meter|m)(?![a-z])/gi;
const KEYWORD_RE = /\b(sektor(?:al)?|arah|bukaan|bagian)\b/gi;
const SENTENCE_END = /(?<!\b(?:G|Kec|Kab|Ds|Jl|No))[.;](?=\s+[A-Z(])/;
const RIVERBANK_AFTER_RE = /^\s*(dari\s+)?(tepi|sempadan|bantaran|alur)\b/i;
const HEIGHT_BEFORE_RE =
  /\b(tinggi|ketinggian|kolom)\s*(sekitar|±|kurang lebih)?\s*$/i;
const HEIGHT_AFTER_RE = /^\s*(di\s+atas|dpl|mdpl)\b/i;
const RADIUS_PRECEDED_RE = /radius(\s+(radial|sejauh|sekitar|±))*\s*$/i;

export const HAZARD_RULES: ReadonlyArray<{
  readonly tag: string;
  readonly pattern: RegExp;
}> = [
  { tag: "Awan Panas", pattern: /awan\s*panas/i },
  {
    tag: "Guguran Lava",
    pattern: /guguran|longsoran\s+lava|leleran\s+lava|aliran\s+lava/i,
  },
  { tag: "Potensi Lahar", pattern: /lahar/i },
  {
    tag: "Hujan Abu",
    pattern:
      /hujan\s+abu|abu\s+vulkanik|letusan\s+abu|abu\s+lebat|paparan\s+abu/i,
  },
  {
    tag: "Lontaran Batu Pijar",
    pattern: /lontaran|batu\s*\(?pijar|material\s+pijar/i,
  },
  {
    tag: "Gas Beracun",
    pattern:
      /gas\s+beracun|gas[- ]gas\s+vulkanik|gas\s+vulkanik|tembusan\s+gas|\b(co2|h2s|so2)\b/i,
  },
  { tag: "Letusan Freatik", pattern: /freatik/i },
];

export interface RawZone {
  type: "circle" | "sector";
  radius_km: number;
  directions?: CompassDirection[];
  snippet?: string | null;
}

export interface FinalizedZone {
  type: "circle" | "sector";
  radius_km: number;
  directions?: CompassDirection[];
  arcs?: BearingArc[];
  snippet: string | null;
}

export interface RekomendasiAnalysis {
  engine: string;
  sha256?: string;
  zones: FinalizedZone[];
  main_radius_km: number | null;
  max_extent_km: number | null;
  hazards: string[];
}

export function canonicalDirection(token: string): CompassDirection | null {
  const compact = token.toLowerCase().replace(/[\s-]+/g, "");
  const idMatch = DIRECTIONS.find((d) => d.replace(/\s+/g, "") === compact);
  if (idMatch) return idMatch;
  return EN_TO_ID[compact] ?? null;
}

export function bearingOf(dir: CompassDirection): number {
  return DIRECTIONS.indexOf(dir) * 45;
}

export function parseDirections(
  text: string,
  options: { english?: boolean } = {},
): CompassDirection[] {
  const regex = new RegExp(
    options.english ? EN_DIR_RE.source : DIR_RE.source,
    "gi",
  );
  const result: CompassDirection[] = [];
  const seen = new Set<CompassDirection>();

  let prevEnd = -1;
  let prevDir: CompassDirection | null = null;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const dir = canonicalDirection(match[0]);
    if (!dir) continue;

    if (prevEnd >= 0) {
      const gap = text.slice(prevEnd, match.index);
      if (!LIST_GAP.test(gap)) {
        break;
      }
      if (prevDir && RANGE_GAP.test(gap)) {
        const fromIdx = DIRECTIONS.indexOf(prevDir);
        const toIdx = DIRECTIONS.indexOf(dir);
        const forward = (toIdx - fromIdx + 8) % 8;
        const step = forward <= 4 ? 1 : -1;
        const count = forward <= 4 ? forward : 8 - forward;
        for (let i = 1; i < count; i++) {
          const mid = DIRECTIONS[(fromIdx + i * step + 8) % 8]!;
          if (!seen.has(mid)) {
            seen.add(mid);
            result.push(mid);
          }
        }
      }
    }

    if (!seen.has(dir)) {
      seen.add(dir);
      result.push(dir);
    }
    prevDir = dir;
    prevEnd = match.index + match[0].length;
  }

  return result;
}

export function arcsFor(directions: readonly CompassDirection[]): BearingArc[] {
  const indices = Array.from(
    new Set(
      directions
        .map((d) => DIRECTIONS.indexOf(d))
        .filter((i) => i >= 0),
    ),
  ).sort((a, b) => a - b);

  if (indices.length === 0) return [];
  if (indices.length === 8) return [{ from: 0, to: 360 }];

  const present = new Set(indices);
  // Mulai dari indeks pertama yang sebelumnya kosong agar busur lintas utara tidak terpecah
  const starts = indices.filter((i) => !present.has((i + 7) % 8));
  const arcs: BearingArc[] = [];

  for (const start of starts) {
    let end = start;
    while (present.has((end + 1) % 8)) {
      end = (end + 1) % 8;
    }
    const from = start * 45 - 22.5;
    let to = end * 45 + 22.5;
    if (to <= from) {
      to += 360;
    }
    arcs.push({ from, to });
  }

  return arcs;
}

export function detectHazards(text: string): string[] {
  return HAZARD_RULES.filter((rule) => rule.pattern.test(text)).map(
    (rule) => rule.tag,
  );
}

export function splitItems(text: string): string[] {
  return String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .split(
      /\n\s*(?=(?:\(\d{1,2}\)|\d{1,2}\s*[.)]+|\(?[A-E][.)])\s*[A-Za-z(])|(?<=[.;])\s+(?=(?:\(\d{1,2}\)|\d{1,2}[.)]+)\s*[A-Z])/,
    )
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function toKm(rawNum: string, unit: string): number {
  const n = Number(rawNum.replace(",", "."));
  if (!Number.isFinite(n)) return Number.NaN;
  return unit.toLowerCase().startsWith("k") ? n : n / 1000;
}

function directionsNearKeyword(
  segment: string,
  options: { first: boolean; maxOffset: number; stopOnConjunction?: boolean },
): CompassDirection[] {
  const regex = new RegExp(KEYWORD_RE.source, "gi");
  const matches: RegExpExecArray[] = [];
  let m: RegExpExecArray | null;
  while ((m = regex.exec(segment)) !== null) {
    matches.push(m);
  }
  if (matches.length === 0) return [];

  const chosen = options.first ? matches[0]! : matches[matches.length - 1]!;
  if (options.first && chosen.index > options.maxOffset) {
    return [];
  }
  if (
    options.stopOnConjunction &&
    /\b(dan|serta)\b/i.test(segment.slice(0, chosen.index))
  ) {
    return [];
  }

  const windowStart = chosen.index + chosen[0].length;
  const windowText = segment.slice(windowStart, windowStart + 60);
  return parseDirections(windowText);
}

export function zonesInItem(item: string): RawZone[] {
  const regex = new RegExp(DIST_RE.source, "gi");
  const matches: Array<{
    index: number;
    end: number;
    km: number;
  }> = [];

  let m: RegExpExecArray | null;
  while ((m = regex.exec(item)) !== null) {
    const rawNum = m[2] ?? m[1] ?? "";
    const unit = m[3] ?? "";
    const km = toKm(rawNum, unit);
    matches.push({
      index: m.index,
      end: m.index + m[0].length,
      km,
    });
  }

  const zones: RawZone[] = [];
  let inherited: CompassDirection[] | null = null;

  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i]!;
    const prevEnd = i > 0 ? matches[i - 1]!.end : 0;
    const nextStart = i + 1 < matches.length ? matches[i + 1]!.index : item.length;

    const rawBefore = item.slice(prevEnd, cur.index);
    const beforeParts = rawBefore.split(SENTENCE_END);
    const before = beforeParts[beforeParts.length - 1] ?? "";

    const rawAfter = item.slice(cur.end, nextStart);
    const after = rawAfter.split(SENTENCE_END)[0] ?? "";

    if (!Number.isFinite(cur.km) || cur.km < 0.05 || cur.km > 30) {
      continue;
    }
    if (RIVERBANK_AFTER_RE.test(after)) {
      continue;
    }
    if (HEIGHT_BEFORE_RE.test(before) || HEIGHT_AFTER_RE.test(after)) {
      continue;
    }

    const radiusPreceded = RADIUS_PRECEDED_RE.test(before);
    let directions = directionsNearKeyword(after, {
      first: true,
      maxOffset: radiusPreceded ? 24 : 70,
      stopOnConjunction: radiusPreceded,
    });

    if (directions.length === 0 && !radiusPreceded) {
      directions = directionsNearKeyword(before, {
        first: false,
        maxOffset: Number.POSITIVE_INFINITY,
      });
    }

    if (directions.length === 0 && !radiusPreceded && inherited) {
      directions = inherited;
    }

    const snippet = item
      .slice(Math.max(0, cur.index - 70), Math.min(item.length, cur.end + 50))
      .trim();

    if (directions.length > 0) {
      zones.push({
        type: "sector",
        radius_km: cur.km,
        directions,
        snippet,
      });
      inherited = directions;
    } else {
      zones.push({
        type: "circle",
        radius_km: cur.km,
        snippet,
      });
    }
  }

  return zones;
}

export function parseHeuristic(text: string): RawZone[] {
  return splitItems(text).flatMap(zonesInItem);
}

export function finalizeZones(rawZones: readonly RawZone[]): FinalizedZone[] {
  const seen = new Set<string>();
  const out: FinalizedZone[] = [];

  for (const z of rawZones) {
    const radiusKm = Math.round(z.radius_km * 1000) / 1000;
    if (z.type === "sector") {
      const orderedDirs = Array.from(new Set(z.directions ?? [])).sort(
        (a, b) => DIRECTIONS.indexOf(a) - DIRECTIONS.indexOf(b),
      );
      if (orderedDirs.length === 0) continue;
      const key = `sector|${radiusKm}|${orderedDirs.join(",")}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        type: "sector",
        radius_km: radiusKm,
        directions: orderedDirs,
        arcs: arcsFor(orderedDirs),
        snippet: z.snippet ?? null,
      });
    } else {
      const key = `circle|${radiusKm}|`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        type: "circle",
        radius_km: radiusKm,
        snippet: z.snippet ?? null,
      });
    }
  }

  return out.sort((a, b) => b.radius_km - a.radius_km);
}

export function summarizeRekomendasi(
  text: string,
  rawZones: readonly RawZone[],
  engine: string,
): RekomendasiAnalysis {
  const zones = finalizeZones(rawZones);
  const circleRadii = zones
    .filter((z) => z.type === "circle")
    .map((z) => z.radius_km);
  const allRadii = zones.map((z) => z.radius_km);

  return {
    engine,
    zones,
    main_radius_km: circleRadii.length > 0 ? Math.max(...circleRadii) : null,
    max_extent_km: allRadii.length > 0 ? Math.max(...allRadii) : null,
    hazards: detectHazards(text),
  };
}

/**
 * Validator skema JSON ketat untuk keluaran zona dari LLM (Bagian 13.5).
 * Satu saja item gagal, seluruh keluaran ditolak (mengembalikan null).
 */
export function validateLlmZonesPayload(raw: unknown): RawZone[] | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return null;
  }
  const zones = (raw as { zones?: unknown }).zones;
  if (!Array.isArray(zones) || zones.length > 12) {
    return null;
  }

  const valid: RawZone[] = [];
  for (const item of zones) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) {
      return null;
    }
    const rec = item as Record<string, unknown>;
    const type = rec.type;
    const radius = rec.radius_km;

    if (type !== "circle" && type !== "sector") {
      return null;
    }
    if (
      typeof radius !== "number" ||
      !Number.isFinite(radius) ||
      radius < 0.05 ||
      radius > 30
    ) {
      return null;
    }

    if (type === "sector") {
      if (!Array.isArray(rec.directions) || rec.directions.length === 0) {
        return null;
      }
      const dirs: CompassDirection[] = [];
      for (const d of rec.directions) {
        if (typeof d !== "string") return null;
        const canon = canonicalDirection(d);
        if (!canon || !DIRECTIONS.includes(canon)) {
          return null;
        }
        dirs.push(canon);
      }
      valid.push({
        type: "sector",
        radius_km: radius,
        directions: dirs,
        snippet: typeof rec.snippet === "string" ? rec.snippet : null,
      });
    } else {
      valid.push({
        type: "circle",
        radius_km: radius,
        snippet: typeof rec.snippet === "string" ? rec.snippet : null,
      });
    }
  }

  return valid;
}
