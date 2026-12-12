import { describe, expect, test } from "bun:test";
import type { OperatorRadarPinDto } from "./operator-radar";
import {
  classifyCitizenCompliance,
  getNearbyVillagesForVolcano,
  summarizeCitizenCompliance,
} from "./operator-villages";

function makePin(
  overrides: Partial<OperatorRadarPinDto> & {
    emergency?: Partial<OperatorRadarPinDto["emergency"]>;
  },
): OperatorRadarPinDto {
  return {
    public_tag: "A1B2",
    vulnerability: "general",
    lat: -8.14,
    lng: 112.95,
    accuracy_m: 12,
    distance_km: 3.5,
    bearing_deg: 135,
    sector_name: "tenggara",
    inside_primary_zone: true,
    in_sector_warning: true,
    location_updated_at: new Date().toISOString(),
    minutes_since_update: 1,
    freshness: "live",
    emergency: {
      reported_status: "need_help",
      reported_at: new Date().toISOString(),
      mobility_state: "stationary",
      displacement_m: 15,
      reconfirmed_at: null,
      effective_bucket: "need_help_active",
      ...overrides.emergency,
    },
    ...overrides,
  };
}

describe("PLUS-01 operator-villages & compliance classifier", () => {
  test("getNearbyVillagesForVolcano menghitung jarak, arah, & keterpaparan sektor untuk G. Semeru", () => {
    const list = getNearbyVillagesForVolcano({
      code: "SMR",
      name: "Semeru",
      lat: -8.108,
      lng: 112.922,
      official_status_level: 3,
      official_status_label: "Level III (Siaga)",
      status_since: "2026-07-15",
      regency: "Lumajang",
      province: "Jawa Timur",
      primary_radius_km: 5,
      max_extent_km: 17,
      zones: [
        {
          type: "sector",
          radius_km: 17,
          directions: ["tenggara"],
          arcs: [{ from: 112.5, to: 157.5 }],
        },
      ],
      recommendation_text: null,
    });

    expect(list.length).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < list.length; i++) {
      expect(list[i - 1]!.distanceKm).toBeLessThanOrEqual(list[i]!.distanceKm);
    }
    const supiturang = list.find((v) => v.name === "Supiturang");
    expect(supiturang).toBeDefined();
    expect(supiturang!.inSector).toBe(true);
    expect(supiturang!.distanceKm).toBeGreaterThan(5);
    expect(supiturang!.distanceKm).toBeLessThan(17);
  });

  test("classifyCitizenCompliance & summarizeCitizenCompliance membedakan diam di zona vs bergerak mengungsi", () => {
    const staying = makePin({
      public_tag: "ST01",
      inside_primary_zone: true,
      emergency: {
        mobility_state: "stationary",
        effective_bucket: "need_help_active",
      },
    });
    const moving = makePin({
      public_tag: "MV01",
      inside_primary_zone: true,
      emergency: {
        mobility_state: "moving_away",
        effective_bucket: "moving_or_evacuating",
      },
    });
    const exited = makePin({
      public_tag: "EX01",
      inside_primary_zone: false,
      emergency: {
        mobility_state: "auto_exited_zone",
        effective_bucket: "safe_or_exited",
      },
    });

    expect(classifyCitizenCompliance(staying)).toBe("staying_in_zone");
    expect(classifyCitizenCompliance(moving)).toBe("evacuating_out");
    expect(classifyCitizenCompliance(exited)).toBe("evacuating_out");

    expect(summarizeCitizenCompliance([staying, moving, exited])).toEqual({
      stayingInZone: 1,
      evacuatingOut: 2,
    });
  });
});
