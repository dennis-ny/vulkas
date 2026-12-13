import { expect, it } from "bun:test";
import { agencyLocation } from "./agency-location";

const report = {
  category: "VAR" as const,
  volcanoCode: "UJI",
  lat: null,
  lng: null,
  sourceRef: "ref",
  recommendationText: "Radius 3 km",
};
const entry = {
  code: "UJI",
  lat: -7,
  lng: 110,
  recommendations: [
    {
      source: "VAR",
      sourceRef: "ref",
      recommendation: "Radius 3 km",
      extractionStatus: "ok",
      extracted: { main_radius_km: 3 },
    },
  ],
};

it("memilih koordinat laporan atau pasangan lengkap dari katalog yang cocok", () => {
  expect(agencyLocation({ ...report, lat: -8, lng: 112 }, entry)).toMatchObject(
    { lat: -8, lng: 112, from_catalog: false },
  );
  expect(agencyLocation({ ...report, lat: -9 }, entry)).toMatchObject({
    lat: -7,
    lng: 110,
    from_catalog: true,
  });
  expect(agencyLocation(report, { ...entry, code: "LAIN" })).toBeNull();
  expect(
    agencyLocation(
      { ...report, category: "GEMPA_BUMI", lat: 0, lng: 0 },
      entry,
    ),
  ).toBeNull();
});

it("membatasi radius pada laporan yang sama", () => {
  expect(agencyLocation(report, entry)?.radius_km).toBe(3);
  expect(
    agencyLocation({ ...report, sourceRef: "lama" }, entry)?.radius_km,
  ).toBeNull();
  expect(
    agencyLocation({ ...report, recommendationText: "berubah" }, entry)
      ?.radius_km,
  ).toBeNull();
  expect(
    agencyLocation({ ...report, category: "VEN" }, entry)?.radius_km,
  ).toBeNull();
});
