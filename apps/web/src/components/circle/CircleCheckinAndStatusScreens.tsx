import { OFFICIAL_ATTRIBUTION } from "@vulkas/shared";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Compass,
  FileText,
  Home,
  Loader2,
  MapPin,
  MapPinOff,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
} from "@/components/ui";
import {
  type CircleMemberStateDto,
  type CircleStateResponse,
  formatClockHHmm,
  sendCircleLocation,
  submitCircleCheckin,
  submitCircleSafetyStatus,
} from "@/lib/circle-api";

type CircleFixedPinItem = CircleStateResponse["fixed_pins"][number];
import { detectGeolocationPermission } from "@/lib/citizen-api";
import { cn } from "@/lib/utils";

function readBrowserGps(): Promise<
  | { ok: true; lat: number; lng: number; accuracy_m?: number }
  | { ok: false; denied: boolean; message: string }
> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    return Promise.resolve({
      ok: false,
      denied: true,
      message: "Perangkat atau browser ini tidak mendukung GPS.",
    });
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          ok: true,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy_m: Number.isFinite(pos.coords.accuracy)
            ? Math.round(pos.coords.accuracy)
            : undefined,
        });
      },
      (err) => {
        const denied = err.code === err.PERMISSION_DENIED;
        resolve({
          ok: false,
          denied,
          message: denied
            ? "Izin lokasi belum diberikan. Anda tetap dapat memilih tempat di bawah."
            : "Sinyal GPS belum ditemukan. Coba lagi atau pilih tempat di bawah.",
        });
      },
      {
        enableHighAccuracy: true,
        timeout: 12_000,
        maximumAge: 30_000,
      },
    );
  });
}

const SAFETY_OPTIONS: ReadonlyArray<{
  status: "safe" | "evacuating" | "need_help";
  label: string;
  description: string;
  buttonClass: string;
}> = [
  {
    status: "safe",
    label: "Aman",
    description: "Saya/anggota dalam kondisi baik dan terkendali.",
    buttonClass:
      "bg-safe text-white hover:bg-safe/90 border-transparent shadow-sm",
  },
  {
    status: "evacuating",
    label: "Sedang Mengungsi",
    description: "Sedang bergerak menuju titik kumpul atau pengungsian.",
    buttonClass:
      "bg-accent text-accent-foreground hover:bg-accent/90 border-transparent shadow-sm",
  },
  {
    status: "need_help",
    label: "Butuh Bantuan",
    description: "Memerlukan pertolongan atau penjemputan segera.",
    buttonClass:
      "bg-destructive text-white hover:bg-destructive/90 border-transparent shadow-sm",
  },
];

// ============================================================================
// S-09: Check-in Lokasi (GPS atau Pilih Tempat Tetap)
// ============================================================================

export function CircleCheckinScreen({
  fixedPins,
  locationDenied,
  onLocationDeniedChange,
  onAddFixedPin,
  onBack,
  onSuccess,
}: {
  fixedPins: CircleFixedPinItem[];
  locationDenied: boolean;
  onLocationDeniedChange?: (denied: boolean) => void;
  onAddFixedPin?: () => void;
  onBack: () => void;
  onSuccess: (notice: string) => void;
}) {
  const [gpsPermissionState, setGpsPermissionState] = useState<
    "granted" | "prompt" | "denied" | "unsupported"
  >(locationDenied ? "denied" : "prompt");
  const [submittingKey, setSubmittingKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    detectGeolocationPermission().then((perm) => {
      if (!active) return;
      setGpsPermissionState(perm);
      if (perm === "denied") {
        onLocationDeniedChange?.(true);
      }
    });
    return () => {
      active = false;
    };
  }, [onLocationDeniedChange]);

  const gpsDisabled =
    locationDenied ||
    gpsPermissionState === "denied" ||
    gpsPermissionState === "unsupported";

  async function handleGpsCheckin() {
    if (gpsDisabled || submittingKey) return;
    setSubmittingKey("gps");
    setErrorMsg(null);
    try {
      const gps = await readBrowserGps();
      if (!gps.ok) {
        if (gps.denied) {
          setGpsPermissionState("denied");
          onLocationDeniedChange?.(true);
        }
        setErrorMsg(gps.message);
        return;
      }

      const res = await submitCircleCheckin({
        type: "gps",
        lat: gps.lat,
        lng: gps.lng,
        accuracy_m: gps.accuracy_m,
        recorded_at: new Date().toISOString(),
      });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      onSuccess(
        res.queued
          ? "Check-in disimpan dan akan dikirim saat sinyal kembali."
          : `Check-in terkirim, ${formatClockHHmm()}`,
      );
    } finally {
      setSubmittingKey(null);
    }
  }

  async function handlePinCheckin(pin: CircleFixedPinItem) {
    if (submittingKey) return;
    setSubmittingKey(pin.id);
    setErrorMsg(null);
    try {
      const res = await submitCircleCheckin({
        type: "pin",
        pin_id: pin.id,
      });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      onSuccess(
        res.queued
          ? "Check-in disimpan dan akan dikirim saat sinyal kembali."
          : `Check-in di ${pin.label} terkirim, ${formatClockHHmm()}`,
      );
    } finally {
      setSubmittingKey(null);
    }
  }

  return (
    <div data-screen="S-09" className="mx-auto max-w-xl space-y-4">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Kembali ke peta lingkar"
          onClick={onBack}
        >
          <ArrowLeft className="size-5" />
        </Button>
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-foreground">
            Check-in Lokasi
          </h2>
          <p className="text-xs text-muted-foreground">
            Perbarui posisi Anda sekali ketuk agar keluarga mengetahui kabar terbaru.
          </p>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-semibold text-destructive"
        >
          {errorMsg}
        </div>
      )}

      {/* Opsi 1: Check-in GPS Sekarang */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            {gpsDisabled ? (
              <MapPinOff className="size-4 text-muted-foreground" aria-hidden="true" />
            ) : (
              <Compass className="size-4 text-primary" aria-hidden="true" />
            )}
            <span>Lokasi GPS Sekarang</span>
          </CardTitle>
          <CardDescription>
            {gpsDisabled
              ? "Izin lokasi belum diberikan di browser Anda. Anda tetap bisa check-in dengan memilih tempat di bawah."
              : "Mengirim titik GPS Anda saat ini ke peta keluarga."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <Button
            type="button"
            className="w-full"
            disabled={gpsDisabled || submittingKey !== null}
            onClick={handleGpsCheckin}
          >
            {submittingKey === "gps" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <MapPin className="size-4" aria-hidden="true" />
            )}
            <span>Kirim lokasi saya sekarang</span>
          </Button>
          {gpsDisabled && (
            <p className="text-xs font-semibold text-muted-foreground">
              Status GPS: Izin lokasi belum diberikan. Aktifkan izin lokasi di
              pengaturan browser jika ingin memakai GPS, atau pilih tempat tetap
              di bawah ini.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Opsi 2: Saya di... (Daftar Titik Tetap Keluarga) */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Home className="size-4 text-primary" aria-hidden="true" />
            <span>Saya di… (Pilih Tempat Keluarga)</span>
          </CardTitle>
          <CardDescription>
            Tetap dapat digunakan walaupun izin GPS dimatikan.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {fixedPins.length === 0 ? (
            <div className="space-y-3 rounded-2xl border border-dashed border-border bg-background p-4 text-sm text-muted-foreground">
              <p>
                Belum ada tempat penting tersimpan. Tambahkan tempat seperti{" "}
                <strong className="text-foreground">Rumah</strong> atau{" "}
                <strong className="text-foreground">Ladang</strong> agar seluruh
                anggota keluarga bisa check-in satu ketukan.
              </p>
              {onAddFixedPin && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onAddFixedPin}
                >
                  <Home className="size-4" aria-hidden="true" />
                  <span>Tambahkan tempat seperti Rumah atau Ladang</span>
                </Button>
              )}
            </div>
          ) : (
            <div className="grid gap-2.5">
              {fixedPins.map((pin) => {
                const busy = submittingKey === pin.id;
                return (
                  <Button
                    key={pin.id}
                    type="button"
                    variant="outline"
                    className="h-auto w-full justify-between rounded-2xl px-4 py-3.5 text-left"
                    disabled={submittingKey !== null}
                    onClick={() => handlePinCheckin(pin)}
                  >
                    <span className="flex items-center gap-2.5">
                      <Home className="size-4 shrink-0 text-primary" aria-hidden="true" />
                      <span>
                        <span className="block text-sm font-extrabold text-foreground">
                          Saya di {pin.label}
                        </span>
                        {pin.risk_profile?.status_line && (
                          <span className="block text-xs font-normal text-muted-foreground">
                            {pin.risk_profile.status_line}
                          </span>
                        )}
                      </span>
                    </span>
                    {busy && (
                      <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />
                    )}
                  </Button>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ============================================================================
// S-10: Lapor Kondisi / Status Keselamatan (1-Ketukan Tanpa Teks Bebas)
// ============================================================================

export function CircleSafetyStatusScreen({
  members,
  meId,
  initialMemberId,
  onBack,
  onSuccess,
}: {
  members: CircleMemberStateDto[];
  meId: string;
  initialMemberId?: string;
  onBack: () => void;
  onSuccess: (notice: string) => void;
}) {
  const [targetMemberId, setTargetMemberId] = useState<string>(
    initialMemberId ?? meId,
  );
  const [submittingStatus, setSubmittingStatus] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedMember =
    members.find((m) => m.id === targetMemberId) ??
    members.find((m) => m.id === meId) ??
    members[0];

  async function handleSelectStatus(
    status: "safe" | "evacuating" | "need_help",
  ) {
    if (!selectedMember || submittingStatus) return;
    setSubmittingStatus(status);
    setErrorMsg(null);
    try {
      const res = await submitCircleSafetyStatus({
        member_id: selectedMember.id,
        status,
      });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      const clock = formatClockHHmm(res.data.created_at);
      const who =
        selectedMember.id === meId ? "" : ` (${selectedMember.nickname})`;
      onSuccess(
        res.queued
          ? `Laporan kondisi (${res.data.label}${who}) disimpan dan akan dikirim saat sinyal kembali.`
          : `Status terkirim: ${res.data.label}${who}, ${clock}`,
      );
    } finally {
      setSubmittingStatus(null);
    }
  }

  return (
    <div data-screen="S-10" className="mx-auto max-w-xl space-y-4">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Kembali ke peta lingkar"
          onClick={onBack}
        >
          <ArrowLeft className="size-5" />
        </Button>
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-foreground">
            Lapor Kondisi Keselamatan
          </h2>
          <p className="text-xs text-muted-foreground">
            Ketuk satu tombol kondisi di bawah — langsung terkirim ke seluruh
            keluarga tanpa perlu mengetik.
          </p>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-semibold text-destructive"
        >
          {errorMsg}
        </div>
      )}

      {/* Pemilih Anggota (Saya sendiri atau anggota keluarga lain) */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Untuk Siapa Laporan Ini?</CardTitle>
          <CardDescription>
            Anda dapat melaporkan kondisi diri sendiri atau membantu melaporkan
            anggota keluarga lain (misalnya lansia/anak).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {members.map((m) => {
              const active = m.id === selectedMember?.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setTargetMemberId(m.id)}
                  className={cn(
                    "cursor-pointer rounded-full border px-4 py-2 text-sm font-bold transition-colors",
                    active
                      ? "border-ink bg-ink text-white"
                      : "border-border bg-background text-foreground hover:bg-muted",
                  )}
                >
                  {m.id === meId ? `Saya sendiri (${m.nickname})` : m.nickname}
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* 3 Tombol Kondisi 1-Ketukan (Tanpa Teks Bebas) */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
            <span>
              Bagaimana kondisi{" "}
              {selectedMember?.id === meId
                ? "Anda"
                : selectedMember?.nickname}
              ?
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          {SAFETY_OPTIONS.map((opt) => {
            const busy = submittingStatus === opt.status;
            return (
              <button
                key={opt.status}
                type="button"
                disabled={submittingStatus !== null}
                onClick={() => handleSelectStatus(opt.status)}
                className={cn(
                  "flex w-full cursor-pointer items-center justify-between gap-3 rounded-full border px-5 py-4 text-left transition-opacity disabled:cursor-not-allowed disabled:opacity-60",
                  opt.buttonClass,
                )}
              >
                <div>
                  <span className="block text-base font-extrabold">
                    {opt.label}
                  </span>
                  <span className="block text-xs opacity-90">
                    {opt.description}
                  </span>
                </div>
                {busy && (
                  <Loader2 className="size-5 shrink-0 animate-spin" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}

// ============================================================================
// S-11: Tandai Anggota "Bersama Saya"
// ============================================================================

export function CircleWithMemberScreen({
  members,
  meId,
  meNickname,
  initialSelectedMemberId,
  onBack,
  onSuccess,
}: {
  members: CircleMemberStateDto[];
  meId: string;
  meNickname: string;
  initialSelectedMemberId?: string;
  onBack: () => void;
  onSuccess: (notice: string) => void;
}) {
  const otherMembers = members.filter((m) => m.id !== meId);
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    initialSelectedMemberId && initialSelectedMemberId !== meId
      ? [initialSelectedMemberId]
      : [],
  );
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function toggleMember(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  async function handleSave() {
    if (selectedIds.length === 0 || saving) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const failedNames: string[] = [];
      for (const memberId of selectedIds) {
        const res = await submitCircleCheckin({
          type: "with_member",
          member_id: memberId,
          with_member_id: meId,
        });
        if (!res.ok) {
          const name =
            otherMembers.find((m) => m.id === memberId)?.nickname ?? "anggota";
          failedNames.push(name);
        }
      }

      if (failedNames.length > 0) {
        setErrorMsg(
          `Sebagian penandaan gagal dikirim (${failedNames.join(", ")}). Pastikan posisi Anda sudah tercatat lalu coba lagi.`,
        );
        return;
      }

      const names = selectedIds
        .map((id) => otherMembers.find((m) => m.id === id)?.nickname)
        .filter(Boolean)
        .join(", ");
      onSuccess(
        `${names} ditandai bersama ${meNickname}, ${formatClockHHmm()}`,
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div data-screen="S-11" className="mx-auto max-w-xl space-y-4">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Kembali ke peta lingkar"
          onClick={onBack}
        >
          <ArrowLeft className="size-5" />
        </Button>
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-foreground">
            Tandai Bersama Saya
          </h2>
          <p className="text-xs text-muted-foreground">
            Centang anggota keluarga yang sedang berada di dekat Anda agar
            posisinya di peta mengikuti posisi Anda.
          </p>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-semibold text-destructive"
        >
          {errorMsg}
        </div>
      )}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="size-4 text-primary" aria-hidden="true" />
            <span>Pilih Anggota yang Bersama Anda</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {otherMembers.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border bg-background p-4 text-sm text-muted-foreground">
              Belum ada anggota keluarga lain di lingkar ini.
            </p>
          ) : (
            <div className="space-y-2">
              {otherMembers.map((member) => {
                const checked = selectedIds.includes(member.id);
                return (
                  <label
                    key={member.id}
                    className={cn(
                      "flex cursor-pointer items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 transition-colors",
                      checked
                        ? "border-primary bg-secondary/50"
                        : "border-border bg-background hover:bg-muted/50",
                    )}
                  >
                    <span className="flex items-center gap-3">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => toggleMember(member.id)}
                      />
                      <span>
                        <span className="block text-sm font-extrabold text-foreground">
                          {member.nickname}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {member.location?.source === "with_member" &&
                          member.location.with_member_name
                            ? `Saat ini bersama ${member.location.with_member_name}`
                            : "Posisi akan mengikuti perangkat Anda"}
                        </span>
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          )}

          <Button
            type="button"
            className="w-full"
            disabled={selectedIds.length === 0 || saving}
            onClick={handleSave}
          >
            {saving ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="size-4" aria-hidden="true" />
            )}
            <span>
              Simpan ({selectedIds.length} anggota dipilih)
            </span>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

// ============================================================================
// S-18: Laporan Kondisi Darurat Lingkar (Muncul Otomatis saat Mode Darurat)
// ============================================================================

export function CircleEmergencyReportScreen({
  state,
  onSubmitted,
  onOpenRecommendation,
  onLater,
}: {
  state: CircleStateResponse;
  onSubmitted: (notice: string) => void;
  onOpenRecommendation?: () => void;
  onLater: () => void;
}) {
  const [submittingStatus, setSubmittingStatus] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const volcanoName = state.emergency.volcano_name ?? "Gunung Api Terdekat";
  const reasonText =
    state.emergency.reason ?? "pembaruan aktivitas resmi MAGMA Indonesia";

  async function handleEmergencyReport(
    status: "safe" | "evacuating" | "need_help",
  ) {
    if (submittingStatus) return;
    setSubmittingStatus(status);
    setErrorMsg(null);
    try {
      const res = await submitCircleSafetyStatus({
        member_id: state.me.id,
        status,
      });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }

      // Best-effort kirim GPS terkini agar keluarga melihat lokasi terbaru tanpa memblokir laporan
      void readBrowserGps().then((gps) => {
        if (gps.ok) {
          void sendCircleLocation({
            lat: gps.lat,
            lng: gps.lng,
            accuracy_m: gps.accuracy_m,
          });
        }
      });

      const clock = formatClockHHmm(res.data.created_at);
      onSubmitted(
        res.queued
          ? `Laporan kondisi (${res.data.label}) disimpan dan akan dikirim saat sinyal kembali.`
          : `Status terkirim: ${res.data.label}, ${clock}`,
      );
    } finally {
      setSubmittingStatus(null);
    }
  }

  return (
    <div data-screen="S-18" className="mx-auto max-w-xl space-y-4">
      <Card className="border-destructive/40 bg-destructive/5">
        <CardHeader className="space-y-2 pb-3">
          <Badge variant="danger" className="w-fit gap-1.5 px-3 py-1">
            <AlertTriangle className="size-3.5" aria-hidden="true" />
            <span>Mode Darurat Lingkar Aktif</span>
          </Badge>
          <CardTitle className="text-xl font-extrabold leading-snug text-foreground">
            Aktivitas G. {volcanoName} meningkat ({reasonText}).
          </CardTitle>
          <CardDescription className="text-sm font-semibold text-foreground">
            Bagaimana kondisi Anda saat ini? Ketuk salah satu tombol di bawah
            agar seluruh anggota {state.circle.name} segera menerima kabar Anda.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-3">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-semibold text-destructive"
            >
              {errorMsg}
            </div>
          )}

          <div className="grid gap-3">
            {SAFETY_OPTIONS.map((opt) => {
              const busy = submittingStatus === opt.status;
              return (
                <button
                  key={opt.status}
                  type="button"
                  disabled={submittingStatus !== null}
                  onClick={() => handleEmergencyReport(opt.status)}
                  className={cn(
                    "flex w-full cursor-pointer items-center justify-between gap-3 rounded-full border px-5 py-4 text-left transition-opacity disabled:cursor-not-allowed disabled:opacity-60",
                    opt.buttonClass,
                  )}
                >
                  <div>
                    <span className="block text-base font-extrabold">
                      {opt.label}
                    </span>
                    <span className="block text-xs opacity-90">
                      {opt.description}
                    </span>
                  </div>
                  {busy && (
                    <Loader2 className="size-5 shrink-0 animate-spin" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            {onOpenRecommendation ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onOpenRecommendation}
              >
                <FileText className="size-4" aria-hidden="true" />
                <span>Lihat Rekomendasi Resmi</span>
              </Button>
            ) : (
              <span />
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onLater}
            >
              Nanti
            </Button>
          </div>

          <p className="pt-1 text-[11px] text-muted-foreground">
            Sumber: {OFFICIAL_ATTRIBUTION.provider} ·{" "}
            {OFFICIAL_ATTRIBUTION.disclaimer}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
