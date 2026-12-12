import { Bell, BellRing, Download, Share, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui";
import {
  fetchPushPublicKey,
  getBrowserPushStatus,
  isIosSafari,
  isStandalonePwa,
  requestPersistentStorage,
  subscribeCitizenWebPush,
  syncExistingBrowserPushSubscription,
  type WebPushStatus,
} from "@/lib/pwa";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export interface PwaInstallBannerProps {
  /** Apakah perangkat warga sudah terdaftar (agar tombol aktifkan Web Push tampil). */
  deviceRegistered?: boolean;
  /** Apakah server sudah menyimpan langganan Web Push perangkat ini. */
  serverPushSubscribed?: boolean;
  /** Callback notifikasi ringan (toast) saat status push berubah. */
  onPushMessage?: (message: string, ok: boolean) => void;
}

const DISMISS_INSTALL_KEY = "vulkas_pwa_install_dismissed";
const DISMISS_PUSH_KEY = "vulkas_pwa_push_dismissed";

export function PwaInstallBanner({
  deviceRegistered = false,
  serverPushSubscribed = false,
  onPushMessage,
}: PwaInstallBannerProps) {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [standalone, setStandalone] = useState(true);
  const [iosHint, setIosHint] = useState(false);
  const [installDismissed, setInstallDismissed] = useState(false);

  const [vapidEnabled, setVapidEnabled] = useState(false);
  const [pushStatus, setPushStatus] = useState<WebPushStatus>("unsupported");
  const [pushBusy, setPushBusy] = useState(false);
  const [pushDismissed, setPushDismissed] = useState(false);

  useEffect(() => {
    setStandalone(isStandalonePwa());
    setIosHint(isIosSafari() && !isStandalonePwa());
    try {
      setInstallDismissed(sessionStorage.getItem(DISMISS_INSTALL_KEY) === "1");
      setPushDismissed(sessionStorage.getItem(DISMISS_PUSH_KEY) === "1");
    } catch {
      // Abaikan jika sessionStorage tidak tersedia
    }

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setStandalone(true);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleAppInstalled);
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

  async function handleInstallClick() {
    if (!deferredPrompt) return;
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setDeferredPrompt(null);
      }
    } catch {
      // Abaikan jika prompt dibatalkan
    }
  }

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

  function dismissInstall() {
    setInstallDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_INSTALL_KEY, "1");
    } catch {
      // noop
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

  const showInstallCard =
    !standalone && !installDismissed && (deferredPrompt !== null || iosHint);
  const showPushCard =
    deviceRegistered &&
    vapidEnabled &&
    !pushDismissed &&
    pushStatus === "unsubscribed";

  if (!showInstallCard && !showPushCard) {
    return null;
  }

  return (
    <div className="space-y-2.5">
      {showPushCard && (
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
      )}

      {showInstallCard && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-border bg-card px-4 py-3 shadow-sm">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-[#0F0B2C] text-[#FED41E]">
              {deferredPrompt ? (
                <Download className="size-4" aria-hidden="true" />
              ) : (
                <Share className="size-4" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-extrabold leading-tight text-foreground">
                Pasang VULKAS ke Layar Utama
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                {deferredPrompt
                  ? "Akses lebih cepat saat darurat, tampilan layar penuh, dan dukungan offline Lingkar Keluarga."
                  : "Di Safari iOS, ketuk ikon Bagikan lalu pilih \"Tambah ke Layar Utama\" agar notifikasi & mode layar penuh aktif."}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {deferredPrompt && (
              <Button
                type="button"
                size="sm"
                onClick={handleInstallClick}
                className="h-8 rounded-full bg-[#303CEC] px-3.5 text-xs font-extrabold text-white hover:bg-[#2430d4]"
              >
                Pasang PWA
              </Button>
            )}
            <button
              type="button"
              onClick={dismissInstall}
              aria-label="Tutup ajakan pasang aplikasi"
              className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
