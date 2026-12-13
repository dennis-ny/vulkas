import {
  AlertCircle,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Shield,
  ShieldAlert,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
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
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  toast,
} from "@/components/ui";
import {
  createOperatorUser,
  fetchOperatorUsers,
  fetchOperatorAgencies,
  type PicAgencyItem,
  formatDateTimeWibId,
  type OperatorAccountItem,
  type OperatorAccountRole,
  updateOperatorUser,
} from "@/lib/operator-pic";
import { cn } from "@/lib/utils";

export interface OperatorPicUsersViewProps {
  isAdmin: boolean;
  currentOperatorId: string;
  onUnauthorized: () => void;
}

const MIN_PASSWORD_LEN = 12;

type ConfirmAction =
  | { type: "toggle_active"; user: OperatorAccountItem; nextDisabled: boolean }
  | { type: "change_role"; user: OperatorAccountItem; nextRole: OperatorAccountRole };

/**
 * S-11 Kelola Akun (khusus Admin).
 * Menampilkan daftar akun operator, tambah operator baru, reset kata sandi,
 * ubah peran (Admin/Operator), dan aktifkan/nonaktifkan akun.
 */
export function OperatorPicUsersView({
  isAdmin,
  currentOperatorId,
  onUnauthorized,
}: OperatorPicUsersViewProps) {
  const [users, setUsers] = useState<OperatorAccountItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Dialog Tambah akun
  const [createOpen, setCreateOpen] = useState(false);
  const [newDisplayName, setNewDisplayName] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [agencyId, setAgencyId] = useState("");
  const [agencies, setAgencies] = useState<PicAgencyItem[]>([]);
  const [newRole, setNewRole] = useState<OperatorAccountRole>("operator");
  const [newPassword, setNewPassword] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Dialog Reset Kata Sandi
  const [resetTarget, setResetTarget] = useState<OperatorAccountItem | null>(
    null,
  );
  const [resetPassword, setResetPassword] = useState("");
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  // Dialog Konfirmasi Peran / Aktif-Nonaktif
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [acting, setActing] = useState(false);

  const loadUsers = useCallback(
    async (isManualRefresh = false) => {
      if (!isAdmin) return;
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const res = await fetchOperatorUsers();
        if (!res.ok) {
          if (res.status === 401) {
            onUnauthorized();
            return;
          }
          setErrorMessage(res.message);
          return;
        }
        setErrorMessage(null);
        setUsers(res.data.users);
        const list = await fetchOperatorAgencies();
        if (list.ok) setAgencies(list.data.agencies);
        else setErrorMessage(list.message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isAdmin, onUnauthorized],
  );

  useEffect(() => {
    void loadUsers(false);
  }, [loadUsers]);

  // Guard untuk operator non-admin
  if (!isAdmin) {
    return (
      <Card className="border-border">
        <CardContent className="flex items-center gap-3 py-10 text-sm text-foreground">
          <ShieldAlert
            className="size-5 shrink-0 text-destructive"
            aria-hidden="true"
          />
          <p className="font-semibold">
            Hanya admin yang bisa membuka halaman ini.
          </p>
        </CardContent>
      </Card>
    );
  }

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    if (newRole === "instansi" && !agencyId) {
      setCreateError("Pilih instansi aktif untuk akun ini.");
      return;
    }
    if (newPassword.length < MIN_PASSWORD_LEN) {
      setCreateError(`Kata sandi minimal ${MIN_PASSWORD_LEN} karakter.`);
      return;
    }

    setCreating(true);
    try {
      const res = await createOperatorUser({
        display_name: newDisplayName.trim(),
        username: newUsername.trim().toLowerCase(),
        role: newRole,
        agency_id: newRole === "instansi" ? agencyId : undefined,
        password: newPassword,
      });
      if (!res.ok) {
        if (res.status === 401) {
          onUnauthorized();
          return;
        }
        setCreateError(res.message);
        return;
      }
      toast.success(`Akun "${res.data.user.display_name}" berhasil dibuat.`);
      setCreateOpen(false);
      setNewDisplayName("");
      setNewUsername("");
      setNewRole("operator");
      setAgencyId("");
      setNewPassword("");
      await loadUsers(true);
    } finally {
      setCreating(false);
    }
  };

  const handleResetSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetError(null);

    if (resetPassword.length < MIN_PASSWORD_LEN) {
      setResetError(`Kata sandi minimal ${MIN_PASSWORD_LEN} karakter.`);
      return;
    }

    setResetting(true);
    try {
      const res = await updateOperatorUser(resetTarget.id, {
        password: resetPassword,
      });
      if (!res.ok) {
        if (res.status === 401) {
          onUnauthorized();
          return;
        }
        setResetError(res.message);
        return;
      }
      toast.success(
        `Kata sandi "${resetTarget.display_name}" diatur ulang. Semua sesi aktifnya telah dikeluarkan.`,
      );
      setResetTarget(null);
      setResetPassword("");
      await loadUsers(true);
    } finally {
      setResetting(false);
    }
  };

  const handleExecuteConfirm = async () => {
    if (!confirmAction) return;
    setActing(true);
    try {
      const payload =
        confirmAction.type === "toggle_active"
          ? { disabled: confirmAction.nextDisabled }
          : { role: confirmAction.nextRole };
      const res = await updateOperatorUser(confirmAction.user.id, payload);
      if (!res.ok) {
        if (res.status === 401) {
          onUnauthorized();
          return;
        }
        toast.error(res.message);
        setConfirmAction(null);
        return;
      }
      if (confirmAction.type === "toggle_active") {
        toast.success(
          confirmAction.nextDisabled
            ? `Akun "${confirmAction.user.display_name}" dinonaktifkan dan seluruh sesinya dikeluarkan.`
            : `Akun "${confirmAction.user.display_name}" diaktifkan kembali.`,
        );
      } else {
        toast.success(
          `Peran "${confirmAction.user.display_name}" diubah menjadi ${confirmAction.nextRole === "admin" ? "Admin" : "Operator"}.`,
        );
      }
      setConfirmAction(null);
      await loadUsers(true);
    } finally {
      setActing(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-foreground">
            Kelola Akun
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Buat akun terpisah untuk setiap petugas Pusdalops atau instansi. Menonaktifkan akun
            atau mengatur ulang kata sandi langsung mengeluarkan seluruh sesi
            milik pengguna tersebut.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadUsers(true)}
            disabled={refreshing}
          >
            {refreshing ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="size-3.5" aria-hidden="true" />
            )}
            <span>Muat ulang</span>
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setNewPassword("");
              setNewUsername("");
              setNewDisplayName("");
              setNewRole("operator");
              setAgencyId("");
              setCreateError(null);
              setCreateOpen(true);
            }}
          >
            <Plus className="size-3.5" aria-hidden="true" />
            <span>Tambah akun</span>
          </Button>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-[20px] border border-destructive/35 bg-destructive/10 px-4 py-3 text-sm text-foreground"
        >
          <div className="flex items-center gap-2">
            <AlertCircle
              className="size-4 shrink-0 text-destructive"
              aria-hidden="true"
            />
            <span>{errorMessage}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadUsers(true)}
          >
            Coba lagi
          </Button>
        </div>
      )}

      <Card className="border-border">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="size-4 text-primary" aria-hidden="true" />
            <span>Daftar Akun ({users.length})</span>
          </CardTitle>
          <CardDescription>
            Minimal harus ada 1 admin aktif. Admin tidak dapat menonaktifkan
            atau menurunkan perannya sendiri.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading && users.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              <span>Memuat daftar akun…</span>
            </div>
          ) : users.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Belum ada akun terdaftar.
            </p>
          ) : (
            <div className="space-y-3">
              {users.map((user) => {
                const isSelf = user.id === currentOperatorId;
                const isDisabled = user.disabled_at !== null;
                return (
                  <div
                    key={user.id}
                    className={cn(
                      "flex flex-col gap-3 rounded-[24px] border border-border bg-card p-4 lg:flex-row lg:items-center lg:justify-between",
                      isSelf && "border-primary/25 bg-secondary/40",
                      isDisabled && "bg-muted/40 opacity-85",
                    )}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-foreground">
                          {user.display_name}
                        </span>
                        <span className="text-xs font-medium text-muted-foreground">
                          @{user.username}
                        </span>
                        <Badge
                          variant={user.role === "admin" ? "primary" : "outline"}
                        >
                          {user.role === "instansi" ? "Instansi · " + (agencies.find(a => a.id === user.agency_id)?.name ?? user.agency_id ?? "Belum terhubung") : user.role === "admin" ? "Admin" : "Operator"}
                        </Badge>
                        <Badge variant={isDisabled ? "danger" : "safe"}>
                          {isDisabled ? "Nonaktif" : "Aktif"}
                        </Badge>
                        {isSelf && (
                          <Badge variant="warning">Akun Anda</Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Terakhir aktif:{" "}
                        <strong className="text-foreground">
                          {user.last_seen_at
                            ? formatDateTimeWibId(user.last_seen_at, "WIB")
                            : "Belum pernah masuk"}
                        </strong>
                      </p>
                      {isSelf && (
                        <p className="text-[11px] font-medium text-muted-foreground">
                          Untuk mengubah peran atau menonaktifkan akun Anda
                          sendiri, minta admin lain melakukan ini.
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setResetTarget(user);
                          setResetPassword("");
                          setResetError(null);
                        }}
                      >
                        <KeyRound className="size-3.5" aria-hidden="true" />
                        <span>Atur ulang kata sandi</span>
                      </Button>

                      {user.role !== "instansi" && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isSelf}
                        title={
                          isSelf ? "Minta admin lain melakukan ini." : undefined
                        }
                        onClick={() =>
                          setConfirmAction({
                            type: "change_role",
                            user,
                            nextRole:
                              user.role === "admin" ? "operator" : "admin",
                          })
                        }
                      >
                        <Shield className="size-3.5" aria-hidden="true" />
                        <span>
                          {user.role === "admin"
                            ? "Jadikan Operator"
                            : "Jadikan Admin"}
                        </span>
                      </Button>
                      )}

                      <Button
                        type="button"
                        variant={isDisabled ? "outline" : "destructive"}
                        size="sm"
                        disabled={isSelf}
                        title={
                          isSelf ? "Minta admin lain melakukan ini." : undefined
                        }
                        onClick={() =>
                          setConfirmAction({
                            type: "toggle_active",
                            user,
                            nextDisabled: !isDisabled,
                          })
                        }
                      >
                        {isDisabled ? (
                          <UserCheck className="size-3.5" aria-hidden="true" />
                        ) : (
                          <UserX className="size-3.5" aria-hidden="true" />
                        )}
                        <span>{isDisabled ? "Aktifkan" : "Nonaktifkan"}</span>
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Dialog Tambah akun */}
      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          if (!creating) setCreateOpen(open);
        }}
      >
        <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Tambah akun</DialogTitle>
            <DialogDescription>
              Pilih peran sesuai tanggung jawab pemilik akun.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreateSubmit(e)} className="space-y-4">
            {createError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[16px] border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs font-semibold text-destructive"
              >
                <AlertCircle
                  className="mt-0.5 size-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{createError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="op-display-name"
                className="block text-xs font-bold text-foreground"
              >
                Nama tampilan <span className="text-destructive">*</span>
              </label>
              <Input
                id="op-display-name"
                value={newDisplayName}
                onChange={(e) => setNewDisplayName(e.target.value)}
                placeholder="Contoh: Sari Rahma"
                maxLength={80}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="op-username"
                className="block text-xs font-bold text-foreground"
              >
                Nama pengguna <span className="text-destructive">*</span>
              </label>
              <Input
                id="op-username"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="Contoh: sari.rahma"
                autoComplete="off"
                maxLength={32}
                required
              />
              <p className="text-[11px] text-muted-foreground">
                3–32 karakter (huruf, angka, titik, garis bawah, atau tanda
                hubung).
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="op-role"
                className="block text-xs font-bold text-foreground"
              >
                Peran
              </label>
              <Select
                value={newRole}
                onValueChange={(val) => setNewRole(val as OperatorAccountRole)}
              >
                <SelectTrigger id="op-role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="instansi">Instansi</SelectItem>
                  <SelectItem value="operator">Operator</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {newRole === "instansi" && (
              <div className="space-y-1.5">
                <label htmlFor="op-agency" className="text-xs font-bold">Instansi</label>
                <Select value={agencyId} onValueChange={setAgencyId}>
                  <SelectTrigger id="op-agency"><SelectValue placeholder="Pilih instansi aktif" /></SelectTrigger>
                  <SelectContent>
                    {agencies.filter(a => a.active).map(a => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">Akun ini hanya dapat melihat penugasan instansi yang dipilih. Instansi tidak bisa diganti setelah akun dibuat.</p>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="op-password"
                className="block text-xs font-bold text-foreground"
              >
                Kata sandi awal <span className="text-destructive">*</span>
              </label>
              <Input
                id="op-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimal 12 karakter"
                minLength={MIN_PASSWORD_LEN}
                required
              />
              <p className="text-[11px] text-muted-foreground">
                Minimal {MIN_PASSWORD_LEN} karakter.
              </p>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
                disabled={creating}
              >
                Batal
              </Button>
              <Button type="submit" disabled={creating}>
                {creating && (
                  <Loader2
                    className="size-3.5 animate-spin"
                    aria-hidden="true"
                  />
                )}
                <span>Simpan Akun</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Atur Ulang Kata Sandi */}
      <Dialog
        open={Boolean(resetTarget)}
        onOpenChange={(open) => {
          if (!open && !resetting) setResetTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Atur Ulang Kata Sandi</DialogTitle>
            <DialogDescription>
              {resetTarget
                ? `Atur ulang kata sandi untuk ${resetTarget.display_name} (@${resetTarget.username}). Semua sesi pengguna tersebut akan ikut keluar.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleResetSubmit(e)} className="space-y-4">
            {resetError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[16px] border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs font-semibold text-destructive"
              >
                <AlertCircle
                  className="mt-0.5 size-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{resetError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="op-reset-password"
                className="block text-xs font-bold text-foreground"
              >
                Kata sandi baru <span className="text-destructive">*</span>
              </label>
              <Input
                id="op-reset-password"
                type="password"
                autoComplete="new-password"
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                placeholder="Minimal 12 karakter"
                minLength={MIN_PASSWORD_LEN}
                required
              />
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setResetTarget(null)}
                disabled={resetting}
              >
                Batal
              </Button>
              <Button type="submit" disabled={resetting}>
                {resetting && (
                  <Loader2
                    className="size-3.5 animate-spin"
                    aria-hidden="true"
                  />
                )}
                <span>Simpan Kata Sandi</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Konfirmasi Aktif/Nonaktif atau Ubah Peran */}
      <Dialog
        open={Boolean(confirmAction)}
        onOpenChange={(open) => {
          if (!open && !acting) setConfirmAction(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {confirmAction?.type === "toggle_active"
                ? confirmAction.nextDisabled
                  ? "Nonaktifkan Akun?"
                  : "Aktifkan Akun?"
                : confirmAction?.nextRole === "admin"
                  ? "Jadikan Admin?"
                  : "Jadikan Operator?"}
            </DialogTitle>
            <DialogDescription>
              {confirmAction?.type === "toggle_active"
                ? confirmAction.nextDisabled
                  ? `Menonaktifkan ${confirmAction.user.display_name} (@${confirmAction.user.username}) akan langsung mengeluarkan semua sesi aktifnya.`
                  : `Akun ${confirmAction.user.display_name} (@${confirmAction.user.username}) akan dapat masuk kembali ke Dashboard Pusdalops.`
                : confirmAction?.nextRole === "admin"
                  ? `${confirmAction.user.display_name} akan mendapat akses Admin untuk mengelola instansi PIC, akun operator, dan Simulasi Drill.`
                  : `Akses Admin milik ${confirmAction?.user.display_name} akan diturunkan menjadi Operator biasa.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmAction(null)}
              disabled={acting}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant={
                confirmAction?.type === "toggle_active" &&
                confirmAction.nextDisabled
                  ? "destructive"
                  : "default"
              }
              disabled={acting}
              onClick={() => void handleExecuteConfirm()}
            >
              {acting && (
                <Loader2
                  className="size-3.5 animate-spin"
                  aria-hidden="true"
                />
              )}
              <span>Ya, Lanjutkan</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
