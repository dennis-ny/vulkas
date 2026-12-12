import type { VulnerabilityCategory } from "@vulkas/shared";
import {
  Bell,
  CheckCircle2,
  Loader2,
  MapPin,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  Badge,
  Button,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui";
import {
  type ActiveEmergencyDto,
  type BrowserPermissionStatus,
  type CitizenDeviceDto,
  type CitizenRiskProfileDto,
  deleteCitizenData,
  detectGeolocationPermission,
  detectNotificationPermission,
  requestBrowserLocationOnce,
  requestNotificationPermissionSafe,
  saveCitizenProfile,
  submitCitizenLocation,
  writeOnboardingSkipped,
} from "@/lib/citizen-api";
import { VulnerabilityPicker } from "./VulnerabilityPicker";

export interface CitizenProfileSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  device: CitizenDeviceDto | null;
  vulnerability: VulnerabilityCategory;
  onProfileUpdated: (payload: {
    vulnerability: VulnerabilityCategory;
    device: CitizenDeviceDto | null;
    riskProfile?: CitizenRiskProfileDto | null;
    activeEmergency?: ActiveEmergencyDto | null;
    coords?: { lat: number; lng: number };
    notice?: string | null;
  }) => void;
  onDataDeleted: () => void;
}

function permissionBadgeInfo(status: BrowserPermissionStatus): {
  label: string;
  variant: "safe-soft" | "danger-soft" | "warning-soft" | "secondary";
} {
  switch (status) {
    case "granted":
      return { label: "Aktif", variant: "safe-soft" };
    case "denied":
      return { label: "Ditolak", variant: "danger-soft" };
    case "prompt":
      return { label: "Belum Aktif", variant: "warning-soft" };
    default:
      return { label: "Tidak Didukung", variant: "secondary" };
  }
}

/**
 * Panel W-05: Pengaturan Profil Kerentanan & Privasi Perangkat.
 * Memungkinkan warga mengubah kategori kerentanan kapan saja, memeriksa izin
 * lokasi & notifikasi, atau menghapus seluruh data lokasinya dari server.
 */
export function CitizenProfileSheet({
  open,
  onOpenChange,
  device,
  vulnerability,
  onProfileUpdated,
  onDataDeleted,
}: CitizenProfileSheetProps) {
  const [draftVulnerability, setDraftVulnerability] =
    useState<VulnerabilityCategory>(vulnerability);
  const [geoPerm, setGeoPerm] = useState<BrowserPermissionStatus>("prompt");
  const [notifPerm, setNotifPerm] = useState<BrowserPermissionStatus>("prompt");
  const [savingCategory, setSavingCategory] = useState(false);
  const [refreshingGps, setRefreshingGps] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "info" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    setDraftVulnerability(vulnerability);
  }, [vulnerability]);

  useEffect(() => {
    if (!open) {
      setConfirmingDelete(false);
      setFeedback(null);
      return;
    }
    let active = true;
    setNotifPerm(detectNotificationPermission());
    detectGeolocationPermission().then((status) => {
      if (active) setGeoPerm(status);
    });
    return () => {
      active = false;
    };
  }, [open]);

  async function handleSaveCategory() {
    setSavingCategory(true);
    setFeedback(null);
    try {
      const res = await saveCitizenProfile({
        consent: true,
        vulnerability: draftVulnerability,
      });
      if (res.ok) {
        writeOnboardingSkipped(false);
        onProfileUpdated({
          vulnerability: draftVulnerability,
          device: res.data.device,
        });
        setFeedback({
          kind: "success",
          text: "Kategori kerentanan berhasil diperbarui.",
        });
      } else {
        onProfileUpdated({
          vulnerability: draftVulnerability,
          device,
        });
        setFeedback({
          kind: "info",
          text: res.message,
        });
      }
    } finally {
      setSavingCategory(false);
    }
  }

  async function handleRefreshLocation() {
    setRefreshingGps(true);
    setFeedback(null);
    try {
      let activeDevice = device;
      if (!activeDevice) {
        const profileRes = await saveCitizenProfile({
          consent: true,
          vulnerability: draftVulnerability,
        });
        if (profileRes.ok) {
          activeDevice = profileRes.data.device;
          onProfileUpdated({
            vulnerability: draftVulnerability,
            device: profileRes.data.device,
          });
        }
      }

      const geo = await requestBrowserLocationOnce(10_000);
      const updatedPerm = await detectGeolocationPermission();
      setGeoPerm(geo.ok ? "granted" : updatedPerm);

      if (!geo.ok) {
        setFeedback({
          kind: "error",
          text:
            geo.reason === "denied"
              ? "Izin lokasi masih ditolak di browser. Aktifkan izin lokasi pada pengaturan situs browser Anda."
              : "Gagal memperoleh posisi GPS saat ini. Pastikan GPS perangkat menyala.",
        });
        return;
      }

      const locRes = await submitCitizenLocation({
        lat: geo.lat,
        lng: geo.lng,
        accuracy_m: geo.accuracy_m,
      });

      if (locRes.ok) {
        writeOnboardingSkipped(false);
        onProfileUpdated({
          vulnerability: draftVulnerability,
          device: locRes.data.device ?? activeDevice,
          riskProfile: locRes.data.risk_profile,
          activeEmergency: locRes.data.active_emergency ?? null,
          coords: { lat: geo.lat, lng: geo.lng },
          notice: null,
        });
        setFeedback({
          kind: "success",
          text: "Lokasi perangkat berhasil diperbarui.",
        });
      } else {
        setFeedback({
          kind: "error",
          text: locRes.message,
        });
      }
    } finally {
      setRefreshingGps(false);
    }
  }

  async function handleEnableNotifications() {
    setFeedback(null);
    const result = await requestNotificationPermissionSafe();
    setNotifPerm(result);
    if (result === "granted") {
      setFeedback({
        kind: "success",
        text: "Izin notifikasi darurat aktif.",
      });
    } else if (result === "denied") {
      setFeedback({
        kind: "info",
        text: "Izin notifikasi ditolak browser. Anda dapat mengubahnya di pengaturan situs browser.",
      });
    }
  }

  async function handleConfirmDelete() {
    setDeleting(true);
    setFeedback(null);
    try {
      const res = await deleteCitizenData();
      writeOnboardingSkipped(false);
      if (res.ok) {
        setConfirmingDelete(false);
        onOpenChange(false);
        onDataDeleted();
      } else {
        setFeedback({
          kind: "error",
          text: res.message,
        });
      }
    } finally {
      setDeleting(false);
    }
  }

  const geoBadge = permissionBadgeInfo(geoPerm);
  const notifBadge = permissionBadgeInfo(notifPerm);
  const hasCategoryChanges = draftVulnerability !== vulnerability || !device;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        data-screen="W-05"
        className="mx-auto max-w-lg"
      >
        <SheetHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">Profil &amp; Privasi Perangkat</Badge>
            {device && (
              <Badge variant="outline">Perangkat #{device.public_tag}</Badge>
            )}
          </div>
          <SheetTitle className="mt-1">
            Pengaturan Kategori Kerentanan &amp; Izin
          </SheetTitle>
          <SheetDescription>
            Ubah kategori kerentanan pribadi Anda kapan saja atau cabut
            persetujuan dan hapus data lokasi perangkat dari server.
          </SheetDescription>
        </SheetHeader>

        {feedback && (
          <div
            role="status"
            className={
              feedback.kind === "success"
                ? "flex items-start gap-2 rounded-2xl bg-safe/10 px-3.5 py-2.5 text-xs font-semibold text-safe"
                : feedback.kind === "error"
                  ? "flex items-start gap-2 rounded-2xl bg-destructive/10 px-3.5 py-2.5 text-xs font-semibold text-destructive"
                  : "flex items-start gap-2 rounded-2xl bg-muted px-3.5 py-2.5 text-xs font-semibold text-foreground"
            }
          >
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{feedback.text}</span>
          </div>
        )}

        {/* 1. Ubah Kategori Kerentanan */}
        <section className="space-y-3">
          <div className="space-y-0.5">
            <h3 className="text-sm font-bold text-foreground">
              Kategori Kerentanan Pribadi
            </h3>
            <p className="text-xs text-muted-foreground">
              Hanya digunakan sebagai prioritas evakuasi saat darurat Level III,
              Level IV, letusan baru, atau simulasi latihan.
            </p>
          </div>

          <VulnerabilityPicker
            value={draftVulnerability}
            onChange={setDraftVulnerability}
            disabled={savingCategory || deleting}
          />

          <Button
            type="button"
            size="sm"
            className="w-full"
            disabled={savingCategory || deleting || !hasCategoryChanges}
            onClick={handleSaveCategory}
          >
            {savingCategory ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>Menyimpan Kategori...</span>
              </>
            ) : (
              <span>Simpan Kategori Kerentanan</span>
            )}
          </Button>
        </section>

        {/* 2. Status Izin Lokasi & Notifikasi */}
        <section className="space-y-2.5 rounded-[20px] border border-border bg-background p-3.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Status Izin Perangkat
          </h3>

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <MapPin className="size-4 text-primary" aria-hidden="true" />
              <div>
                <p className="text-sm font-bold text-foreground">
                  Izin Lokasi (GPS)
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Untuk deteksi gunung terdekat &amp; jarak faktual
                </p>
              </div>
            </div>
            <Badge variant={geoBadge.variant}>{geoBadge.label}</Badge>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full"
            disabled={refreshingGps || deleting}
            onClick={handleRefreshLocation}
          >
            {refreshingGps ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>Meminta Lokasi GPS...</span>
              </>
            ) : (
              <>
                <MapPin className="size-4" aria-hidden="true" />
                <span>Aktifkan / Perbarui Lokasi Sekarang</span>
              </>
            )}
          </Button>

          <div className="my-1 border-t border-border" />

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Bell className="size-4 text-primary" aria-hidden="true" />
              <div>
                <p className="text-sm font-bold text-foreground">
                  Izin Notifikasi Darurat
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Peringatan latar belakang saat Level IV atau Drill
                </p>
              </div>
            </div>
            <Badge variant={notifBadge.variant}>{notifBadge.label}</Badge>
          </div>

          {notifPerm !== "granted" && notifPerm !== "unsupported" && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-full"
              disabled={deleting}
              onClick={handleEnableNotifications}
            >
              <Bell className="size-4" aria-hidden="true" />
              <span>Aktifkan Notifikasi Darurat</span>
            </Button>
          )}
        </section>

        {/* 3. Hapus Data Lokasi Perangkat Saya (Pencabutan Consent) */}
        <section className="space-y-2.5 rounded-[20px] border border-destructive/30 bg-destructive/5 p-3.5">
          {!confirmingDelete ? (
            <div className="space-y-2">
              <div className="flex items-start gap-2 text-xs text-muted-foreground">
                <ShieldAlert
                  className="mt-0.5 size-4 shrink-0 text-destructive"
                  aria-hidden="true"
                />
                <span>
                  Menghapus data akan mencabut persetujuan lokasi anonim dan
                  menghapus titik terakhir perangkat Anda dari server VULKAS.
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full border-destructive text-destructive hover:bg-destructive/10"
                disabled={deleting}
                onClick={() => setConfirmingDelete(true)}
              >
                <Trash2 className="size-4" aria-hidden="true" />
                <span>Hapus Data Lokasi Perangkat Saya</span>
              </Button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <p className="text-xs font-bold text-destructive">
                Konfirmasi: hapus seluruh data lokasi &amp; sesi perangkat ini
                dari server sekarang?
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={deleting}
                  onClick={() => setConfirmingDelete(false)}
                >
                  Batal
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={deleting}
                  onClick={handleConfirmDelete}
                >
                  {deleting ? (
                    <>
                      <Loader2
                        className="size-4 animate-spin"
                        aria-hidden="true"
                      />
                      <span>Menghapus...</span>
                    </>
                  ) : (
                    <span>Ya, Hapus Data</span>
                  )}
                </Button>
              </div>
            </div>
          )}
        </section>
      </SheetContent>
    </Sheet>
  );
}
