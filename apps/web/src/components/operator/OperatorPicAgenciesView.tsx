import {
  AlertCircle,
  Building2,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";
import { type FormEvent, type KeyboardEvent, useCallback, useEffect, useState } from "react";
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
  Switch,
  toast,
} from "@/components/ui";
import {
  addKeywordChip,
  createOperatorAgency,
  deleteOperatorAgency,
  fetchOperatorAgencies,
  type PicAgencyItem,
  updateOperatorAgency,
  validateAgencyFormInput,
} from "@/lib/operator-pic";
import { cn } from "@/lib/utils";

export interface OperatorPicAgenciesViewProps {
  isAdmin: boolean;
  onUnauthorized: () => void;
}

interface AgencyFormState {
  name: string;
  role: string;
  division: string;
  region_focus: string;
  keywords: string[];
  max_capacity: string;
}

const EMPTY_FORM: AgencyFormState = {
  name: "",
  role: "",
  division: "",
  region_focus: "",
  keywords: [],
  max_capacity: "20",
};

/**
 * S-07 Daftar Instansi PIC & Modal S-08 Tambah / Ubah Instansi (khusus Admin).
 * Operator non-admin hanya melihat daftar dalam mode baca-saja tanpa tombol tambah/ubah/sakelar.
 */
export function OperatorPicAgenciesView({
  isAdmin,
  onUnauthorized,
}: OperatorPicAgenciesViewProps) {
  const [agencies, setAgencies] = useState<PicAgencyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Modal S-08 state (hanya digunakan Admin)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAgency, setEditingAgency] = useState<PicAgencyItem | null>(null);
  const [form, setForm] = useState<AgencyFormState>(EMPTY_FORM);
  const [keywordDraft, setKeywordDraft] = useState("");
  const [keywordError, setKeywordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Dialog konfirmasi nonaktifkan instansi yang masih punya tugas aktif
  const [deactivateTarget, setDeactivateTarget] = useState<PicAgencyItem | null>(
    null,
  );
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PicAgencyItem | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadAgencies = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const res = await fetchOperatorAgencies();
        if (!res.ok) {
          if (res.status === 401) {
            onUnauthorized();
            return;
          }
          setErrorMessage(res.message);
          return;
        }
        setErrorMessage(null);
        setAgencies(res.data.agencies);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onUnauthorized],
  );

  useEffect(() => {
    void loadAgencies(false);
  }, [loadAgencies]);

  const openCreateModal = () => {
    setEditingAgency(null);
    setForm(EMPTY_FORM);
    setKeywordDraft("");
    setKeywordError(null);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (agency: PicAgencyItem) => {
    setEditingAgency(agency);
    setForm({
      name: agency.name,
      role: agency.role,
      division: agency.division ?? "",
      region_focus: agency.region_focus ?? "",
      keywords: [...agency.keywords],
      max_capacity: String(agency.max_capacity),
    });
    setKeywordDraft("");
    setKeywordError(null);
    setFormError(null);
    setModalOpen(true);
  };

  const commitKeywordDraft = () => {
    if (!keywordDraft.trim()) return;
    const res = addKeywordChip(form.keywords, keywordDraft);
    if (!res.ok) {
      setKeywordError(res.message);
      return;
    }
    setKeywordError(null);
    setForm((prev) => ({ ...prev, keywords: res.keywords }));
    setKeywordDraft("");
  };

  const handleKeywordKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      commitKeywordDraft();
    }
  };

  const removeKeyword = (index: number) => {
    setKeywordError(null);
    setForm((prev) => ({
      ...prev,
      keywords: prev.keywords.filter((_, i) => i !== index),
    }));
  };

  const handleSubmitForm = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    // Jika masih ada teks di input kata kunci, coba tambahkan otomatis dulu
    let nextKeywords = form.keywords;
    if (keywordDraft.trim().length > 0) {
      const chipRes = addKeywordChip(nextKeywords, keywordDraft);
      if (!chipRes.ok) {
        setKeywordError(chipRes.message);
        return;
      }
      nextKeywords = chipRes.keywords;
      setForm((prev) => ({ ...prev, keywords: nextKeywords }));
      setKeywordDraft("");
      setKeywordError(null);
    }

    const parsedCapacity = Number(form.max_capacity);
    const validated = validateAgencyFormInput({
      name: form.name,
      role: form.role,
      division: form.division,
      region_focus: form.region_focus,
      keywords: nextKeywords,
      max_capacity: parsedCapacity,
    });

    if (!validated.ok) {
      setFormError(validated.message);
      return;
    }

    setSaving(true);
    try {
      const res = editingAgency
        ? await updateOperatorAgency(editingAgency.id, validated.payload)
        : await createOperatorAgency(validated.payload);

      if (!res.ok) {
        if (res.status === 401) {
          onUnauthorized();
          return;
        }
        setFormError(res.message);
        return;
      }

      toast.success(
        editingAgency
          ? `Instansi "${res.data.agency.name}" berhasil diperbarui.`
          : `Instansi "${res.data.agency.name}" berhasil ditambahkan.`,
      );
      setModalOpen(false);
      await loadAgencies(true);
    } finally {
      setSaving(false);
    }
  };

  const executeToggleActive = async (
    agency: PicAgencyItem,
    nextActive: boolean,
  ) => {
    setTogglingId(agency.id);
    try {
      const res = await updateOperatorAgency(agency.id, { active: nextActive });
      if (!res.ok) {
        if (res.status === 401) {
          onUnauthorized();
          return;
        }
        toast.error(res.message);
        return;
      }
      toast.success(
        nextActive
          ? `Instansi "${agency.name}" diaktifkan kembali.`
          : `Instansi "${agency.name}" dinonaktifkan.`,
      );
      setDeactivateTarget(null);
      await loadAgencies(true);
    } finally {
      setTogglingId(null);
    }
  };

  const handleToggleSwitch = (agency: PicAgencyItem, checked: boolean) => {
    if (!checked && agency.active_count > 0) {
      setDeactivateTarget(agency);
      return;
    }
    void executeToggleActive(agency, checked);
  };

  const handleDeleteAgency = async (agency: PicAgencyItem) => {
    setDeletingId(agency.id);
    try {
      const res = await deleteOperatorAgency(agency.id);
      if (!res.ok) {
        if (res.status === 401) {
          onUnauthorized();
          return;
        }
        toast.error(res.message);
        return;
      }
      toast.success(
        res.data.deleted
          ? `Instansi "${agency.name}" berhasil dihapus.`
          : `Instansi "${agency.name}" dinonaktifkan karena sudah dipakai di penugasan.`,
      );
      setDeleteTarget(null);
      await loadAgencies(true);
    } finally {
      setDeletingId(null);
    }
  };

  const activeCount = agencies.filter((a) => a.active).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-foreground">
            Daftar Instansi PIC
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {isAdmin
              ? "Kelola mandat, kata kunci pencocokan, kapasitas maksimal, dan status aktif instansi. Untuk memberikan akses, buka Kelola Akun lalu pilih Tambah akun."
              : "Daftar instansi penanggung jawab koordinasi kebencanaan (mode baca-saja)."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadAgencies(true)}
            disabled={refreshing}
          >
            {refreshing ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="size-3.5" aria-hidden="true" />
            )}
            <span>Muat ulang</span>
          </Button>
          {isAdmin && (
            <Button type="button" size="sm" onClick={openCreateModal}>
              <Plus className="size-3.5" aria-hidden="true" />
              <span>Tambah instansi</span>
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="outline">{agencies.length} total instansi</Badge>
        <Badge variant="safe">{activeCount} aktif</Badge>
        <Badge variant="outline">
          {agencies.length - activeCount} nonaktif
        </Badge>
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
            onClick={() => void loadAgencies(true)}
          >
            Coba lagi
          </Button>
        </div>
      )}

      {loading && agencies.length === 0 ? (
        <Card className="border-border">
          <CardContent className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            <span>Memuat daftar instansi PIC…</span>
          </CardContent>
        </Card>
      ) : agencies.length === 0 ? (
        <Card className="border-border">
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Belum ada instansi PIC yang terdaftar.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {agencies.map((agency) => (
            <Card
              key={agency.id}
              className={cn(
                "border-border",
                !agency.active && "bg-muted/40 opacity-85",
              )}
            >
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Building2
                        className="size-4 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                      <CardTitle className="text-base text-foreground">
                        {agency.name}
                      </CardTitle>
                      <Badge variant={agency.active ? "safe" : "outline"}>
                        {agency.active ? "Aktif" : "Nonaktif"}
                      </Badge>
                    </div>
                    <CardDescription className="mt-1.5 text-xs text-foreground/80">
                      {agency.role}
                    </CardDescription>
                  </div>

                  {isAdmin && (
                    <div className="flex shrink-0 items-center gap-2">
                      <Switch
                        checked={agency.active}
                        disabled={togglingId === agency.id}
                        aria-label={`Status aktif ${agency.name}`}
                        onCheckedChange={(checked) =>
                          handleToggleSwitch(agency, checked)
                        }
                      />
                    </div>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-3 pt-0 text-xs">
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
                  <span>
                    Bidang:{" "}
                    <strong className="text-foreground">
                      {agency.division ?? "—"}
                    </strong>
                  </span>
                  <span>
                    Wilayah:{" "}
                    <strong className="text-foreground">
                      {agency.region_focus ?? "Nasional"}
                    </strong>
                  </span>
                  <span>
                    Kapasitas:{" "}
                    <strong className="text-foreground tabular-nums">
                      {agency.active_count} / {agency.max_capacity}
                    </strong>{" "}
                    tugas aktif
                  </span>
                </div>

                <div>
                  <p className="mb-1.5 font-semibold text-muted-foreground">
                    Kata kunci mandat ({agency.keywords.length})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {agency.keywords.map((kw) => (
                      <Badge
                        key={kw}
                        variant="outline"
                        className="bg-background text-[11px] font-medium"
                      >
                        {kw}
                      </Badge>
                    ))}
                  </div>
                </div>

                {isAdmin && (
                  <div className="flex justify-end gap-2 border-t border-border/70 pt-3">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openEditModal(agency)}
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                      <span>Ubah</span>
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={deletingId === agency.id}
                      onClick={() => setDeleteTarget(agency)}
                    >
                      <span>Hapus</span>
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Modal S-08 Tambah / Ubah Instansi (khusus Admin) */}
      {isAdmin && (
        <Dialog
          open={modalOpen}
          onOpenChange={(open) => {
            if (!saving) setModalOpen(open);
          }}
        >
          <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {editingAgency ? "Ubah Instansi PIC" : "Tambah Instansi PIC"}
              </DialogTitle>
              <DialogDescription>
                Kata kunci mandat dipakai aturan lokal dan AI untuk mencocokkan
                poin rekomendasi. Perubahan berlaku untuk usulan berikutnya.
                {!editingAgency && " Menambah instansi tidak otomatis membuat akun petugas."}
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={(e) => void handleSubmitForm(e)} className="space-y-4">
              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-[16px] border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs font-semibold text-destructive"
                >
                  <AlertCircle
                    className="mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{formError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="agency-name"
                  className="block text-xs font-bold text-foreground"
                >
                  Nama instansi <span className="text-destructive">*</span>
                </label>
                <Input
                  id="agency-name"
                  value={form.name}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, name: e.target.value }))
                  }
                  placeholder="Contoh: PMI / Tagana Kemensos"
                  maxLength={60}
                  required
                />
                <p className="text-[11px] text-muted-foreground">
                  Unik, maksimal 60 karakter ({form.name.trim().length}/60).
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="agency-role"
                  className="block text-xs font-bold text-foreground"
                >
                  Mandat atau peran utama{" "}
                  <span className="text-destructive">*</span>
                </label>
                <Input
                  id="agency-role"
                  value={form.role}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, role: e.target.value }))
                  }
                  placeholder="Contoh: Dapur umum, logistik pengungsian, dan layanan sosial darurat"
                  maxLength={120}
                  required
                />
                <p className="text-[11px] text-muted-foreground">
                  Maksimal 120 karakter ({form.role.trim().length}/120).
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="agency-division"
                    className="block text-xs font-bold text-foreground"
                  >
                    Bidang (opsional)
                  </label>
                  <Input
                    id="agency-division"
                    value={form.division}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, division: e.target.value }))
                    }
                    placeholder="Contoh: Logistik & Sosial"
                    maxLength={80}
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="agency-region"
                    className="block text-xs font-bold text-foreground"
                  >
                    Wilayah kerja (opsional)
                  </label>
                  <Input
                    id="agency-region"
                    value={form.region_focus}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        region_focus: e.target.value,
                      }))
                    }
                    placeholder="Contoh: Nasional"
                    maxLength={80}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="agency-capacity"
                  className="block text-xs font-bold text-foreground"
                >
                  Kapasitas maksimal tugas aktif{" "}
                  <span className="text-destructive">*</span>
                </label>
                <Input
                  id="agency-capacity"
                  type="number"
                  min={1}
                  max={100}
                  step={1}
                  value={form.max_capacity}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      max_capacity: e.target.value,
                    }))
                  }
                  required
                />
                <p className="text-[11px] text-muted-foreground">
                  Bilangan bulat 1–100.
                </p>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="agency-keyword-input"
                  className="block text-xs font-bold text-foreground"
                >
                  Kata kunci mandat ({form.keywords.length}/20){" "}
                  <span className="text-destructive">*</span>
                </label>
                <div className="flex gap-2">
                  <Input
                    id="agency-keyword-input"
                    value={keywordDraft}
                    onChange={(e) => {
                      setKeywordDraft(e.target.value);
                      if (keywordError) setKeywordError(null);
                    }}
                    onKeyDown={handleKeywordKeyDown}
                    placeholder="Ketik kata kunci lalu tekan Enter"
                    maxLength={40}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={commitKeywordDraft}
                  >
                    Tambah
                  </Button>
                </div>
                {keywordError && (
                  <p className="text-xs font-semibold text-destructive">
                    {keywordError}
                  </p>
                )}
                {form.keywords.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {form.keywords.map((kw, idx) => (
                      <span
                        key={kw}
                        className="inline-flex items-center gap-1 rounded-full border border-border bg-tint-blue px-3 py-1 text-xs font-semibold text-foreground"
                      >
                        <span>{kw}</span>
                        <button
                          type="button"
                          onClick={() => removeKeyword(idx)}
                          aria-label={`Hapus kata kunci ${kw}`}
                          className="cursor-pointer rounded-full p-0.5 text-muted-foreground hover:bg-background hover:text-destructive"
                        >
                          <X className="size-3" aria-hidden="true" />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-muted-foreground">
                    Minimal 1 kata kunci, maksimal 20 item (masing-masing maks.
                    40 karakter).
                  </p>
                )}
              </div>

              <DialogFooter className="gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setModalOpen(false)}
                  disabled={saving}
                >
                  Batal
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving && (
                    <Loader2
                      className="size-3.5 animate-spin"
                      aria-hidden="true"
                    />
                  )}
                  <span>Simpan</span>
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {/* Dialog konfirmasi nonaktifkan instansi yang masih punya tugas aktif */}
      {isAdmin && (
        <Dialog
          open={Boolean(deactivateTarget)}
          onOpenChange={(open) => {
            if (!open && !togglingId) setDeactivateTarget(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Nonaktifkan Instansi?</DialogTitle>
              <DialogDescription>
                {deactivateTarget
                  ? `${deactivateTarget.name} masih menangani ${deactivateTarget.active_count} tugas aktif. Instansi nonaktif tidak dipakai di usulan baru, tetapi penugasan yang ada tidak berubah.`
                  : ""}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeactivateTarget(null)}
                disabled={Boolean(togglingId)}
              >
                Batal
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={Boolean(togglingId)}
                onClick={() => {
                  if (deactivateTarget) {
                    void executeToggleActive(deactivateTarget, false);
                  }
                }}
              >
                {togglingId && (
                  <Loader2
                    className="size-3.5 animate-spin"
                    aria-hidden="true"
                  />
                )}
                <span>Ya, Nonaktifkan</span>
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Dialog konfirmasi hapus instansi */}
      {isAdmin && (
        <Dialog
          open={Boolean(deleteTarget)}
          onOpenChange={(open) => {
            if (!open && !deletingId) setDeleteTarget(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Hapus Instansi?</DialogTitle>
              <DialogDescription>
                Instansi{" "}
                <strong className="text-foreground">
                  {deleteTarget?.name}
                </strong>{" "}
                akan dihapus permanen jika belum pernah dipakai pada penugasan,
                atau dinonaktifkan jika sudah memiliki riwayat penugasan.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeleteTarget(null)}
                disabled={Boolean(deletingId)}
              >
                Batal
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => deleteTarget && void handleDeleteAgency(deleteTarget)}
                disabled={Boolean(deletingId)}
              >
                {deletingId && (
                  <Loader2
                    className="size-3.5 animate-spin"
                    aria-hidden="true"
                  />
                )}
                <span>Ya, Hapus</span>
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
