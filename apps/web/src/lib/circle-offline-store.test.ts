import { describe, expect, it } from "bun:test";
import {
  buildCircleBanners,
  type CircleStateResponse,
  formatClockHHmm,
} from "./circle-api";
import {
  type CircleOutboxItem,
  createMemoryCircleOfflineStore,
  flushCircleOutbox,
  LATEST_LOCATION_OUTBOX_KEY,
} from "./circle-offline-store";

function makeSampleState(): CircleStateResponse {
  return {
    me: { id: "m-1", nickname: "Ibu", role: "member" },
    circle: {
      id: "c-1",
      name: "Keluarga Lumajang",
      needs_second_admin_hint: false,
    },
    emergency: {
      active: false,
      until: null,
      volcano_code: null,
      volcano_name: null,
      reason: null,
      banner_text: null,
    },
    members: [
      {
        id: "m-1",
        nickname: "Ibu",
        role: "member",
        is_me: true,
        last_seen_at: "2026-12-12T03:40:00.000Z",
        location: null,
        safety_status: null,
        risk_profile: null,
      },
    ],
    fixed_pins: [],
    sources: {
      provider: "MAGMA Indonesia, PVMBG",
      mode: "SNAPSHOT LOKAL",
      updated_at: "2026-12-12T03:40:00.000Z",
      stale: false,
      stale_sources: [],
      disclaimer: "Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG",
    },
  };
}

describe("CIRCLE-09: Snapshot Offline & Antrean Outbox IndexedDB", () => {
  it("menyimpan & memuat snapshot state terakhir beserta waktu simpan untuk banner mode offline", async () => {
    const store = createMemoryCircleOfflineStore();
    expect(await store.loadSnapshot()).toBeNull();

    const savedAt = new Date(2026, 11, 12, 10, 40).toISOString();
    await store.saveSnapshot(makeSampleState(), savedAt);

    const loaded = await store.loadSnapshot();
    expect(loaded).not.toBeNull();
    expect(loaded!.state.circle.name).toBe("Keluarga Lumajang");
    expect(loaded!.saved_at).toBe(savedAt);

    const banners = buildCircleBanners({
      emergencyActive: false,
      offline: true,
      lastSavedTimeStr: formatClockHHmm(loaded!.saved_at),
      locationDenied: false,
      pendingCount: 0,
      isAdmin: false,
      needsSecondAdminHint: false,
      showInstallHint: false,
    });
    expect(banners).toHaveLength(1);
    expect(banners[0]!.text).toBe("Mode offline — data per 10.40.");
  });

  it("hanya menyimpan 1 lokasi GPS terbaru, namun menyimpan seluruh check-in & laporan kondisi lengkap dengan recorded_at", async () => {
    const store = createMemoryCircleOfflineStore();

    // 2 lokasi GPS -> hanya lokasi kedua (terbaru) yang dipertahankan
    await store.enqueueLocation({
      lat: -8.12,
      lng: 112.95,
      recorded_at: "2026-12-12T04:00:00.000Z",
    });
    await store.enqueueLocation({
      lat: -8.14,
      lng: 112.97,
      accuracy_m: 18,
      recorded_at: "2026-12-12T04:05:00.000Z",
    });

    // 1 check-in tempat + 2 laporan kondisi -> semua disimpan
    await store.enqueueCheckin(
      { type: "pin", pin_id: "pin-rumah" },
      "2026-12-12T04:02:00.000Z",
    );
    await store.enqueueSafetyStatus(
      { member_id: "m-1", status: "evacuating" },
      "2026-12-12T04:03:00.000Z",
    );
    await store.enqueueSafetyStatus(
      { member_id: "m-1", status: "safe" },
      "2026-12-12T04:06:00.000Z",
    );

    const items = await store.listOutbox();
    expect(items).toHaveLength(4);

    // Urutan kronologis berdasarkan recorded_at
    expect(items.map((i) => i.kind)).toEqual([
      "checkin",
      "safety_status",
      "location",
      "safety_status",
    ]);

    const locItem = items.find((i) => i.id === LATEST_LOCATION_OUTBOX_KEY);
    expect(locItem?.kind).toBe("location");
    if (locItem?.kind === "location") {
      expect(locItem.payload.lat).toBe(-8.14);
      expect(locItem.payload.lng).toBe(112.97);
    }
  });

  it("AC: mempertahankan outbox saat offline (retry) dan mengirim otomatis begitu kembali online", async () => {
    const store = createMemoryCircleOfflineStore();

    await store.enqueueSafetyStatus(
      { member_id: "m-1", status: "evacuating" },
      "2026-12-12T05:00:00.000Z",
    );
    await store.enqueueCheckin(
      { type: "pin", pin_id: "pin-1" },
      "2026-12-12T05:01:00.000Z",
    );

    // Masih offline -> tidak ada yang terhapus
    const offlineFlush = await flushCircleOutbox(store, async () => "retry");
    expect(offlineFlush).toEqual({
      sentCount: 0,
      droppedCount: 0,
      remainingCount: 2,
    });

    // Kembali online -> semua terkirim berurutan & outbox kosong
    const sentItems: CircleOutboxItem[] = [];
    const onlineFlush = await flushCircleOutbox(store, async (item) => {
      sentItems.push(item);
      return "sent";
    });
    expect(onlineFlush).toEqual({
      sentCount: 2,
      droppedCount: 0,
      remainingCount: 0,
    });
    expect(sentItems.map((i) => i.kind)).toEqual(["safety_status", "checkin"]);

    // clearAll menghapus snapshot & outbox
    await store.saveSnapshot(makeSampleState());
    await store.clearAll();
    expect(await store.loadSnapshot()).toBeNull();
    expect(await store.listOutbox()).toEqual([]);
  });
});
