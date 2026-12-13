import { Bell, BellRing, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui";
import {
  fetchPushPublicKey,
  getBrowserPushStatus,
  requestPersistentStorage,
  subscribeCitizenWebPush,
  syncExistingBrowserPushSubscription,
  type WebPushStatus,
} from "@/lib/pwa";

export interface PwaInstallBannerProps {
  /** Apakah perangkat warga sudah terdaftar (agar tombol aktifkan Web Push tampil). */
  deviceRegistered?: boolean;
  /** Apakah server sudah menyimpan langganan Web Push perangkat ini. */
  serverPushSubscribed?: boolean;
  /** Callback notifikasi ringan (toast) saat status push berubah. */
  onPushMessage?: (message: string, ok: boolean) => void;
}

const DISMISS_PUSH_KEY = "vulkas_pwa_push_dismissed";

/**
 * Banner ajakan aktivasi Notifikasi Darurat (Web Push) khusus browser web.
 * Seluruh prompt instalasi PWA ("Pasang ke Layar Utama" / beforeinstallprompt) sengaja
 * dinonaktifkan agar pengguna mobile tidak menginstal PWA dan salah mengira PWA sebagai APK resmi.
 */
export function PwaInstallBanner({
  deviceRegistered = false,
  serverPushSubscribed = false,
  onPushMessage,
}: PwaInstallBannerProps) {
  const [vapidEnabled, setVapidEnabled] = useState(false);
  const [pushStatus, setPushStatus] = useState<WebPushStatus>("unsupported");
  const [pushBusy, setPushBusy] = useState(false);
  const [pushDismissed, setPushDismissed] = useState(false);

  useEffect(() => {
    try {
      setPushDismissed(sessionStorage.getItem(DISMISS_PUSH_KEY) === "1");
    } catch {
      // Abaikan jika sessionStorage tidak tersedia
    }

    const suppressInstallPrompt = (event: Event) => {
      event.preventDefault();
    };
    window.addEventListener("beforeinstallprompt", suppressInstallPrompt);
    return () => {
      window.removeEventListener("beforeinstallprompt", suppressInstallPrompt);
    };
  }, []);

  useEffect(() => {
    if (!deviceRegistered) return;
    let active = true;
    void requestPersistentStorage();

    Promise.all([fetchPushPublicKey(), getBrowserPushStatus()]).then(
      async ([keyInfo, status]) => {
        if (!active) return;
        setVapidEnabled(keyInfo.enabled);
        if (keyInfo.enabled && status === "subscribed" && !serverPushSubscribed) {
          const synced = await syncExistingBrowserPushSubscription();
          if (!active) return;
          setPushStatus(synced ? "subscribed" : "unsubscribed");
          return;
        }
        setPushStatus(status);
      },
    );

    return () => {
      active = false;
    };
  }, [deviceRegistered, serverPushSubscribed]);

  async function handleEnablePush() {
    if (pushBusy) return;
    setPushBusy(true);
    try {
      const res = await subscribeCitizenWebPush();
      if (res.ok) {
        setPushStatus("subscribed");
      } else if (res.status === "denied") {
        setPushStatus("denied");
      }
      onPushMessage?.(res.message, res.ok);
    } finally {
      setPushBusy(false);
    }
  }

  function dismissPush() {
    setPushDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_PUSH_KEY, "1");
    } catch {
      // noop
    }
  }

  const showPushCard =
    deviceRegistered &&
    vapidEnabled &&
    !pushDismissed &&
    pushStatus === "unsubscribed";

  if (!showPushCard) {
    return null;
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-[#303CEC]/25 bg-[#0F0B2C] px-4 py-3 text-white shadow-sm">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-[#FED41E] text-[#0F0B2C]">
            <BellRing className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-extrabold leading-tight">
              Aktifkan Notifikasi Darurat (Web Push)
            </p>
            <p className="mt-0.5 text-[11px] leading-snug text-white/75">
              Terima peringatan Level IV &amp; simulasi evakuasi meski tab
              ditutup atau layar terkunci.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            disabled={pushBusy}
            onClick={handleEnablePush}
            className="h-8 rounded-full bg-[#FED41E] px-3.5 text-xs font-extrabold text-[#0F0B2C] hover:bg-[#f2c811]"
          >
            <Bell className="mr-1 size-3.5" aria-hidden="true" />
            {pushBusy ? "Mengaktifkan..." : "Aktifkan"}
          </Button>
          <button
            type="button"
            onClick={dismissPush}
            aria-label="Tutup ajakan notifikasi"
            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
