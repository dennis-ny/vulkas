import {
  AlertTriangle,
  ArrowLeft,
  Check,
  KeyRound,
  Loader2,
  LogOut,
  Share2,
  Shield,
  Star,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui";
import {
  approveCircleJoinRequest,
  type CirclePendingAdminDto,
  type CircleStateResponse,
  dissolveCurrentCircle,
  formatClockHHmm,
  formatMemberAgeId,
  isLastAdminWithOtherMembers,
  isSelfDeviceChangeRequest,
  leaveCurrentCircle,
  promoteCircleMember,
  rejectCircleJoinRequest,
  removeCircleMember,
  rotateCircleCode,
} from "@/lib/circle-api";
import { cn } from "@/lib/utils";

// ============================================================================
// S-14: Permintaan Bergabung & Pindah HP (Khusus Pengelola ★)
// ============================================================================

function formatRelativeSeenId(iso: string | null): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  return formatMemberAgeId(Math.max(0, Date.now() - ms));
}

export function CircleJoinRequestsScreen({
  requests,
  myNickname,
  onBack,
  onChanged,
}: {
  requests: CirclePendingAdminDto[];
  myNickname: string;
  onBack: () => void;
  onChanged: (notice: string) => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleApprove(req: CirclePendingAdminDto) {
    if (busyId || isSelfDeviceChangeRequest(req, myNickname)) return;
    setBusyId(req.id);
    setErrorMsg(null);
    try {
      const res = await approveCircleJoinRequest(req.id);
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      onChanged(
        req.type === "device_change"
          ? `Pindah HP untuk ${res.memberNickname} disetujui.`
          : `${res.memberNickname} berhasil bergabung ke lingkar.`,
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleReject(req: CirclePendingAdminDto) {
    if (busyId) return;
    setBusyId(req.id);
    setErrorMsg(null);
    try {
      const res = await rejectCircleJoinRequest(req.id);
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      onChanged(`Permintaan dari ${req.nickname} ditolak.`);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div data-screen="S-14" className="mx-auto max-w-xl space-y-4">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-white hover:bg-white/15 hover:text-white"
          aria-label="Kembali"
          onClick={onBack}
        >
          <ArrowLeft className="size-5" />
        </Button>
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-extrabold tracking-tight text-white">
              Permintaan Bergabung
            </h2>
            {requests.length > 0 && (
              <Badge variant="accent">{requests.length}</Badge>
            )}
          </div>
          <p className="text-xs text-white/85">
            Pastikan kode 2 digit di HP mereka sama sebelum menyetujui.
          </p>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-destructive/30 bg-card px-4 py-3 text-sm font-semibold text-destructive shadow-sm"
        >
          {errorMsg}
        </div>
      )}

      {requests.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="p-6 text-center text-sm font-semibold text-muted-foreground">
            Belum ada permintaan.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {requests.map((req) => {
            const selfDeviceChange = isSelfDeviceChangeRequest(req, myNickname);
            const busy = busyId === req.id;
            const oldSeenAge = req.old_device_active_recently
              ? formatRelativeSeenId(req.old_device_last_seen_at)
              : null;

            return (
              <Card key={req.id}>
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="text-base">
                      {req.type === "device_change"
                        ? `${req.nickname} minta pindah ke HP baru`
                        : `${req.nickname} ingin bergabung`}
                    </CardTitle>
                    <Badge
                      variant={
                        req.type === "device_change" ? "warning-soft" : "secondary"
                      }
                    >
                      {req.type === "device_change" ? "Pindah HP" : "Anggota Baru"}
                    </Badge>
                  </div>
                  <CardDescription className="text-xs font-semibold text-foreground">
                    Kode di HP-nya:{" "}
                    <span className="rounded-full bg-accent px-2.5 py-0.5 font-extrabold text-accent-foreground">
                      {req.verification_code}
                    </span>
                    {req.device_label ? ` · ${req.device_label}` : ""} ·{" "}
                    {formatClockHHmm(req.created_at)}
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-3">
                  {req.type === "device_change" && (
                    <p className="text-xs text-muted-foreground">
                      HP lama {req.nickname} akan dikeluarkan setelah disetujui.
                    </p>
                  )}

                  {req.type === "device_change" &&
                    req.old_device_active_recently && (
                      <div
                        role="status"
                        className="flex items-center gap-2 rounded-2xl border border-warning/40 bg-warning/15 px-3 py-2 text-xs font-bold text-foreground"
                      >
                        <AlertTriangle
                          className="size-4 shrink-0 text-warning"
                          aria-hidden="true"
                        />
                        <span>
                          ⚠ HP lama {req.nickname} masih aktif{" "}
                          {oldSeenAge ?? "baru-baru ini"}.
                        </span>
                      </div>
                    )}

                  {selfDeviceChange && (
                    <p className="rounded-2xl bg-muted px-3 py-2 text-xs font-semibold text-muted-foreground">
                      Anda tidak dapat menyetujui pindah HP atas nama sendiri.{" "}
                      <strong className="text-foreground">
                        Minta pengelola lain menyetujui.
                      </strong>
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busyId !== null}
                      onClick={() => handleReject(req)}
                    >
                      {busy ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <X className="size-4" aria-hidden="true" />
                      )}
                      <span>Tolak</span>
                    </Button>
                    <Button
                      type="button"
                      disabled={busyId !== null || selfDeviceChange}
                      onClick={() => handleApprove(req)}
                    >
                      {busy ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Check className="size-4" aria-hidden="true" />
                      )}
                      <span>Setujui</span>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// S-15: Pengaturan Lingkar (Semua Anggota + Tambahan Pengelola ★)
// ============================================================================

export function CircleSettingsScreen({
  state,
  onBack,
  onOpenInvite,
  onOpenJoinRequests,
  onRefresh,
  onLeftOrDissolved,
}: {
  state: CircleStateResponse;
  onBack: () => void;
  onOpenInvite: () => void;
  onOpenJoinRequests: () => void;
  onRefresh: (notice?: string) => Promise<void> | void;
  onLeftOrDissolved: (message: string) => void;
}) {
  const isAdmin = state.me.role === "admin";
  const pendingCount = state.pending_requests?.length ?? 0;
  const nonAdminMembers = state.members.filter((m) => m.role !== "admin");
  const lastAdminBlocked = isLastAdminWithOtherMembers(state);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [promoteOpen, setPromoteOpen] = useState(false);
  const [promoteTargetId, setPromoteTargetId] = useState<string | null>(null);
  const [promoteBusy, setPromoteBusy] = useState(false);

  const [removeTarget, setRemoveTarget] = useState<
    CircleStateResponse["members"][number] | null
  >(null);
  const [removeBusy, setRemoveBusy] = useState(false);

  const [rotateOpen, setRotateOpen] = useState(false);
  const [rotateBusy, setRotateBusy] = useState(false);

  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [leaveBlockedMsg, setLeaveBlockedMsg] = useState<string | null>(null);

  const [dissolveStep, setDissolveStep] = useState<0 | 1 | 2>(0);
  const [dissolveBusy, setDissolveBusy] = useState(false);

  async function handlePromoteConfirm() {
    if (!promoteTargetId || promoteBusy) return;
    setPromoteBusy(true);
    setErrorMsg(null);
    try {
      const res = await promoteCircleMember(promoteTargetId);
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      const targetName =
        state.members.find((m) => m.id === promoteTargetId)?.nickname ??
        "Anggota";
      setPromoteOpen(false);
      setPromoteTargetId(null);
      setLeaveBlockedMsg(null);
      await onRefresh(`${targetName} sekarang menjadi Pengelola lingkar.`);
    } finally {
      setPromoteBusy(false);
    }
  }

  async function handleRemoveConfirm() {
    if (!removeTarget || removeBusy) return;
    setRemoveBusy(true);
    setErrorMsg(null);
    try {
      const res = await removeCircleMember(removeTarget.id);
      if (!res.ok) {
        setRemoveTarget(null);
        setErrorMsg(res.message);
        return;
      }
      const removedName = removeTarget.nickname;
      setRemoveTarget(null);
      await onRefresh(`${removedName} dikeluarkan dari lingkar.`);
    } finally {
      setRemoveBusy(false);
    }
  }

  async function handleRotateConfirm() {
    if (rotateBusy) return;
    setRotateBusy(true);
    setErrorMsg(null);
    try {
      const res = await rotateCircleCode();
      if (!res.ok) {
        setRotateOpen(false);
        setErrorMsg(res.message);
        return;
      }
      setRotateOpen(false);
      await onRefresh(
        `Kode keluarga diganti menjadi ${res.code_display}. Kode lama tidak bisa dipakai lagi.`,
      );
    } finally {
      setRotateBusy(false);
    }
  }

  async function handleLeaveConfirm() {
    if (lastAdminBlocked) {
      setLeaveOpen(false);
      setLeaveBlockedMsg("Tunjuk pengelola lain dulu sebelum keluar.");
      return;
    }
    if (leaveBusy) return;
    setLeaveBusy(true);
    setErrorMsg(null);
    try {
      const res = await leaveCurrentCircle();
      if (!res.ok) {
        setLeaveOpen(false);
        if (res.error === "LAST_ADMIN") {
          setLeaveBlockedMsg("Tunjuk pengelola lain dulu sebelum keluar.");
        } else {
          setErrorMsg(res.message);
        }
        return;
      }
      setLeaveOpen(false);
      onLeftOrDissolved("Anda telah keluar dari lingkar keluarga.");
    } finally {
      setLeaveBusy(false);
    }
  }

  async function handleDissolveFinal() {
    if (dissolveBusy) return;
    setDissolveBusy(true);
    setErrorMsg(null);
    try {
      const res = await dissolveCurrentCircle();
      if (!res.ok) {
        setDissolveStep(0);
        setErrorMsg(res.message);
        return;
      }
      setDissolveStep(0);
      onLeftOrDissolved("Lingkar keluarga telah dibubarkan.");
    } finally {
      setDissolveBusy(false);
    }
  }

  return (
    <div data-screen="S-15" className="mx-auto max-w-xl space-y-4">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-white hover:bg-white/15 hover:text-white"
          aria-label="Kembali ke peta lingkar"
          onClick={onBack}
        >
          <ArrowLeft className="size-5" />
        </Button>
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-white">
            Pengaturan Lingkar
          </h2>
          <p className="text-xs text-white/85">
            {state.circle.name}
            {isAdmin && state.circle.code
              ? ` · Kode keluarga: ${state.circle.code}`
              : ""}
          </p>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-destructive/30 bg-card px-4 py-3 text-sm font-semibold text-destructive shadow-sm"
        >
          {errorMsg}
        </div>
      )}

      {leaveBlockedMsg && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-warning/50 bg-card px-4 py-3 text-xs font-bold text-foreground shadow-sm"
        >
          <span>{leaveBlockedMsg}</span>
          {nonAdminMembers.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setPromoteTargetId(nonAdminMembers[0]!.id);
                setPromoteOpen(true);
              }}
            >
              <UserPlus className="size-3.5" aria-hidden="true" />
              <span>Tambah Pengelola</span>
            </Button>
          )}
        </div>
      )}

      {/* Aksi Pengelola ★ */}
      {isAdmin && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Star className="size-4 fill-current text-accent-foreground" aria-hidden="true" />
              <span>Kelola Lingkar (Pengelola)</span>
            </CardTitle>
            <CardDescription>
              Undang anggota, verifikasi permintaan bergabung, atau atur keamanan
              kode keluarga.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2">
            <Button type="button" variant="accent" onClick={onOpenInvite}>
              <Share2 className="size-4" aria-hidden="true" />
              <span>Undang Keluarga</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={onOpenJoinRequests}
            >
              <UserCheck className="size-4" aria-hidden="true" />
              <span>
                Permintaan Bergabung
                {pendingCount > 0 ? ` (${pendingCount})` : ""}
              </span>
            </Button>

            <Button
              type="button"
              variant="outline"
              disabled={nonAdminMembers.length === 0}
              onClick={() => {
                setPromoteTargetId(nonAdminMembers[0]?.id ?? null);
                setPromoteOpen(true);
              }}
            >
              <UserPlus className="size-4" aria-hidden="true" />
              <span>Tambah Pengelola</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={() => setRotateOpen(true)}
            >
              <KeyRound className="size-4" aria-hidden="true" />
              <span>Ganti Kode Keluarga</span>
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Daftar Anggota */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="size-4 text-primary" aria-hidden="true" />
            <span>Anggota Lingkar ({state.members.length})</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {state.members.map((m) => {
            const seenAge = formatMemberAgeId(
              Math.max(0, Date.now() - Date.parse(m.last_seen_at || "")),
            );
            return (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-background px-4 py-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-extrabold text-foreground">
                      {m.nickname}
                    </span>
                    {m.is_me && (
                      <Badge variant="secondary" className="text-[10px]">
                        Anda
                      </Badge>
                    )}
                    {m.role === "admin" && (
                      <Badge variant="accent" className="text-[10px]">
                        ★ Pengelola
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Terakhir aktif: {seenAge}
                  </p>
                </div>

                {isAdmin && !m.is_me && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    onClick={() => setRemoveTarget(m)}
                  >
                    Keluarkan
                  </Button>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Informasi Privasi */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Shield className="size-4 text-primary" aria-hidden="true" />
            <span>Privasi &amp; Penyimpanan Data</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Nama lingkar, daftar anggota keluarga, dan titik tempat keluarga
            hanya terlihat oleh anggota lingkar ini. Jejak perjalanan dihapus
            dalam 24 jam (disimpan lebih lama saat gunung meningkat
            aktivitasnya). Pemetaan keselamatan darurat di Pusdalops hanya
            memakai titik perangkat anonim sesuai persetujuan lokasi perangkat.
          </p>
        </CardContent>
      </Card>

      {/* Keluar Lingkar & Bubarkan Lingkar */}
      <Card className="border-destructive/25">
        <CardContent
          className={cn(
            "grid gap-2.5 p-4",
            isAdmin ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1",
          )}
        >
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => {
              if (lastAdminBlocked) {
                setLeaveBlockedMsg(
                  "Tunjuk pengelola lain dulu sebelum keluar.",
                );
              } else {
                setLeaveOpen(true);
              }
            }}
          >
            <LogOut className="size-4" aria-hidden="true" />
            <span>Keluar dari Lingkar</span>
          </Button>

          {isAdmin && (
            <Button
              type="button"
              variant="destructive"
              className="w-full"
              onClick={() => setDissolveStep(1)}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              <span>Bubarkan Lingkar</span>
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Dialog Tambah Pengelola */}
      <Dialog open={promoteOpen} onOpenChange={setPromoteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tambah Pengelola Lingkar</DialogTitle>
            <DialogDescription>
              Pilih anggota keluarga yang dipercaya untuk ikut menyetujui
              permintaan bergabung dan mengelola kode keluarga.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            {nonAdminMembers.map((m) => {
              const selected = promoteTargetId === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPromoteTargetId(m.id)}
                  className={
                    selected
                      ? "w-full cursor-pointer rounded-2xl border-2 border-ink bg-secondary/50 px-4 py-3 text-left text-sm font-extrabold text-foreground"
                      : "w-full cursor-pointer rounded-2xl border border-border bg-background px-4 py-3 text-left text-sm font-bold text-foreground hover:bg-muted"
                  }
                >
                  {m.nickname}
                </button>
              );
            })}
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={promoteBusy}
              onClick={() => setPromoteOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              disabled={!promoteTargetId || promoteBusy}
              onClick={handlePromoteConfirm}
            >
              {promoteBusy && (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              )}
              <span>Jadikan Pengelola</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Konfirmasi Keluarkan Anggota */}
      <Dialog
        open={removeTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRemoveTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Keluarkan {removeTarget?.nickname} dari lingkar?
            </DialogTitle>
            <DialogDescription>
              Perangkat {removeTarget?.nickname} tidak akan lagi terhubung ke
              lingkar keluarga ini dan dapat bergabung ulang bila diberi kode
              baru.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={removeBusy}
              onClick={() => setRemoveTarget(null)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={removeBusy}
              onClick={handleRemoveConfirm}
            >
              {removeBusy && (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              )}
              <span>Ya, Keluarkan</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Konfirmasi Ganti Kode Keluarga */}
      <Dialog open={rotateOpen} onOpenChange={setRotateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ganti Kode Keluarga?</DialogTitle>
            <DialogDescription>
              Kode lama tidak bisa dipakai lagi. Anggota yang sudah bergabung
              tetap terhubung, namun undangan baru harus memakai kode yang baru.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={rotateBusy}
              onClick={() => setRotateOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              disabled={rotateBusy}
              onClick={handleRotateConfirm}
            >
              {rotateBusy && (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              )}
              <span>Ya, Ganti Kode</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Konfirmasi Keluar Lingkar */}
      <Dialog open={leaveOpen} onOpenChange={setLeaveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Keluar dari {state.circle.name}?</DialogTitle>
            <DialogDescription>
              Perangkat ini tidak akan lagi menampilkan peta atau menerima status
              dari anggota lingkar ini.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={leaveBusy}
              onClick={() => setLeaveOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={leaveBusy}
              onClick={handleLeaveConfirm}
            >
              {leaveBusy && (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              )}
              <span>Ya, Keluar</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Konfirmasi 2 Langkah: Bubarkan Lingkar */}
      <Dialog
        open={dissolveStep > 0}
        onOpenChange={(open) => {
          if (!open) setDissolveStep(0);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {dissolveStep === 1
                ? `Bubarkan ${state.circle.name}?`
                : "Konfirmasi Akhir Pembubaran Lingkar"}
            </DialogTitle>
            <DialogDescription>
              {dissolveStep === 1
                ? "Semua data lingkar akan dihapus dan seluruh perangkat anggota akan terputus."
                : "Tindakan ini tidak dapat dibatalkan. Semua lokasi, titik tempat, dan riwayat lingkar akan dihapus permanen."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={dissolveBusy}
              onClick={() => setDissolveStep(0)}
            >
              Batal
            </Button>
            {dissolveStep === 1 ? (
              <Button
                type="button"
                variant="destructive"
                onClick={() => setDissolveStep(2)}
              >
                Lanjutkan
              </Button>
            ) : (
              <Button
                type="button"
                variant="destructive"
                disabled={dissolveBusy}
                onClick={handleDissolveFinal}
              >
                {dissolveBusy && (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                )}
                <span>Ya, Bubarkan Permanen</span>
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
