import { CODE_RE, type CompassDirection } from "@vulkas/shared";
import { bearingOf, parseDirections } from "../llm";

export const LEVEL_LABEL: Readonly<Record<number, string>> = {
  1: "Level I (Normal)",
  2: "Level II (Waspada)",
  3: "Level III (Siaga)",
  4: "Level IV (Awas)",
};

const TZ_BY_OFFSET: Readonly<Record<number, string>> = {
  7: "WIB",
  8: "WITA",
  9: "WIT",
};

type AnyRecord = Record<string, unknown>;

function asRec(val: unknown): AnyRecord {
  return typeof val === "object" && val !== null && !Array.isArray(val)
    ? (val as AnyRecord)
    : {};
}

function asStr(val: unknown): string {
  return typeof val === "string" ? val : "";
}

function parseNumericString(raw: string): number {
  const cleaned = raw.trim();
  // Tangani pemisah ribuan titik/koma seperti "1.500" atau "1,500" vs desimal "1,5"
  if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    return Number(cleaned.replace(/\./g, ""));
  }
  if (/^\d{1,3}(,\d{3})+$/.test(cleaned)) {
    return Number(cleaned.replace(/,/g, ""));
  }
  return Number(cleaned.replace(",", "."));
}

export function httpsOnly(url: unknown): string | null {
  if (typeof url !== "string") return null;
  const trimmed = url.trim();
  return trimmed.startsWith("https://") ? trimmed : null;
}

export interface Volcano3dItem {
  code: string;
  name: string;
  regency: string;
  province: string;
  elevation: number;
  lat: number;
  lng: number;
  level: number;
  level_label: string;
  since_date: string | null;
  tz_offset: number;
  tz: string;
  has_vona: boolean;
}

interface OfficialStatusEntry {
  level: number;
  label: string;
  date: string | null;
}

export function buildVolcanoList(
  list: readonly unknown[],
  statusDate: unknown,
): Volcano3dItem[] {
  const officialMap = new Map<string, OfficialStatusEntry>();
  const sdRec = asRec(statusDate);
  const latestArr = Array.isArray(sdRec.latest) ? sdRec.latest : [];

  for (const group of latestArr) {
    const g = asRec(group);
    const levelNum = Number(g.level);
    const labelStr = asStr(g.status);
    const volcanoes = Array.isArray(g.daftar_gunungapi)
      ? g.daftar_gunungapi
      : [];
    for (const v of volcanoes) {
      const vr = asRec(v);
      const name = asStr(vr.name).trim();
      if (!name) continue;
      officialMap.set(name.toLowerCase(), {
        level: Number.isFinite(levelNum) && levelNum > 0 ? levelNum : 1,
        label: labelStr,
        date: asStr(vr.date) || null,
      });
    }
  }

  const out: Volcano3dItem[] = [];
  for (const raw of list) {
    const item = asRec(raw);
    const code = asStr(item.ga_code).trim();
    const lat = Number(item.ga_lat_gapi);
    const lng = Number(item.ga_lon_gapi);

    if (!CODE_RE.test(code) || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      continue;
    }

    const name = asStr(item.ga_nama_gapi).trim();
    const official = name ? officialMap.get(name.toLowerCase()) : undefined;
    const rawLevel = Number(item.ga_status);
    const level =
      official?.level ?? (Number.isFinite(rawLevel) && rawLevel > 0 ? rawLevel : 1);
    const level_label =
      official?.label || LEVEL_LABEL[level] || `Level ${level}`;

    const since = asRec(item.since);
    const tzOffsetRaw = Number(since.timezone_type);
    const tz_offset =
      Number.isFinite(tzOffsetRaw) && tzOffsetRaw >= 7 && tzOffsetRaw <= 9
        ? tzOffsetRaw
        : 7;
    const tz = TZ_BY_OFFSET[tz_offset] || asStr(since.timezone) || "";

    out.push({
      code,
      name,
      regency: asStr(item.ga_kab_gapi),
      province: asStr(item.ga_prov_gapi),
      elevation: Number(item.ga_elev_gapi) || 0,
      lat,
      lng,
      level,
      level_label,
      since_date: official?.date || asStr(since.date) || null,
      tz_offset,
      tz,
      has_vona: Boolean(item.has_vona),
    });
  }

  out.sort((a, b) => {
    if (b.level !== a.level) return b.level - a.level;
    return a.name.localeCompare(b.name, "id");
  });

  return out;
}

export interface VarPeriodInfo {
  label: string;
  end_utc: string;
  hours: 6 | 24;
}

const NOTICE_RE = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/;

export function parseVarPeriod(
  noticenumber: unknown,
  tanggal: unknown,
  tzOffset: number,
  tz: string,
): VarPeriodInfo {
  const noticeStr = String(noticenumber ?? "").trim();
  const tzSuffix = tz ? ` ${tz}` : "";
  const m = NOTICE_RE.exec(noticeStr);

  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const hh = Number(m[4]);
    const mi = Number(m[5]);
    const dateStr = `${m[1]}-${m[2]}-${m[3]}`;

    if (hh === 24 && mi === 0) {
      const endMs = Date.UTC(year, month - 1, day, 24 - tzOffset, 0);
      return {
        label: `${dateStr} 00:00–24:00${tzSuffix}`,
        end_utc: new Date(endMs).toISOString(),
        hours: 24,
      };
    }

    if (hh >= 0 && hh <= 18 && mi >= 0 && mi < 60) {
      const endHour = hh + 6;
      const startPad = String(hh).padStart(2, "0");
      const endPad = String(endHour).padStart(2, "0");
      const endMs = Date.UTC(year, month - 1, day, endHour - tzOffset, mi);
      return {
        label: `${dateStr} ${startPad}:00–${endPad}:00${tzSuffix}`,
        end_utc: new Date(endMs).toISOString(),
        hours: 6,
      };
    }
  }

  const dateStr = asStr(tanggal).slice(0, 10) || "1970-01-01";
  const parts = dateStr.split("-").map(Number);
  const year = parts[0] || 1970;
  const month = parts[1] || 1;
  const day = parts[2] || 1;
  const endMs = Date.UTC(year, month - 1, day, 24 - tzOffset, 0);
  return {
    label: `${dateStr} 00:00–24:00${tzSuffix}`,
    end_utc: new Date(endMs).toISOString(),
    hours: 24,
  };
}

export interface AshPlumeData {
  above_summit_m: number;
  asl_m: number | null;
  directions: CompassDirection[];
  bearings: number[];
}

const ASH_ABOVE_ID_RE =
  /tinggi\s+kolom\s+abu[^.]*?±?\s*([\d.,]+)\s*m(?:eter)?\s+di\s+atas\s+puncak/i;
const ASH_ASL_ID_RE =
  /±?\s*([\d.,]+)\s*m(?:eter)?\s+di\s+atas\s+permukaan\s+laut/i;
const ASH_DIR_ID_RE = /ke\s+arah\s+([a-z ,\-–]+)/i;

export function ashFromIndonesian(text: string): AshPlumeData | null {
  if (!text || !/kolom\s+abu/i.test(text)) return null;

  const aboveMatch = ASH_ABOVE_ID_RE.exec(text);
  if (!aboveMatch?.[1]) return null;
  const above = parseNumericString(aboveMatch[1]);
  if (!Number.isFinite(above) || above <= 0) return null;

  const aslMatch = ASH_ASL_ID_RE.exec(text);
  const aslVal = aslMatch?.[1] ? parseNumericString(aslMatch[1]) : null;
  const asl_m =
    aslVal !== null && Number.isFinite(aslVal) && aslVal > 0 ? aslVal : null;

  const dirMatch = ASH_DIR_ID_RE.exec(text);
  const directions = dirMatch?.[1] ? parseDirections(dirMatch[1]) : [];

  return {
    above_summit_m: above,
    asl_m,
    directions,
    bearings: directions.map((d) => bearingOf(d)),
  };
}

const VONA_ABOVE_RE = /\(\s*([\d.,]+)\s*M\s*\)\s*above\s+summit/i;
const VONA_ASL_RE = /\(\s*([\d.,]+)\s*M\s*\)\s*above\s+sea\s+level/i;

export function ashFromVona(
  vona: unknown,
  elevation: number,
): AshPlumeData | null {
  const v = asRec(vona);
  const description = asStr(v.description);

  if (/not\s+observed/i.test(description) && !/above\s+summit/i.test(description)) {
    return null;
  }

  let above: number | null = null;
  let asl: number | null = null;

  const aboveMatch = VONA_ABOVE_RE.exec(description);
  if (aboveMatch?.[1]) {
    const val = parseNumericString(aboveMatch[1]);
    if (Number.isFinite(val) && val > 0) above = val;
  }

  const aslMatch = VONA_ASL_RE.exec(description);
  if (aslMatch?.[1]) {
    const val = parseNumericString(aslMatch[1]);
    if (Number.isFinite(val) && val > 0) asl = val;
  }

  // Fallback + penanganan gotcha vch_asl (Bagian 12.4)
  if (above === null) {
    const vAsl = Number(v.vch_asl);
    const vSummit = Number(v.vch_summit);
    const hasAsl = Number.isFinite(vAsl) && vAsl > 0;
    const hasSummit = Number.isFinite(vSummit) && vSummit > 0;

    if (
      hasAsl &&
      hasSummit &&
      Math.abs(vAsl - elevation - vSummit) < 50
    ) {
      above = vSummit;
      asl = vAsl;
    } else if (hasAsl) {
      above = vAsl;
      asl = elevation > 0 ? elevation + vAsl : null;
    }
  }

  if (above === null || !Number.isFinite(above) || above <= 0) {
    return null;
  }

  const dirSource = asStr(v.vch_other) || description;
  const afterMoving = dirSource.replace(/^.*?moving/i, "");
  const directions = parseDirections(afterMoving, { english: true });

  return {
    above_summit_m: above,
    asl_m: asl,
    directions,
    bearings: directions.map((d) => bearingOf(d)),
  };
}

export interface NormalizedVarEvent {
  type: "VAR";
  id: string;
  time_utc: string;
  time_label: string;
  report_date: string;
  level_at_time: string | null;
  author: string | null;
  visual: string;
  visual_other: string;
  climatology: string;
  seismic: string[];
  rekomendasi: string;
  photo: string | null;
  photo_kind: "Foto Visual";
  ash: AshPlumeData | null;
  ash_source: "deskripsi visual VAR";
  share_url: string | null;
}

export interface NormalizedVenEvent {
  type: "VEN";
  id: string;
  time_utc: string;
  time_label: string;
  level_at_time: string | null;
  author: string | null;
  visual: string;
  instrumental: string;
  rekomendasi: string;
  photo: string | null;
  photo_kind: "Foto Letusan";
  ash: AshPlumeData | null;
  ash_source: "deskripsi visual VEN";
  share_url: string | null;
}

export interface NormalizedVonaEvent {
  type: "VONA";
  id: string;
  notice_number: string | null;
  time_utc: string;
  time_label: string;
  aviation_color: string | null;
  previous_color: string | null;
  summary: string;
  description: string;
  ash_note: string;
  remarks: string;
  vch_summit: number | null;
  vch_asl: number | null;
  ash: AshPlumeData | null;
  ash_source: "description VONA";
  share_url: string | null;
}

export type NormalizedHistoryEvent =
  | NormalizedVarEvent
  | NormalizedVenEvent
  | NormalizedVonaEvent;

function toIsoUtc(raw: unknown): string {
  const s = asStr(raw).trim();
  if (!s) return new Date(0).toISOString();
  const normalized = s.includes("T") ? s : `${s.replace(" ", "T")}Z`;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? new Date(0).toISOString() : d.toISOString();
}

export function normalizeVar(
  raw: unknown,
  volcano: Pick<Volcano3dItem, "tz_offset" | "tz">,
): NormalizedVarEvent {
  const r = asRec(raw);
  const lap = asRec(r.laporan_terakhir);
  const gapi = asRec(r.gunung_api);
  const visual = asRec(lap.visual);
  const klim = asRec(lap.klimatologi);
  const gempa = asRec(lap.gempa);
  const share = asRec(r.share);

  const noticenumber = r.noticenumber ?? lap.noticenumber ?? "";
  const reportDate = asStr(lap.tanggal);
  const period = parseVarPeriod(
    noticenumber,
    reportDate,
    volcano.tz_offset,
    volcano.tz,
  );

  const statusNum = Number(gapi.status);
  const visualDesc = asStr(visual.deskripsi);
  const seismic = Array.isArray(gempa.deskripsi)
    ? gempa.deskripsi.filter((x): x is string => typeof x === "string")
    : [];

  return {
    type: "VAR",
    id: String(noticenumber),
    time_utc: period.end_utc,
    time_label: `Laporan ${period.hours} jam · periode ${period.label}`,
    report_date: reportDate,
    level_at_time: LEVEL_LABEL[statusNum] || null,
    author: asStr(lap.dibuat_oleh) || null,
    visual: visualDesc,
    visual_other: asStr(visual.lainnya),
    climatology: asStr(klim.deskripsi),
    seismic,
    rekomendasi: asStr(lap.rekomendasi),
    photo: httpsOnly(visual.foto),
    photo_kind: "Foto Visual",
    ash: ashFromIndonesian(visualDesc),
    ash_source: "deskripsi visual VAR",
    share_url: httpsOnly(share.url),
  };
}

export function normalizeVen(raw: unknown): NormalizedVenEvent {
  const v = asRec(raw);
  const desk = asRec(v.deskripsi);
  const share = asRec(v.share);
  const visualDesc = asStr(desk.visual);
  const localDt = asStr(v.local_datetime).slice(0, 16);
  const tz = asStr(v.time_zone);

  return {
    type: "VEN",
    id: String(v.id ?? v.uuid ?? ""),
    time_utc: toIsoUtc(v.iso_datetime),
    time_label: `${localDt} ${tz}`.trim(),
    level_at_time: asStr(v.tingkat_aktivitas) || null,
    author: asStr(v.pelapor) || null,
    visual: visualDesc,
    instrumental: asStr(desk.instrumental),
    rekomendasi: asStr(v.rekomendasi),
    photo: httpsOnly(v.foto),
    photo_kind: "Foto Letusan",
    ash: ashFromIndonesian(visualDesc),
    ash_source: "deskripsi visual VEN",
    share_url: httpsOnly(share.url ?? v.share_url),
  };
}

export function normalizeVona(
  raw: unknown,
  volcano: Pick<Volcano3dItem, "elevation" | "tz">,
): NormalizedVonaEvent {
  const v = asRec(raw);
  const share = asRec(v.share);
  const issued = asStr(v.issued).slice(0, 16);
  const vchSummit =
    v.vch_summit !== undefined && v.vch_summit !== null
      ? Number(v.vch_summit)
      : null;
  const vchAsl =
    v.vch_asl !== undefined && v.vch_asl !== null ? Number(v.vch_asl) : null;

  return {
    type: "VONA",
    id: String(v.uuid ?? v.noticenumber ?? ""),
    notice_number: asStr(v.noticenumber) || null,
    time_utc: toIsoUtc(v.issued_utc),
    time_label: `${issued} ${volcano.tz}`.trim(),
    aviation_color: asStr(v.cu_code) || null,
    previous_color: asStr(v.prev_code) || null,
    summary: asStr(v.vas),
    description: asStr(v.description),
    ash_note: asStr(v.vch_other),
    remarks: asStr(v.remarks),
    vch_summit:
      vchSummit !== null && Number.isFinite(vchSummit) ? vchSummit : null,
    vch_asl: vchAsl !== null && Number.isFinite(vchAsl) ? vchAsl : null,
    ash: ashFromVona(v, volcano.elevation),
    ash_source: "description VONA",
    share_url: httpsOnly(share.url ?? v.share_url),
  };
}

/**
 * Menangani perbedaan struktur paginator MAGMA:
 * - var/filter: Laravel flat paginator -> `body.total` di akar
 * - var/:code & lainnya: `{ data, meta: { total } }`
 */
export function totalOf(body: unknown): number {
  const rec = asRec(body);
  const meta = asRec(rec.meta);
  const dataLen = Array.isArray(rec.data) ? rec.data.length : 0;
  const total = Number(rec.total ?? meta.total ?? dataLen);
  return Number.isFinite(total) ? total : dataLen;
}

export interface NormalizedVisualCamera {
  id: string;
  station: string;
  sensor: string;
  captured_at: string | null;
  image: string | null;
}

export function normalizeVisualCamera(raw: unknown): NormalizedVisualCamera {
  const item = asRec(raw);
  const urls = Array.isArray(item.urls) ? item.urls : [];
  const firstUrl = urls.length > 0 ? urls[0] : item.url;

  return {
    id: String(item.id ?? ""),
    station: asStr(item.station || item.name),
    sensor: asStr(item.sensor || item.type),
    captured_at: asStr(item.captured_at || item.updated_at) || null,
    image: httpsOnly(firstUrl),
  };
}

export interface NormalizedHelicorderStation {
  scnl: string;
  station: string;
  channel: string;
  network: string;
  location: string;
  image: string | null;
}

export function normalizeHelicorderItem(
  raw: unknown,
): NormalizedHelicorderStation {
  const item = asRec(raw);
  const preview = asRec(item.preview);

  return {
    scnl: asStr(item.scnl),
    station: asStr(item.station),
    channel: asStr(item.channel),
    network: asStr(item.network),
    location: asStr(item.location),
    image: httpsOnly(preview.url ?? item.url),
  };
}

export function extractWorkspaceNames(workspaces: readonly unknown[]): string[] {
  const names: string[] = [];
  for (const ws of workspaces) {
    if (typeof ws === "string" && ws.trim()) {
      names.push(ws.trim());
    } else if (typeof ws === "object" && ws !== null) {
      const rec = ws as AnyRecord;
      const name = asStr(rec.name || rec.workspace || rec.id).trim();
      if (name) names.push(name);
    }
  }
  return names;
}
