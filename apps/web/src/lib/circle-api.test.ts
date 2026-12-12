import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  buildCircleBanners,
  buildWaitingWhatsappUrl,
  composeNickname,
  extractInviteCodeFromUrl,
  formatMemberAgeId,
  formatSafetyStatusLine,
  GEOHAZARD_GLOSSARY,
  mapJoinError,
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
});
