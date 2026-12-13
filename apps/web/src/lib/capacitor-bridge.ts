/**
 * Jembatan runtime ringan antara web VULKAS dan wrapper Capacitor Android APK.
 * 100% no-op saat berjalan di browser biasa (tidak memerlukan dependensi npm di apps/web).
 */

interface CapacitorPluginHandle {
  remove?: () => Promise<void> | void;
}

interface CapacitorPushNotificationsPlugin {
  checkPermissions(): Promise<{ receive: string }>;
  requestPermissions(): Promise<{ receive: string }>;
  register(): Promise<void>;
  addListener(
    eventName: "registration",
    listenerFunc: (token: { value: string }) => void,
  ): Promise<CapacitorPluginHandle> | CapacitorPluginHandle;
  addListener(
    eventName: "pushNotificationReceived" | "pushNotificationActionPerformed",
    listenerFunc: (payload: unknown) => void,
  ): Promise<CapacitorPluginHandle> | CapacitorPluginHandle;
}

interface CapacitorGeolocationPermissionStatus {
  location: string;
  coarseLocation?: string;
}

interface CapacitorGeolocationPosition {
  coords: {
    latitude: number;
    longitude: number;
    accuracy?: number;
  };
}

interface CapacitorGeolocationPlugin {
  checkPermissions(): Promise<CapacitorGeolocationPermissionStatus>;
  requestPermissions(options?: {
    permissions?: Array<"location" | "coarseLocation">;
  }): Promise<CapacitorGeolocationPermissionStatus>;
  getCurrentPosition(options?: {
    enableHighAccuracy?: boolean;
    timeout?: number;
    maximumAge?: number;
  }): Promise<CapacitorGeolocationPosition>;
}

interface VulkasLocationPlugin {
  ensureLocationEnabled(): Promise<{
    enabled?: boolean;
    cancelled?: boolean;
    openedSettings?: boolean;
  }>;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: {
    PushNotifications?: CapacitorPushNotificationsPlugin;
    Geolocation?: CapacitorGeolocationPlugin;
    VulkasLocation?: VulkasLocationPlugin;
  };
}

function getCapacitor(): CapacitorGlobal | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  return cap ?? null;
}

export function isCapacitorNativeApp(): boolean {
  const cap = getCapacitor();
  return Boolean(cap?.isNativePlatform?.());
}

export type CapacitorLocationResult =
  | { ok: true; lat: number; lng: number; accuracy_m?: number }
  | {
      ok: false;
      reason: "denied" | "gps_disabled" | "timeout" | "unavailable" | "unsupported";
    };

/**
 * Mengambil koordinat GPS langsung lewat plugin native `@capacitor/geolocation`
 * saat berjalan di dalam APK Android (memicu pop-up izin lokasi native & FusedLocationProvider).
 * Mengembalikan null bila tidak berjalan di Capacitor native agar pemanggil fallback ke browser API.
 */
export async function requestCapacitorLocationOnce(
  timeoutMs = 12_000,
): Promise<CapacitorLocationResult | null> {
  const cap = getCapacitor();
  const geo = cap?.Plugins?.Geolocation;
  if (!cap?.isNativePlatform?.() || !geo) {
    return null;
  }

  try {
    let perm = await geo.checkPermissions();
    const granted =
      perm.location === "granted" || perm.coarseLocation === "granted";
    if (!granted) {
      perm = await geo.requestPermissions({
        permissions: ["location", "coarseLocation"],
      });
      const grantedAfter =
        perm.location === "granted" || perm.coarseLocation === "granted";
      if (!grantedAfter) {
        return { ok: false, reason: "denied" };
      }
    }

    // Jika plugin native VulkasLocation tersedia di APK, munculkan pop-up sistem
    // Android ("Aktifkan lokasi perangkat [Oke]") sebelum memanggil getCurrentPosition
    const vulkasLocation = cap.Plugins?.VulkasLocation;
    if (vulkasLocation) {
      const gpsCheck = await vulkasLocation.ensureLocationEnabled();
      if (!gpsCheck?.enabled) {
        return { ok: false, reason: "gps_disabled" };
      }
    }

    const pos = await geo.getCurrentPosition({
      enableHighAccuracy: true,
      timeout: timeoutMs,
      maximumAge: 0,
    });

    return {
      ok: true,
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy_m:
        typeof pos.coords.accuracy === "number" &&
        Number.isFinite(pos.coords.accuracy)
          ? Math.round(pos.coords.accuracy)
          : undefined,
    };
  } catch (err) {
    const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
    if (msg.includes("denied") || msg.includes("permission")) {
      return { ok: false, reason: "denied" };
    }
    if (
      msg.includes("not enabled") ||
      msg.includes("disabled") ||
      msg.includes("os-plug-gloc-0007")
    ) {
      return { ok: false, reason: "gps_disabled" };
    }
    if (msg.includes("timeout")) {
      return { ok: false, reason: "timeout" };
    }
    return { ok: false, reason: "unavailable" };
  }
}

async function registerFcmTokenWithBackend(fcmToken: string): Promise<void> {
  const trimmed = fcmToken.trim();
  if (trimmed.length < 20) return;

  try {
    await fetch("/api/citizen/push-subscribe", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        platform: "android_fcm",
        fcm_token: trimmed,
      }),
    });
  } catch {
    // Gagal sementara akan dicoba ulang saat aplikasi dibuka kembali
  }
}

/**
 * Mengaktifkan registrasi token FCM native Android serta listener Full-Screen Intent
 * ketika aplikasi berjalan di dalam Capacitor APK.
 */
export function initCapacitorEmergencyBridge(options: {
  onEmergencySignal: () => void;
}): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  let disposed = false;
  const handles: CapacitorPluginHandle[] = [];

  // 1) Listener custom event dari MainActivity.kt (saat Full-Screen Intent membuka WebView)
  const handleNativeEmergencyEvent = () => {
    if (!disposed) {
      options.onEmergencySignal();
    }
  };
  window.addEventListener("vulkas:native-emergency", handleNativeEmergencyEvent);

  // 2) Registrasi FCM token & listener foreground/tap jika berjalan di Capacitor native
  const cap = getCapacitor();
  const pushPlugin = cap?.Plugins?.PushNotifications;
  if (cap?.isNativePlatform?.() && pushPlugin) {
    const setupPush = async () => {
      try {
        const regHandle = await pushPlugin.addListener(
          "registration",
          (token) => {
            if (!disposed && token?.value) {
              void registerFcmTokenWithBackend(token.value);
            }
          },
        );
        handles.push(regHandle);

        const recvHandle = await pushPlugin.addListener(
          "pushNotificationReceived",
          () => {
            if (!disposed) {
              options.onEmergencySignal();
            }
          },
        );
        handles.push(recvHandle);

        const tapHandle = await pushPlugin.addListener(
          "pushNotificationActionPerformed",
          () => {
            if (!disposed) {
              options.onEmergencySignal();
            }
          },
        );
        handles.push(tapHandle);

        let perm = await pushPlugin.checkPermissions();
        if (perm.receive !== "granted") {
          perm = await pushPlugin.requestPermissions();
        }
        if (perm.receive === "granted" && !disposed) {
          await pushPlugin.register();
        }
      } catch {
        // Fallback aman: SSE & Web Push tetap bekerja normal
      }
    };

    void setupPush();
  }

  return () => {
    disposed = true;
    window.removeEventListener(
      "vulkas:native-emergency",
      handleNativeEmergencyEvent,
    );
    for (const handle of handles) {
      try {
        void handle.remove?.();
      } catch {
        // abaikan error cleanup plugin
      }
    }
  };
}
