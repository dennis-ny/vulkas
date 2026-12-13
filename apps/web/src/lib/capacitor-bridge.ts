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

interface CapacitorStatusNotificationPlugin {
  syncActiveStatus(options: {
    active: boolean;
    status?: string;
    volcanoName?: string;
    isDrill?: boolean;
  }): Promise<void>;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: {
    PushNotifications?: CapacitorPushNotificationsPlugin;
    VulkasStatusNotification?: CapacitorStatusNotificationPlugin;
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

/**
 * Menyelaraskan notifikasi status persisten (ongoing) di Android APK native.
 * 100% no-op ketika berjalan di browser biasa.
 */
export async function syncCapacitorActiveStatusNotification(input: {
  active: boolean;
  status?: string;
  volcanoName?: string;
  isDrill?: boolean;
}): Promise<void> {
  const cap = getCapacitor();
  const plugin = cap?.Plugins?.VulkasStatusNotification;
  if (!cap?.isNativePlatform?.() || !plugin) return;
  try {
    await plugin.syncActiveStatus(input);
  } catch {
    // Abaikan bila plugin tidak tersedia pada build lama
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
