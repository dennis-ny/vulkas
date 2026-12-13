import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  buildCircleBanners,
  buildWaitingWhatsappUrl,
  type CircleStateResponse,
  composeFixedPinLabel,
  composeNickname,
  extractInviteCodeFromUrl,
  FIXED_PIN_LABEL_PRESETS,
  formatClockHHmm,
  formatDateId,
  formatMemberAgeId,
  formatSafetyStatusLine,
  GEOHAZARD_GLOSSARY,
  isLastAdminWithOtherMembers,
  isSelfDeviceChangeRequest,
  MAX_CIRCLE_FIXED_PINS,
  mapJoinError,
  shouldShowEmergencyReportPrompt,
} from "./circle-api";

describe("CIRCLE-04: Helper alur masuk Lingkar Keluarga & audit bebas istilah akun/login/password", () => {
  it("mengekstrak kode dari /j/K7Q2XM secara otomatis menjadi K7Q-2XM", () => {
    expect(extractInviteCodeFromUrl("/j/K7Q2XM")).toBe("K7Q-2XM");
    expect(extractInviteCodeFromUrl("/j/k7q-2xm")).toBe("K7Q-2XM");
    expect(extractInviteCodeFromUrl("/join", "?code=k7q2xm")).toBe("K7Q-2XM");
    expect(extractInviteCodeFromUrl("/")).toBe("");
  });

  it("membentuk nama panggilan dari chip siap ketuk (Ayah/Ibu/Anak/Lainnya)", () => {
    expect(composeNickname("Ayah", "")).toBe("Ayah");
    expect(composeNickname("Ibu", "")).toBe("Ibu");
    expect(composeNickname("Anak", "")).toBeNull();
    expect(composeNickname("Anak", " Rina ")).toBe("Anak – Rina");
    expect(composeNickname("Lainnya", "")).toBeNull();
    expect(composeNickname("Lainnya", "Pakde Budi")).toBe("Pakde Budi");
  });

  it("membentuk tautan WhatsApp verifikasi & pesan error inline ramah", () => {
    const wa = buildWaitingWhatsappUrl("47");
    expect(wa).toStartWith("https://wa.me/?text=");
    expect(decodeURIComponent(wa)).toContain("kode saya 47");

    const taken = mapJoinError("NAME_TAKEN", undefined, "Ayah");
    expect(taken.suggestType).toBe("device_change");
    expect(taken.message).toContain("sudah ada di lingkar ini");

    const notFound = mapJoinError("NAME_NOT_FOUND", undefined, "Bapak");
    expect(notFound.suggestType).toBe("new");
    expect(notFound.message).toContain("tidak ada di lingkar ini");

    expect(mapJoinError("CIRCLE_FULL", undefined, "Ibu").message).toBe(
      "Lingkar ini sudah penuh.",
    );
  });

  it("AC: seluruh komponen UI Lingkar Keluarga bebas istilah 'akun', 'login', dan 'password'", () => {
    const webRoot = resolve(import.meta.dir, "..");
    const files = [
      resolve(webRoot, "components/circle/NicknamePresetPicker.tsx"),
      resolve(webRoot, "components/circle/CircleOnboardingScreens.tsx"),
      resolve(webRoot, "components/circle/CircleJoinAndWaitingScreens.tsx"),
      resolve(webRoot, "components/circle/CircleMapCanvas.tsx"),
      resolve(webRoot, "components/circle/CircleMainMapScreen.tsx"),
      resolve(webRoot, "components/circle/CircleDetailAndSimScreens.tsx"),
      resolve(webRoot, "components/circle/CircleCheckinAndStatusScreens.tsx"),
      resolve(webRoot, "components/circle/CircleFixedPinsAndShareScreens.tsx"),
      resolve(webRoot, "components/circle/CircleManagerScreens.tsx"),
      resolve(webRoot, "components/circle/CircleTabApp.tsx"),
      resolve(webRoot, "pages/join.astro"),
    ];

    const forbidden = [/\bakun\b/i, /\blogin\b/i, /\bpassword\b/i];

    for (const file of files) {
      const content = readFileSync(file, "utf8");
      // Hapus komentar kode (/* ... */ dan // ...) agar hanya mengaudit teks/UI kode
      const stripped = content
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*/g, "");
      for (const pattern of forbidden) {
        expect(pattern.test(stripped)).toBe(false);
      }
    }
  });

  it("CIRCLE-05: mengurutkan banner S-07 prioritas 1..6, memuat glosarium, & menjaga kata 'Aman' hanya dari laporan manusia", () => {
    const banners = buildCircleBanners({
      emergencyActive: true,
      emergencyVolcanoName: "Semeru",
      offline: true,
      lastSavedTimeStr: "10.40",
      locationDenied: true,
      pendingCount: 2,
      isAdmin: true,
      needsSecondAdminHint: true,
      showInstallHint: true,
    });
    expect(banners.map((b) => b.priority)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(banners[0]!.text).toContain("G. Semeru");
    expect(banners[3]!.text).toContain("2 permintaan");

    // Non-admin tidak melihat banner prioritas 4 & 5
    const memberBanners = buildCircleBanners({
      emergencyActive: false,
      offline: false,
      locationDenied: false,
      pendingCount: 2,
      isAdmin: false,
      needsSecondAdminHint: true,
      showInstallHint: false,
    });
    expect(memberBanners).toEqual([]);

    expect(formatMemberAgeId(30_000)).toBe("baru saja");
    expect(formatMemberAgeId(12 * 60_000)).toBe("12 menit lalu");
    expect(formatMemberAgeId(2 * 24 * 60 * 60_000)).toBe("2 hari lalu");

    // Laporan manusia dengan kata "Aman" selalu disertai pelapor & jam
    const humanSafe = formatSafetyStatusLine({
      status: "safe",
      label: "Aman",
      reported_by_id: "m-1",
      reported_by_nickname: "Ibu",
      created_at: "2026-12-12T03:40:00.000Z",
    });
    expect(humanSafe).toContain("Aman — dilaporkan Ibu,");

    // Glosarium memuat KRB, Awan Panas, dan Lahar
    const keys = GEOHAZARD_GLOSSARY.map((g) => g.key);
    expect(keys).toContain("krb");
    expect(keys).toContain("awan_panas");
    expect(keys).toContain("lahar");

    // AC: Layar peta (CircleMapCanvas & CircleMainMapScreen) tidak memuat kata "Aman" hardcoded
    const webRoot = resolve(import.meta.dir, "..");
    for (const rel of [
      "components/circle/CircleMapCanvas.tsx",
      "components/circle/CircleMainMapScreen.tsx",
    ]) {
      const stripped = readFileSync(resolve(webRoot, rel), "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*/g, "");
      expect(/\baman\b/i.test(stripped)).toBe(false);
    }
  });

  it("CIRCLE-06: memicu S-18 otomatis saat Mode Darurat aktif & belum melapor, serta format jam check-in", () => {
    const baseState = (overrides?: {
      active?: boolean;
      until?: string | null;
      reportedAt?: string | null;
    }): CircleStateResponse => ({
      me: { id: "m-1", nickname: "Ibu", role: "member" },
      circle: {
        id: "c-1",
        name: "Keluarga Lumajang",
        member_count: 2,
        admin_count: 1,
        needs_second_admin_hint: false,
      },
      emergency: {
        active: overrides?.active ?? true,
        volcano_code: "SMR",
        volcano_name: "Semeru",
        reason: "Status naik ke Level IV (Awas)",
        until:
          overrides?.until !== undefined
            ? overrides.until
            : "2026-12-19T12:00:00.000Z",
      },
      members: [
        {
          id: "m-1",
          nickname: "Ibu",
          role: "member",
          location: null,
          risk_profile: null,
          safety_status: overrides?.reportedAt
            ? {
                status: "safe",
                label: "Aman",
                reported_by_id: "m-1",
                reported_by_nickname: "Ibu",
                created_at: overrides.reportedAt,
              }
            : null,
        },
      ],
      fixed_pins: [],
      sources: {
        provider: "MAGMA Indonesia, PVMBG",
        mode: "SNAPSHOT LOKAL",
        updated_at: "2026-12-12T12:00:00.000Z",
        stale: false,
        stale_sources: [],
        disclaimer: "Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG",
      },
    });

    // Mode darurat nonaktif -> tidak muncul
    expect(
      shouldShowEmergencyReportPrompt(baseState({ active: false, until: null })),
    ).toBe(false);

    // Mode darurat aktif & belum melapor -> muncul otomatis
    expect(shouldShowEmergencyReportPrompt(baseState())).toBe(true);

    // Sudah menekan "Nanti" untuk siklus darurat yang sama -> tidak muncul lagi
    expect(
      shouldShowEmergencyReportPrompt(
        baseState(),
        "2026-12-19T12:00:00.000Z",
      ),
    ).toBe(false);

    // Sudah melapor setelah mode darurat dimulai (until - 7 hari = 2026-12-12T12:00Z) -> tidak muncul
    expect(
      shouldShowEmergencyReportPrompt(
        baseState({ reportedAt: "2026-12-12T12:05:00.000Z" }),
      ),
    ).toBe(false);

    // Laporan lama sebelum mode darurat dimulai -> tetap muncul agar lapor ulang
    expect(
      shouldShowEmergencyReportPrompt(
        baseState({ reportedAt: "2026-12-10T08:00:00.000Z" }),
      ),
    ).toBe(true);

    // Format jam check-in HH.mm
    expect(formatClockHHmm(new Date(2026, 11, 12, 9, 5))).toBe("09.05");
  });

  it("CIRCLE-07: menyusun label titik tetap siap pakai, menegakkan batas 10 titik, & pratinjau risiko S-13 sebelum simpan", () => {
    expect(MAX_CIRCLE_FIXED_PINS).toBe(10);
    expect(FIXED_PIN_LABEL_PRESETS).toEqual([
      "Rumah",
      "Ladang",
      "Sekolah",
      "Kebun",
      "Lainnya",
    ]);

    expect(composeFixedPinLabel("Rumah", "")).toBe("Rumah");
    expect(composeFixedPinLabel("Ladang", " Utara ")).toBe("Ladang – Utara");
    expect(composeFixedPinLabel("Lainnya", "")).toBeNull();
    expect(composeFixedPinLabel("Lainnya", "  Posko Desa  ")).toBe(
      "Posko Desa",
    );
    expect(
      composeFixedPinLabel("Sekolah", "SD Negeri 01 Pronojiwo Lumajang")!
        .length,
    ).toBeLessThanOrEqual(30);
    expect(formatDateId("2026-07-15")).toContain("15");
    expect(formatDateId("2026-07-15")).toContain("2026");

    const webRoot = resolve(import.meta.dir, "..");
    const fixedPinsSrc = readFileSync(
      resolve(webRoot, "components/circle/CircleFixedPinsAndShareScreens.tsx"),
      "utf8",
    );
    // AC: S-13 langsung memuat pratinjau risiko titik saat peta diketuk sebelum tombol Simpan ditekan
    expect(fixedPinsSrc).toContain("fetchPublicRisk");
    expect(fixedPinsSrc).toContain("pin-risk-preview");
    expect(fixedPinsSrc).toContain("onMapClick={loadPointRiskPreview}");
    // S-16: tombol Kirim ke WhatsApp & Salin Teks tanpa vonis sistem "Zona Aman"/"Zona Merah"
    expect(fixedPinsSrc).toContain("Kirim ke WhatsApp");
    expect(fixedPinsSrc).toContain("Salin Teks");
    expect(/zona\s+(aman|merah)/i.test(fixedPinsSrc)).toBe(false);
  });

  it("CIRCLE-08: mencegah pengelola menyetujui pindah HP diri sendiri & melindungi pengelola terakhir (R-LAST-ADMIN)", () => {
    expect(
      isSelfDeviceChangeRequest(
        { type: "device_change", nickname: "Ayah" },
        " ayah ",
      ),
    ).toBe(true);
    expect(
      isSelfDeviceChangeRequest(
        { type: "new", nickname: "Ayah" },
        "Ayah",
      ),
    ).toBe(false);
    expect(
      isSelfDeviceChangeRequest(
        { type: "device_change", nickname: "Ibu" },
        "Ayah",
      ),
    ).toBe(false);

    // 1 pengelola + 1 anggota biasa -> diblokir keluar
    expect(
      isLastAdminWithOtherMembers({
        me: { id: "m-1", nickname: "Ayah", role: "admin" },
        members: [
          {
            id: "m-1",
            nickname: "Ayah",
            role: "admin",
            is_me: true,
            last_seen_at: "2026-12-12T00:00:00.000Z",
            location: null,
            safety_status: null,
            risk_profile: null,
          },
          {
            id: "m-2",
            nickname: "Ibu",
            role: "member",
            is_me: false,
            last_seen_at: "2026-12-12T00:00:00.000Z",
            location: null,
            safety_status: null,
            risk_profile: null,
          },
        ],
      }),
    ).toBe(true);

    // Sudah ada 2 pengelola -> boleh keluar
    expect(
      isLastAdminWithOtherMembers({
        me: { id: "m-1", nickname: "Ayah", role: "admin" },
        members: [
          {
            id: "m-1",
            nickname: "Ayah",
            role: "admin",
            is_me: true,
            last_seen_at: "2026-12-12T00:00:00.000Z",
            location: null,
            safety_status: null,
            risk_profile: null,
          },
          {
            id: "m-2",
            nickname: "Ibu",
            role: "admin",
            is_me: false,
            last_seen_at: "2026-12-12T00:00:00.000Z",
            location: null,
            safety_status: null,
            risk_profile: null,
          },
        ],
      }),
    ).toBe(false);

    const webRoot = resolve(import.meta.dir, "..");
    const managerSrc = readFileSync(
      resolve(webRoot, "components/circle/CircleManagerScreens.tsx"),
      "utf8",
    );
    expect(managerSrc).toContain("Minta pengelola lain menyetujui.");
    expect(managerSrc).toContain("Tunjuk pengelola lain dulu sebelum keluar.");
    expect(managerSrc).toContain("Kode lama tidak bisa dipakai lagi.");
    expect(managerSrc).toContain("Konfirmasi Akhir Pembubaran Lingkar");
  });
});
