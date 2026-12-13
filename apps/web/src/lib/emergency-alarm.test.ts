import { describe, expect, it } from "bun:test";
import type { ActiveEmergencyDto } from "./citizen-api";
import { resolvePersistentNotificationPlan } from "./pwa";
import {
  determineReconfirmPrompt,
  formatDrillBannerText,
  parseCitizenEmergencyAlertEvent,
  parseCitizenEmergencyClearedEvent,
  shouldShowFullScreenAlarm,
  STALE_SIGNAL_THRESHOLD_MS,
  startEmergencySiren,
  startEmergencyVibration,
  startEmergencyWakeLock,
} from "./emergency-alarm";

const BASE_DRILL_EMERGENCY: ActiveEmergencyDto = {
  incident_ref: "DRILL-drill-1",
  is_drill: true,
  drill_id: "drill-1",
  drill_expires_at: "2026-12-12T11:00:00.000Z",
  volcano: {
    code: "SMR",
    name: "Semeru",
    status_level: 3,
    status_label: "Level III (Siaga)",
  },
  my_state: null,
  prompt_reconfirm: null,
};

describe("RADAR-07: Alarm darurat W-03, SSE parser, & konfirmasi anti-basi W-04", () => {
  it("memformat pita simulasi latihan wajib beserta status resmi gunung asli", () => {
    const text = formatDrillBannerText("Semeru", "Level III (Siaga)");
    expect(text).toContain("SIMULASI LATIHAN EVAKUASI — BUKAN KEJADIAN NYATA");
    expect(text).toContain("Semeru");
    expect(text).toContain("Level III (Siaga)");
  });

  it("membuka W-03 hanya ketika ada insiden aktif dan belum dikonfirmasi", () => {
    expect(shouldShowFullScreenAlarm(null)).toBe(false);
    expect(shouldShowFullScreenAlarm(BASE_DRILL_EMERGENCY)).toBe(true);
    expect(
      shouldShowFullScreenAlarm({
        ...BASE_DRILL_EMERGENCY,
        my_state: {
          reported_status: "need_help",
          mobility_state: "stationary",
          displacement_m: 0,
          reported_at: "2026-12-12T10:00:00.000Z",
        },
      }),
    ).toBe(false);
  });

  it("mem-parse event SSE emergency_alert & emergency_cleared dengan aman", () => {
    const rawAlert = JSON.stringify({
      type: "emergency_alert",
      volcano_code: "smr",
      volcano_name: "Semeru",
      incident_ref: "DRILL-drill-2",
      drill_id: "drill-2",
      is_drill: true,
      official_status_level: 3,
      official_status_label: "Level III (Siaga)",
      expires_at: "2026-12-12T11:10:00.000Z",
    });

    const parsed = parseCitizenEmergencyAlertEvent(rawAlert, BASE_DRILL_EMERGENCY);
    expect(parsed).not.toBeNull();
    expect(parsed!.volcano.code).toBe("SMR");
    expect(parsed!.is_drill).toBe(true);
    expect(parsed!.volcano.status_level).toBe(3);
    expect(parsed!.my_state).toBeNull();

    // Insiden yang sama mempertahankan my_state yang sudah terkonfirmasi
    const confirmedPrev: ActiveEmergencyDto = {
      ...parsed!,
      my_state: {
        reported_status: "evacuating",
        mobility_state: "stationary",
        displacement_m: 0,
        reported_at: "2026-12-12T10:05:00.000Z",
      },
    };
    const reAlert = parseCitizenEmergencyAlertEvent(rawAlert, confirmedPrev);
    expect(reAlert!.my_state?.reported_status).toBe("evacuating");

    // Payload rusak mengembalikan null tanpa exception
    expect(parseCitizenEmergencyAlertEvent("{invalid-json")).toBeNull();
    expect(parseCitizenEmergencyAlertEvent(JSON.stringify({ foo: "bar" }))).toBeNull();

    const rawCleared = JSON.stringify({
      type: "emergency_cleared",
      volcano_code: "smr",
      incident_ref: "DRILL-drill-2",
      is_drill: true,
    });
    const cleared = parseCitizenEmergencyClearedEvent(rawCleared);
    expect(cleared).toEqual({
      type: "emergency_cleared",
      volcano_code: "SMR",
      volcano_name: undefined,
      incident_ref: "DRILL-drill-2",
      drill_id: null,
      is_drill: true,
      stopped_at: undefined,
    });
  });

  it("memicu W-04 untuk prompt_reconfirm === 'exited_zone' dan sinyal need_help > 15 menit", () => {
    const nowMs = Date.parse("2026-12-12T10:30:00.000Z");

    // 1) Warga keluar zona -> prompt exited_zone
    const exitedEmergency: ActiveEmergencyDto = {
      ...BASE_DRILL_EMERGENCY,
      my_state: {
        reported_status: "need_help",
        mobility_state: "auto_exited_zone",
        displacement_m: 1200,
        reported_at: "2026-12-12T10:25:00.000Z",
      },
      prompt_reconfirm: "exited_zone",
    };
    expect(
      determineReconfirmPrompt({
        activeEmergency: exitedEmergency,
        locationUpdatedAt: "2026-12-12T10:29:00.000Z",
        nowMs,
      }),
    ).toBe("exited_zone");

    // Jika sudah ditangani/ditutup pada insiden tersebut -> null
    expect(
      determineReconfirmPrompt({
        activeEmergency: exitedEmergency,
        locationUpdatedAt: "2026-12-12T10:29:00.000Z",
        nowMs,
        dismissedExitedIncidentRef: "DRILL-drill-1",
      }),
    ).toBeNull();

    // 2) Warga need_help dengan sinyal > 15 menit (16 mnt lalu) -> stale_need_help
    const staleEmergency: ActiveEmergencyDto = {
      ...BASE_DRILL_EMERGENCY,
      my_state: {
        reported_status: "need_help",
        mobility_state: "stationary",
        displacement_m: 10,
        reported_at: "2026-12-12T10:10:00.000Z",
      },
      prompt_reconfirm: null,
    };
    expect(STALE_SIGNAL_THRESHOLD_MS).toBe(900_000);
    expect(
      determineReconfirmPrompt({
        activeEmergency: staleEmergency,
        locationUpdatedAt: new Date(nowMs - 16 * 60_000).toISOString(),
        nowMs,
      }),
    ).toBe("stale_need_help");

    // Sinyal masih baru (10 mnt lalu) -> tidak muncul W-04
    expect(
      determineReconfirmPrompt({
        activeEmergency: staleEmergency,
        locationUpdatedAt: new Date(nowMs - 10 * 60_000).toISOString(),
        nowMs,
      }),
    ).toBeNull();

    // Status bukan need_help (mis. evacuating) meski > 15 menit -> tidak muncul W-04
    expect(
      determineReconfirmPrompt({
        activeEmergency: {
          ...staleEmergency,
          my_state: {
            ...staleEmergency.my_state!,
            reported_status: "evacuating",
          },
        },
        locationUpdatedAt: new Date(nowMs - 25 * 60_000).toISOString(),
        nowMs,
      }),
    ).toBeNull();
  });

  it("kontroler sirene, getar, dan wakeLock aman dipanggil di lingkungan non-browser", async () => {
    const siren = startEmergencySiren();
    expect(siren.isBlocked()).toBe(false);
    expect(await siren.unlock()).toBe(false);
    expect(() => siren.stop()).not.toThrow();

    const stopVib = startEmergencyVibration();
    expect(() => stopVib()).not.toThrow();

    const stopWake = startEmergencyWakeLock();
    expect(() => stopWake()).not.toThrow();
  });

  it("resolvePersistentNotificationPlan menjaga notifikasi untuk need_help & evacuating sampai keluar zona atau diubah ke safe", () => {
    const base: ActiveEmergencyDto = {
      incident_ref: "DRILL-persist-1",
      is_drill: true,
      drill_id: "persist-1",
      drill_expires_at: "2026-12-13T14:00:00.000Z",
      volcano: {
        code: "SMR",
        name: "Semeru",
        status_level: 3,
        status_label: "Level III (Siaga)",
      },
      my_state: null,
      prompt_reconfirm: null,
    };

    expect(resolvePersistentNotificationPlan(null).action).toBe("clear");
    expect(resolvePersistentNotificationPlan(base).action).toBe(
      "keep_incoming",
    );

    const needHelpPlan = resolvePersistentNotificationPlan({
      ...base,
      my_state: {
        reported_status: "need_help",
        mobility_state: "stationary",
        displacement_m: 0,
        reported_at: "2026-12-13T13:50:00.000Z",
      },
    });
    expect(needHelpPlan.action).toBe("show");
    expect(needHelpPlan.status).toBe("need_help");
    expect(needHelpPlan.title).toContain("Butuh Bantuan Evakuasi");

    const evacuatingPlan = resolvePersistentNotificationPlan({
      ...base,
      my_state: {
        reported_status: "evacuating",
        mobility_state: "stationary",
        displacement_m: 0,
        reported_at: "2026-12-13T13:51:00.000Z",
      },
    });
    expect(evacuatingPlan.action).toBe("show");
    expect(evacuatingPlan.status).toBe("evacuating");
    expect(evacuatingPlan.title).toContain("Sedang Mengungsi Mandiri");

    // Keluar zona otomatis -> hapus notifikasi
    expect(
      resolvePersistentNotificationPlan({
        ...base,
        my_state: {
          reported_status: "evacuating",
          mobility_state: "auto_exited_zone",
          displacement_m: 1500,
          reported_at: "2026-12-13T13:52:00.000Z",
        },
        prompt_reconfirm: "exited_zone",
      }).action,
    ).toBe("clear");

    // Warga memperbarui status menjadi Sudah Aman -> hapus notifikasi
    expect(
      resolvePersistentNotificationPlan({
        ...base,
        my_state: {
          reported_status: "safe",
          mobility_state: "stationary",
          displacement_m: 0,
          reported_at: "2026-12-13T13:53:00.000Z",
        },
      }).action,
    ).toBe("clear");
  });
});
