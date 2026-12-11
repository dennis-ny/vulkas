import { z } from "zod";
import { CIRCLE_CODE_RE, normalizeCircleCode } from "./circle";

export const INDONESIA_BOUNDS = {
  minLat: -11.5,
  maxLat: 6.5,
  minLng: 94.5,
  maxLng: 141.5,
} as const;

export const COORD_RE = /^-?\d{1,3}(\.\d{1,10})?$/;
export const CODE_RE = /^[A-Z0-9]{2,6}$/;
export const VOLCANO_CODE_RE = CODE_RE;
export const SCNL_RE = /^[A-Za-z0-9_.-]{3,40}$/;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const WMS_LAYER_RE = /^[A-Za-z0-9_-]{2,40}:[A-Za-z0-9_.-]{1,80}$/;
export const NICKNAME_RE = /^[\p{L}\p{N} .'\-–]+$/u;

export const indonesiaLatSchema = z
  .number({
    required_error: "Latitude wajib diisi",
    invalid_type_error: "Latitude harus berupa angka",
  })
  .finite("Latitude harus berupa angka finite")
  .min(
    INDONESIA_BOUNDS.minLat,
    "Koordinat di luar rentang Indonesia (lat -11.5..6.5, lng 94.5..141.5)",
  )
  .max(
    INDONESIA_BOUNDS.maxLat,
    "Koordinat di luar rentang Indonesia (lat -11.5..6.5, lng 94.5..141.5)",
  );

export const indonesiaLngSchema = z
  .number({
    required_error: "Longitude wajib diisi",
    invalid_type_error: "Longitude harus berupa angka",
  })
  .finite("Longitude harus berupa angka finite")
  .min(
    INDONESIA_BOUNDS.minLng,
    "Koordinat di luar rentang Indonesia (lat -11.5..6.5, lng 94.5..141.5)",
  )
  .max(
    INDONESIA_BOUNDS.maxLng,
    "Koordinat di luar rentang Indonesia (lat -11.5..6.5, lng 94.5..141.5)",
  );

export const indonesiaCoordSchema = z
  .object({
    lat: indonesiaLatSchema,
    lng: indonesiaLngSchema,
  })
  .strict();

export type IndonesiaCoord = z.infer<typeof indonesiaCoordSchema>;

const decimalCoordStringSchema = z
  .string()
  .trim()
  .regex(COORD_RE, "lat dan lng harus berupa angka desimal")
  .transform((val) => Number(val));

export const indonesiaCoordQuerySchema = z
  .object({
    lat: decimalCoordStringSchema.pipe(indonesiaLatSchema),
    lng: decimalCoordStringSchema.pipe(indonesiaLngSchema),
  })
  .strict();

export const volcanoCodeSchema = z
  .string()
  .regex(
    VOLCANO_CODE_RE,
    "Parameter code harus 2–6 huruf kapital/angka (kode PVMBG)",
  );

export const scnlSchema = z
  .string()
  .regex(SCNL_RE, "Parameter scnl tidak valid");

export const isoDateSchema = z
  .string()
  .regex(DATE_RE, "Tanggal harus berformat YYYY-MM-DD");

export const wmsLayerSchema = z
  .string()
  .regex(WMS_LAYER_RE, "Nama layer WMS harus berformat workspace:layer_name");

export const circleCodeSchema = z
  .string()
  .transform((raw) => normalizeCircleCode(raw))
  .refine((code) => CIRCLE_CODE_RE.test(code), {
    message: "Kode lingkar harus 6 karakter valid (tanpa I, O, 0, 1)",
  });

export const nicknameSchema = z
  .string()
  .trim()
  .min(1, "Nama panggilan wajib diisi")
  .max(20, "Nama panggilan maksimal 20 karakter")
  .regex(NICKNAME_RE, "Nama panggilan mengandung karakter yang tidak diizinkan");

export const circleNameSchema = z
  .string()
  .trim()
  .min(1, "Nama lingkar wajib diisi")
  .max(40, "Nama lingkar maksimal 40 karakter")
  .regex(NICKNAME_RE, "Nama lingkar mengandung karakter yang tidak diizinkan");

export const pinLabelSchema = z
  .string()
  .trim()
  .min(1, "Label titik tetap wajib diisi")
  .max(30, "Label titik tetap maksimal 30 karakter");

export const accuracyMSchema = z
  .number()
  .finite()
  .min(0, "Akurasi GPS tidak boleh negatif")
  .max(5000, "Akurasi GPS maksimal 5000 meter");

// ─── Shared Domain Enums (selaras dengan unified_database_schema.md) ────────

export const vulnerabilityCategorySchema = z.enum([
  "general",
  "elderly",
  "disability",
  "pregnant",
]);
export type VulnerabilityCategory = z.infer<typeof vulnerabilityCategorySchema>;

export const safetyStatusSchema = z.enum(["safe", "evacuating", "need_help"]);
export type SafetyStatus = z.infer<typeof safetyStatusSchema>;

export const emergencyReportedStatusSchema = safetyStatusSchema;
export type EmergencyReportedStatus = SafetyStatus;

export const emergencyMobilityStateSchema = z.enum([
  "stationary",
  "moving_away",
  "auto_exited_zone",
]);
export type EmergencyMobilityState = z.infer<typeof emergencyMobilityStateSchema>;

export const circleMemberRoleSchema = z.enum(["admin", "member"]);
export type CircleMemberRole = z.infer<typeof circleMemberRoleSchema>;

export const joinRequestTypeSchema = z.enum(["new", "device_change"]);
export type JoinRequestType = z.infer<typeof joinRequestTypeSchema>;

export const joinRequestStatusSchema = z.enum([
  "pending",
  "approved",
  "rejected",
  "expired",
]);
export type JoinRequestStatus = z.infer<typeof joinRequestStatusSchema>;

export const locationSourceSchema = z.enum(["gps", "pin", "with_member"]);
export type LocationSource = z.infer<typeof locationSourceSchema>;

export const volcanoLevelSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);
export type VolcanoLevel = z.infer<typeof volcanoLevelSchema>;

export const VOLCANO_LEVEL_LABELS: Readonly<Record<VolcanoLevel, string>> = {
  1: "Level I (Normal)",
  2: "Level II (Waspada)",
  3: "Level III (Siaga)",
  4: "Level IV (Awas)",
};

export const dataModeSchema = z.enum(["LIVE API", "SNAPSHOT LOKAL"]);
export type DataMode = z.infer<typeof dataModeSchema>;

export const sourcesSchema = z.object({
  provider: z.literal("MAGMA Indonesia, PVMBG"),
  mode: dataModeSchema,
  updated_at: z.string(),
  stale: z.boolean(),
  stale_sources: z.array(z.string()),
  disclaimer: z.string(),
});
export type SourcesMetadata = z.infer<typeof sourcesSchema>;
