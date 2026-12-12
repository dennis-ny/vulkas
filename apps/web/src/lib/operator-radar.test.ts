import { describe, expect, it } from "bun:test";
import {
  DEFAULT_OPERATOR_FILTERS,
  filterOperatorPins,
  formatDrillCountdown,
  formatPinMobilitySummary,
  mergeVolcanoSelectorList,
  type OperatorOverviewVolcanoDto,
  type OperatorRadarPinDto,
  parseOperatorSseEvent,
  VULNERABILITY_COLOR_MAP,
} from "./operator-radar";
import type { Volcano3dItem } from "./volcano3d-api";

function makePin(
  overrides: Partial<OperatorRadarPinDto> & {
    public_tag: string;
    effective_bucket?: OperatorRadarPinDto["emergency"]["effective_bucket"];
    reported_status?: OperatorRadarPinDto["emergency"]["reported_status"];
    mobility_state?: OperatorRadarPinDto["emergency"]["mobility_state"];
    displacement_m?: number;
  },
): OperatorRadarPinDto {
  const {
    effective_bucket = "need_help_active",
    reported_status = "need_help",
    mobility_state = "stationary",
    displacement_m = 0,
    ...rest
  } = overrides;

  return {
    vulnerability: "general",
    lat: -8.12,
    lng: 112.95,
    accuracy_m: 15,
    distance_km: 3.8,
    bearing_deg: 135,
    sector_name: "tenggara",
    inside_primary_zone: true,
    in_sector_warning: true,
    krb_level: "KRB III",
    landslide_class: "Tinggi",
    freshness: "live",
    location_age_sec: 45,
    location_updated_at: "2026-12-12T10:00:00.000Z",
    ...rest,
    emergency: {
      reported_status,
      mobility_state,
      displacement_m,
      effective_bucket,
      reported_at: "2026-12-12T09:55:00.000Z",
    },
  };
}

describe("RADAR-08: Helper Dashboard Operator, Filter Pin, & SSE Parser", () => {
  it("menetapkan 4 warna kategori kerentanan baku sesuai DESIGN.md", () => {
    expect(VULNERABILITY_COLOR_MAP.general.color).toBe("#303CEC");
    expect(VULNERABILITY_COLOR_MAP.elderly.color).toBe("#F65A4B");
    expect(VULNERABILITY_COLOR_MAP.disability.color).toBe("#F2994A");
    expect(VULNERABILITY_COLOR_MAP.pregnant.color).toBe("#8B5CF6");
  });

  it("menggabungkan overview & katalog gunung dan mengurutkan Drill aktif -> Level IV -> I", () => {
    const overview: OperatorOverviewVolcanoDto[] = [
      {
        code: "MER",
        name: "Merapi",
        regency: "Sleman",
        province: "DIY",
        lat: -7.54,
        lng: 110.44,
        official_status_level: 3,
        official_status_label: "Level III (Siaga)",
        status_since: "2026-07-10",
        has_ven_24h: false,
        privacy_locked: false,
        is_critical: true,
        active_drill: null,
        total_devices_24h: 12,
        vulnerable_count_24h: 4,
      },
      {
        code: "SMR",
        name: "Semeru",
        regency: "Lumajang",
        province: "Jawa Timur",
        lat: -8.108,
        lng: 112.922,
        official_status_level: 2,
        official_status_label: "Level II (Waspada)",
        status_since: "2026-07-14",
        has_ven_24h: false,
        privacy_locked: false,
        is_critical: true,
        active_drill: {
          id: "drill-1",
          incident_ref: "DRILL-drill-1",
          is_drill: true,
          banner_text: "SIMULASI LATIHAN EVAKUASI — BUKAN KEJADIAN NYATA",
          started_at: "2026-12-12T10:00:00.000Z",
          expires_at: "2026-12-12T10:10:00.000Z",
          triggered_by: "op-1",
          triggered_by_name: "Budi",
        },
        total_devices_24h: 48,
        vulnerable_count_24h: 19,
      },
    ];

    const catalog3d: Volcano3dItem[] = [
      {
        code: "AWU",
        name: "Awu",
        regency: "Kep. Sangihe",
        province: "Sulawesi Utara",
        elevation: 1320,
        lat: 3.68,
        lng: 125.45,
        level: 4,
        level_label: "Level IV (Awas)",
        since_date: "2026-07-15",
        tz_offset: 8,
        tz: "WITA",
        has_vona: false,
      },
      {
        code: "SMR",
        name: "Semeru",
        regency: "Lumajang",
        province: "Jawa Timur",
        elevation: 3676,
        lat: -8.108,
        lng: 112.922,
        level: 2,
        level_label: "Level II (Waspada)",
        since_date: "2026-07-14",
        tz_offset: 7,
        tz: "WIB",
        has_vona: false,
      },
    ];

    const merged = mergeVolcanoSelectorList(overview, catalog3d);
    expect(merged.map((v) => v.code)).toEqual(["SMR", "AWU", "MER"]);
  });

  it("menyaring & mengurutkan pin berdasarkan kerentanan, status, zona, dan kesegaran", () => {
    const pins: OperatorRadarPinDto[] = [
      makePin({
        public_tag: "SAFE",
        vulnerability: "general",
        effective_bucket: "safe_or_exited",
        reported_status: "safe",
        inside_primary_zone: false,
        in_sector_warning: false,
        distance_km: 6.2,
      }),
      makePin({
        public_tag: "MOVE",
        vulnerability: "pregnant",
        effective_bucket: "moving_or_evacuating",
        reported_status: "need_help",
        mobility_state: "moving_away",
        displacement_m: 650,
        inside_primary_zone: true,
        distance_km: 4.5,
      }),
      makePin({
        public_tag: "STALE",
        vulnerability: "disability",
        effective_bucket: "need_help_stale",
        reported_status: "need_help",
        mobility_state: "stationary",
        freshness: "stale",
        inside_primary_zone: true,
        distance_km: 4.1,
      }),
      makePin({
        public_tag: "A4F2",
        vulnerability: "elderly",
        effective_bucket: "need_help_active",
        reported_status: "need_help",
        mobility_state: "stationary",
        freshness: "live",
        inside_primary_zone: true,
        distance_km: 3.8,
      }),
    ];

    const allSorted = filterOperatorPins(pins, DEFAULT_OPERATOR_FILTERS);
    expect(allSorted.map((p) => p.public_tag)).toEqual([
      "A4F2",
      "STALE",
      "MOVE",
      "SAFE",
    ]);

    const needHelpLive = filterOperatorPins(pins, {
      ...DEFAULT_OPERATOR_FILTERS,
      status: "need_help_diam",
      freshness: "live",
    });
    expect(needHelpLive.map((p) => p.public_tag)).toEqual(["A4F2"]);

    const insideOnly = filterOperatorPins(pins, {
      ...DEFAULT_OPERATOR_FILTERS,
      insideDangerOnly: true,
    });
    expect(insideOnly.map((p) => p.public_tag)).toEqual([
      "A4F2",
      "STALE",
      "MOVE",
    ]);
  });

  it("memformat hitung mundur drill, ringkasan mobilitas R-02, dan parser SSE operator", () => {
    const nowMs = Date.parse("2026-12-12T10:01:18.000Z");
    expect(formatDrillCountdown("2026-12-12T10:10:00.000Z", nowMs)).toBe(
      "08:42",
    );
    expect(formatDrillCountdown("2026-12-12T09:59:00.000Z", nowMs)).toBe(
      "00:00",
    );

    const movingPin = makePin({
      public_tag: "C91B",
      effective_bucket: "moving_or_evacuating",
      reported_status: "need_help",
      mobility_state: "moving_away",
      displacement_m: 650,
    });
    expect(formatPinMobilitySummary(movingPin, 5, nowMs)).toContain(
      "bergerak 650 m menjauh dari kawah",
    );

    const exitedPin = makePin({
      public_tag: "E204",
      effective_bucket: "safe_or_exited",
      reported_status: "need_help",
      mobility_state: "auto_exited_zone",
    });
    expect(formatPinMobilitySummary(exitedPin, 5, nowMs)).toContain(
      "sudah keluar radius larangan 5 km via GPS",
    );

    expect(
      parseOperatorSseEvent(
        "pin_updated",
        JSON.stringify({ volcanoCode: "smr", reason: "emergency_response" }),
      ),
    ).toEqual({
      kind: "pin_updated",
      volcanoCode: "SMR",
      reason: "emergency_response",
    });

    expect(
      parseOperatorSseEvent(
        "drill_changed",
        JSON.stringify({ action: "started", volcano_code: "SMR" }),
      ),
    ).toEqual({
      kind: "drill_changed",
      action: "started",
      volcanoCode: "SMR",
    });

    expect(parseOperatorSseEvent("pin_updated", "{bad")).toBeNull();
  });
});
