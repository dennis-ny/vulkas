import type { ActiveEmergencyDto } from "./citizen-api";
import {
  isCapacitorNativeApp,
  syncCapacitorActiveStatusNotification,
} from "./capacitor-bridge";

export type WebPushStatus =
  | "unsupported"
  | "denied"
  | "subscribed"
  | "unsubscribed";

export interface WebPushSubscribeResult {
  ok: boolean;
  status:
    | "subscribed"
    | "unsupported"
    | "denied"
    | "vapid_disabled"
    | "error";
  message: string;
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isWebPushSupported(): boolean {
  if (isCapacitorNativeApp()) return false;
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function isStandalonePwa(): boolean {
  if (typeof window === "undefined") return false;
  if (isCapacitorNativeApp()) return true;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    nav.standalone === true
  );
}

export function isIosSafari(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
  return isIos && isSafari;
}

export async function requestPersistentStorage(): Promise<void> {
  if (typeof navigator === "undefined") return;
  try {
    if (navigator.storage?.persist) {
      await navigator.storage.persist();
    }
  } catch {
    // Opsional sesuai dukungan browser
  }
}

export async function fetchPushPublicKey(): Promise<{
  enabled: boolean;
  publicKey: string | null;
}> {
  try {
    const res = await fetch("/api/citizen/push-key", {
      credentials: "include",
    });
    if (!res.ok) return { enabled: false, publicKey: null };
    const data = (await res.json()) as {
      enabled?: boolean;
      public_key?: string | null;
    };
    return {
      enabled: Boolean(data.enabled && data.public_key),
      publicKey: typeof data.public_key === "string" ? data.public_key : null,
    };
  } catch {
    return { enabled: false, publicKey: null };
  }
}

export async function getBrowserPushStatus(): Promise<WebPushStatus> {
  if (!isWebPushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    if (!reg) return "unsubscribed";
    const sub = await reg.pushManager.getSubscription();
    return sub ? "subscribed" : "unsubscribed";
  } catch {
    return "unsubscribed";
  }
}

export async function subscribeCitizenWebPush(): Promise<WebPushSubscribeResult> {
  if (!isWebPushSupported()) {
    return {
      ok: false,
      status: "unsupported",
      message: "Browser ini belum mendukung notifikasi Web Push.",
    };
  }

  const keyInfo = await fetchPushPublicKey();
  if (!keyInfo.enabled || !keyInfo.publicKey) {
    return {
      ok: false,
      status: "vapid_disabled",
      message:
        "Notifikasi latar belakang (VAPID) belum diaktifkan di server ini.",
    };
  }

  let permission = Notification.permission;
  if (permission === "default") {
    permission = await Notification.requestPermission();
  }
  if (permission !== "granted") {
    return {
      ok: false,
      status: "denied",
      message:
        "Izin notifikasi ditolak browser. Aktifkan izin notifikasi di pengaturan situs browser Anda.",
    };
  }

  try {
    const reg =
      (await navigator.serviceWorker.getRegistration("/")) ??
      (await navigator.serviceWorker.register("/sw.js", { scope: "/" }));
    const readyReg = await navigator.serviceWorker.ready;
    const activeReg = readyReg ?? reg;

    let sub = await activeReg.pushManager.getSubscription();
    if (!sub) {
      sub = await activeReg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyInfo.publicKey),
      });
    }

    const json = sub.toJSON();
    const endpoint = json.endpoint;
    const p256dh = json.keys?.p256dh;
    const auth = json.keys?.auth;

    if (!endpoint || !p256dh || !auth) {
      return {
        ok: false,
        status: "error",
        message: "Data langganan push dari browser tidak lengkap.",
      };
    }

    const res = await fetch("/api/citizen/push-subscribe", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint,
        keys: { p256dh, auth },
      }),
    });

    if (!res.ok) {
      const errBody = (await res.json().catch(() => null)) as {
        message?: string;
      } | null;
      return {
        ok: false,
        status: "error",
        message:
          errBody?.message ?? "Gagal menyimpan langganan notifikasi ke server.",
      };
    }

    return {
      ok: true,
      status: "subscribed",
      message:
        "Notifikasi darurat aktif! Anda akan tetap menerima peringatan meski layar terkunci.",
    };
  } catch (err) {
    return {
      ok: false,
      status: "error",
      message:
        err instanceof Error
          ? err.message
          : "Gagal mendaftarkan notifikasi Web Push.",
    };
  }
}

export async function syncExistingBrowserPushSubscription(): Promise<boolean> {
  if (!isWebPushSupported() || Notification.permission !== "granted") {
    return false;
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return false;
    const json = sub.toJSON();
    const endpoint = json.endpoint;
    const p256dh = json.keys?.p256dh;
    const auth = json.keys?.auth;
    if (!endpoint || !p256dh || !auth) return false;
    const res = await fetch("/api/citizen/push-subscribe", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint,
        keys: { p256dh, auth },
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function clearEmergencyNotifications(): Promise<void> {
  await syncCapacitorActiveStatusNotification({ active: false });
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return;
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    if (!reg || typeof reg.getNotifications !== "function") return;
    const notifications = await reg.getNotifications();
    for (const notif of notifications) {
      if (!notif.tag || notif.tag.startsWith("vulkas-")) {
        notif.close();
      }
    }
  } catch {
    // Abaikan jika browser tidak mendukung getNotifications
  }
}

export interface PersistentStatusNotificationPlan {
  action: "keep_incoming" | "show" | "clear";
  status?: "need_help" | "evacuating";
  volcanoName?: string;
  isDrill?: boolean;
  title?: string;
  body?: string;
}

/**
 * Menentukan apakah notifikasi status aktif harus tetap ditampilkan (untuk status
 * `need_help` / `evacuating` selama masih di zona) atau dihapus (`safe` / keluar zona / selesai).
 */
export function resolvePersistentNotificationPlan(
  activeEmergency: ActiveEmergencyDto | null | undefined,
): PersistentStatusNotificationPlan {
  if (!activeEmergency) {
    return { action: "clear" };
  }

  const state = activeEmergency.my_state;
  if (!state) {
    // Belum memilih kondisi: biarkan notifikasi alarm awal tetap utuh sampai warga merespons
    return { action: "keep_incoming" };
  }

  const exitedZone =
    state.mobility_state === "auto_exited_zone" ||
    activeEmergency.prompt_reconfirm === "exited_zone";

  if (
    (state.reported_status === "need_help" ||
      state.reported_status === "evacuating") &&
    !exitedZone
  ) {
    const volcanoName = activeEmergency.volcano.name;
    const prefix = activeEmergency.is_drill ? "[SIMULASI LATIHAN] " : "";
    const title =
      state.reported_status === "need_help"
        ? `${prefix}Status: Butuh Bantuan Evakuasi — G. ${volcanoName}`
        : `${prefix}Status: Sedang Mengungsi Mandiri — G. ${volcanoName}`;
    const body =
      state.reported_status === "need_help"
        ? "Posisi & status Anda tercatat di Pusdalops. Ketuk untuk membuka Radar atau ubah kondisi setelah Anda di tempat aman."
        : "Pantauan GPS aktif. Notifikasi akan hilang otomatis setelah Anda terdeteksi di luar zona atau memilih Sudah Aman.";

    return {
      action: "show",
      status: state.reported_status,
      volcanoName,
      isDrill: activeEmergency.is_drill,
      title,
      body,
    };
  }

  return { action: "clear" };
}

export async function syncEmergencyStatusNotification(
  activeEmergency: ActiveEmergencyDto | null | undefined,
): Promise<void> {
  const plan = resolvePersistentNotificationPlan(activeEmergency);
  if (plan.action === "keep_incoming") return;
  if (plan.action === "clear") {
    await clearEmergencyNotifications();
    return;
  }

  await syncCapacitorActiveStatusNotification({
    active: true,
    status: plan.status,
    volcanoName: plan.volcanoName,
    isDrill: plan.isDrill,
  });

  if (
    isCapacitorNativeApp() ||
    typeof navigator === "undefined" ||
    !("serviceWorker" in navigator) ||
    typeof Notification === "undefined" ||
    Notification.permission !== "granted"
  ) {
    return;
  }

  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    if (!reg || typeof reg.showNotification !== "function") return;
    if (typeof reg.getNotifications === "function") {
      const existing = await reg.getNotifications();
      for (const notif of existing) {
        if (notif.tag && notif.tag !== "vulkas-active-status") {
          notif.close();
        }
      }
    }
    await reg.showNotification(plan.title ?? "Status Darurat VULKAS", {
      body: plan.body,
      tag: "vulkas-active-status",
      icon: "/icons/vulkas-192.png",
      badge: "/icons/vulkas-badge-96.png",
      requireInteraction: true,
      silent: true,
      data: { url: "/" },
    });
  } catch {
    // Abaikan bila Service Worker tidak mengizinkan showNotification
  }
}

export async function unsubscribeCitizenWebPush(): Promise<boolean> {
  if (!isWebPushSupported()) return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await sub.unsubscribe();
    }
    await fetch("/api/citizen/push-subscribe", {
      method: "DELETE",
      credentials: "include",
    });
    return true;
  } catch {
    return false;
  }
}
