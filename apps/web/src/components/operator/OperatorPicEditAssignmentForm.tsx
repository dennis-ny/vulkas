import {
  AlertTriangle,
  Check,
  Loader2,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";
import { type SyntheticEvent, useEffect, useMemo, useState } from "react";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  toast,
} from "@/components/ui";
import {
  fetchOperatorAgencies,
  fetchOperatorWorkload,
  type PicAgencyItem,
  type PicRecommendationDetailResponse,
  type PicWorkloadItem,
  SLA_PRESET_OPTIONS,
  type UpdateAssignmentExtraActionInput,
  updateOperatorAssignment,
  validateEditAssignmentDraft,
  type WorkPriority,
} from "@/lib/operator-pic";
import { cn } from "@/lib/utils";

const PRIORITY_OPTIONS: readonly WorkPriority[] = [
  "Kritis",
  "Tinggi",
  "Sedang",
  "Rendah",
];
const NO_AGENCY_VALUE = "__NONE__";
const SLA_OTHER_VALUE = "__OTHER__";

export interface OperatorPicEditAssignmentFormProps {
  detail: PicRecommendationDetailResponse;
  onCancel: () => void;
  onSaved: (message: string) => void;
  onReloadDetail: () => void;
  onUnauthorized: () => void;
}

/**
 * Layar S-05: Form Ubah Penugasan (menggantikan kartu kanan pada S-03).
 * Menjaga seluruh nilai isian tetap utuh bila terjadi error jaringan atau konflik versi 409.
 */
export function OperatorPicEditAssignmentForm({
  detail,
  onCancel,
  onSaved,
  onReloadDetail,
  onUnauthorized,
}: OperatorPicEditAssignmentFormProps) {
  const { recommendation: rec, assignment } = detail;

  const [agencies, setAgencies] = useState<PicAgencyItem[]>([]);
  const [workloadMap, setWorkloadMap] = useState<
    Record<string, PicWorkloadItem>
  >({});
  const [loadingAgencies, setLoadingAgencies] = useState(true);

  const initialPrimary = assignment?.primary_agency_id ?? "";
  const initialSupport = assignment?.support_agency_ids ?? [];
  const initialPriority: WorkPriority =
    assignment?.priority ?? rec.priority ?? "Sedang";
  const initialSla = assignment?.sla_target ?? "Cepat (< 4 jam)";
  const isPresetSla = (SLA_PRESET_OPTIONS as readonly string[]).includes(
    initialSla,
  );

  const initialPoints: (string | null)[] = useMemo(() => {
    const pts = rec.recommendation_points;
    if (assignment && assignment.point_owners.length === pts.length) {
      return [...assignment.point_owners];
    }
    return pts.map((_, idx) => assignment?.point_owners[idx] ?? null);
  }, [rec.recommendation_points, assignment]);

  const initialExtras: UpdateAssignmentExtraActionInput[] = useMemo(
    () =>
      (assignment?.extra_actions ?? []).map((ex) => ({
        agency_id: ex.agency_id,
        text: ex.text,
      })),
    [assignment],
  );

  const [primaryAgencyId, setPrimaryAgencyId] = useState(initialPrimary);
  const [supportAgencyIds, setSupportAgencyIds] =
    useState<string[]>(initialSupport);
  const [priority, setPriority] = useState<WorkPriority>(initialPriority);
  const [slaPreset, setSlaPreset] = useState<string>(
    isPresetSla ? initialSla : SLA_OTHER_VALUE,
  );
  const [slaCustom, setSlaCustom] = useState<string>(
    isPresetSla ? "" : initialSla,
  );
  const [pointOwners, setPointOwners] =
    useState<(string | null)[]>(initialPoints);
  const [extraActions, setExtraActions] =
    useState<UpdateAssignmentExtraActionInput[]>(initialExtras);
  const [note, setNote] = useState<string>(assignment?.note ?? "");

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isConflict, setIsConflict] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadMeta() {
      setLoadingAgencies(true);
      const [agRes, wlRes] = await Promise.all([
        fetchOperatorAgencies(),
        fetchOperatorWorkload(),
      ]);
      if (!active) return;

      if (!agRes.ok) {
        if (agRes.status === 401) {
          onUnauthorized();
          return;
        }
      } else {
        const activeAgencies = agRes.data.agencies.filter((a) => a.active);
        setAgencies(activeAgencies);
        if (!primaryAgencyId && activeAgencies[0]) {
          setPrimaryAgencyId(activeAgencies[0].id);
        }
      }

      if (wlRes.ok) {
        const map: Record<string, PicWorkloadItem> = {};
        for (const item of wlRes.data.items) {
          map[item.agency_id] = item;
        }
        setWorkloadMap(map);
      }
      setLoadingAgencies(false);
    }
    void loadMeta();
    return () => {
      active = false;
    };
  }, [onUnauthorized, primaryAgencyId]);

  function handlePrimaryChange(nextId: string) {
    setPrimaryAgencyId(nextId);
    setSupportAgencyIds((prev) => prev.filter((id) => id !== nextId));
  }

  function handleToggleSupport(agencyId: string) {
    if (agencyId === primaryAgencyId) return;
    setSupportAgencyIds((prev) => {
      if (prev.includes(agencyId)) {
        return prev.filter((id) => id !== agencyId);
      }
      if (prev.length >= 3) {
        toast.info("Instansi pendukung maksimal 3.");
        return prev;
      }
      return [...prev, agencyId];
    });
  }

  function handleAddExtraAction() {
    if (extraActions.length >= 5) return;
    const defaultAgency = agencies[0]?.id ?? primaryAgencyId ?? "";
    setExtraActions((prev) => [
      ...prev,
      { agency_id: defaultAgency, text: "" },
    ]);
  }

  async function handleSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting || !assignment) return;

    const effectiveSla =
      slaPreset === SLA_OTHER_VALUE ? slaCustom.trim() : slaPreset;

    const draft = {
      primary_agency_id: primaryAgencyId,
      support_agency_ids: supportAgencyIds,
      priority,
      sla_target: effectiveSla,
      point_owners: pointOwners,
      extra_actions: extraActions.map((ex) => ({
        agency_id: ex.agency_id,
        text: ex.text.trim(),
      })),
      note: note.trim() ? note.trim() : null,
    };

    const validationError = validateEditAssignmentDraft(draft);
    if (validationError) {
      setSubmitError(validationError);
      setIsConflict(false);
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    setIsConflict(false);

    const res = await updateOperatorAssignment(rec.id, {
      version: assignment.version,
      ...draft,
    });
    setSubmitting(false);

    if (!res.ok) {
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      setIsConflict(res.status === 409 && res.error === "VERSION_CONFLICT");
      setSubmitError(res.message);
      return;
    }

    onSaved("Penugasan disimpan dan disetujui.");
  }

  return (
    <Card className="border-border" data-screen="S-05">
      <CardHeader>
        <CardTitle className="text-lg font-extrabold text-foreground">
          Ubah Penugasan
        </CardTitle>
      </CardHeader>

      <CardContent>
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
          {submitError && (
            <div
              role="alert"
              className="space-y-2 rounded-2xl border border-destructive/40 bg-destructive/10 px-3.5 py-3 text-xs text-foreground"
            >
              <div className="flex items-start gap-2 font-semibold">
                <AlertTriangle
                  className="mt-0.5 size-4 shrink-0 text-destructive"
                  aria-hidden="true"
                />
                <span>{submitError}</span>
              </div>
              {isConflict && (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={onReloadDetail}
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  <span>Muat ulang untuk melihat perubahan</span>
                </Button>
              )}
            </div>
          )}

          {/* 1. PIC Utama */}
          <div className="space-y-1.5">
            <label
              htmlFor="edit-primary-agency"
              className="text-xs font-bold text-foreground"
            >
              PIC utama
            </label>
            <Select
              value={primaryAgencyId}
              onValueChange={handlePrimaryChange}
              disabled={loadingAgencies || submitting}
            >
              <SelectTrigger id="edit-primary-agency">
                <SelectValue placeholder="Pilih PIC utama" />
              </SelectTrigger>
              <SelectContent>
                {agencies.map((ag) => {
                  const wl = workloadMap[ag.id];
                  const activeCount = wl?.active_count ?? 0;
                  const maxCap = wl?.max_capacity ?? ag.max_capacity;
                  return (
                    <SelectItem key={ag.id} value={ag.id}>
                      {ag.name} ({activeCount}/{maxCap})
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>

          {/* 2. Instansi Pendukung (maks. 3) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-foreground">
                Instansi pendukung (maks. 3)
              </span>
              <span className="text-[11px] font-semibold text-muted-foreground">
                {supportAgencyIds.length} / 3 dipilih
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {agencies.map((ag) => {
                const isPrimary = ag.id === primaryAgencyId;
                const selected = supportAgencyIds.includes(ag.id);
                return (
                  <button
                    key={ag.id}
                    type="button"
                    disabled={isPrimary || submitting}
                    aria-pressed={selected}
                    onClick={() => handleToggleSupport(ag.id)}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                      isPrimary
                        ? "cursor-not-allowed border-border bg-muted text-muted-foreground opacity-50"
                        : selected
                          ? "border-ink bg-ink text-white"
                          : "border-border bg-card text-foreground hover:bg-muted",
                    )}
                  >
                    {selected && <Check className="size-3" aria-hidden="true" />}
                    <span>{ag.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Prioritas Penanganan */}
          <div className="space-y-2">
            <span className="text-xs font-bold text-foreground">
              Prioritas penanganan
            </span>
            <div
              role="radiogroup"
              aria-label="Prioritas penanganan"
              className="grid grid-cols-4 gap-1.5 rounded-full border border-border bg-muted/40 p-1"
            >
              {PRIORITY_OPTIONS.map((opt) => {
                const active = priority === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={submitting}
                    onClick={() => setPriority(opt)}
                    className={cn(
                      "cursor-pointer rounded-full px-2.5 py-1.5 text-xs font-bold transition-colors",
                      active
                        ? "bg-ink text-white shadow-sm"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Target SLA */}
          <div className="space-y-2">
            <label
              htmlFor="edit-sla-select"
              className="text-xs font-bold text-foreground"
            >
              Target SLA
            </label>
            <Select
              value={slaPreset}
              onValueChange={setSlaPreset}
              disabled={submitting}
            >
              <SelectTrigger id="edit-sla-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SLA_PRESET_OPTIONS.map((opt) => (
                  <SelectItem key={opt} value={opt}>
                    {opt}
                  </SelectItem>
                ))}
                <SelectItem value={SLA_OTHER_VALUE}>Lainnya…</SelectItem>
              </SelectContent>
            </Select>
            {slaPreset === SLA_OTHER_VALUE && (
              <Input
                value={slaCustom}
                maxLength={40}
                disabled={submitting}
                onChange={(e) => setSlaCustom(e.target.value)}
                placeholder="Tulis target SLA (maks. 40 karakter)"
              />
            )}
          </div>

          {/* 5. Tindak Lanjut Per Poin (teks poin dikunci read-only) */}
          <div className="space-y-2.5">
            <span className="text-xs font-bold text-foreground">
              Tindak lanjut per poin
            </span>
            {rec.recommendation_points.length > 0 ? (
              <div className="space-y-2.5">
                {rec.recommendation_points.map((ptText, idx) => {
                  const currentVal = pointOwners[idx] ?? NO_AGENCY_VALUE;
                  return (
                    <div
                      key={`edit-pt-${idx}`}
                      className="space-y-2 rounded-2xl border border-border bg-muted/25 p-3"
                    >
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        <strong className="mr-1.5 text-foreground">
                          {idx + 1}.
                        </strong>
                        {ptText}
                      </p>
                      <Select
                        value={currentVal}
                        disabled={submitting}
                        onValueChange={(val) => {
                          setPointOwners((prev) => {
                            const next = [...prev];
                            next[idx] = val === NO_AGENCY_VALUE ? null : val;
                            return next;
                          });
                        }}
                      >
                        <SelectTrigger aria-label={`Instansi poin ${idx + 1}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NO_AGENCY_VALUE}>
                            Belum ada instansi
                          </SelectItem>
                          {agencies.map((ag) => (
                            <SelectItem key={ag.id} value={ag.id}>
                              {ag.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Tidak ada poin rekomendasi bernomor.
              </p>
            )}
            <p className="text-[11px] text-muted-foreground">
              Teks poin rekomendasi tidak bisa diubah.
            </p>
          </div>

          {/* 6. Tindak Lanjut Tambahan (maks. 5) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-foreground">
                Tindak lanjut tambahan (opsional)
              </span>
              <span className="text-[11px] font-semibold text-muted-foreground">
                {extraActions.length} / 5
              </span>
            </div>

            {extraActions.map((ex, idx) => (
              <div
                key={`extra-${idx}`}
                className="space-y-2 rounded-2xl border border-border bg-muted/20 p-3"
              >
                <div className="flex items-center gap-2">
                  <div className="flex-1">
                    <Select
                      value={ex.agency_id}
                      disabled={submitting}
                      onValueChange={(val) => {
                        setExtraActions((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, agency_id: val } : item,
                          ),
                        );
                      }}
                    >
                      <SelectTrigger
                        aria-label={`Instansi tindak lanjut tambahan ${idx + 1}`}
                      >
                        <SelectValue placeholder="Pilih instansi" />
                      </SelectTrigger>
                      <SelectContent>
                        {agencies.map((ag) => (
                          <SelectItem key={ag.id} value={ag.id}>
                            {ag.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={submitting}
                    aria-label={`Hapus tindak lanjut tambahan ${idx + 1}`}
                    onClick={() =>
                      setExtraActions((prev) =>
                        prev.filter((_, i) => i !== idx),
                      )
                    }
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
                <Input
                  value={ex.text}
                  maxLength={200}
                  disabled={submitting}
                  onChange={(e) => {
                    const nextText = e.target.value;
                    setExtraActions((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, text: nextText } : item,
                      ),
                    );
                  }}
                  placeholder="Tulis tindak lanjut (maks. 200 karakter)"
                />
              </div>
            ))}

            {extraActions.length < 5 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={submitting}
                onClick={handleAddExtraAction}
              >
                <Plus className="size-3.5" aria-hidden="true" />
                <span>Tambah tindak lanjut</span>
              </Button>
            )}
          </div>

          {/* 7. Catatan */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="edit-assignment-note"
                className="text-xs font-bold text-foreground"
              >
                Catatan (opsional)
              </label>
              <span className="text-[11px] font-semibold text-muted-foreground">
                {note.length} / 500
              </span>
            </div>
            <textarea
              id="edit-assignment-note"
              value={note}
              maxLength={500}
              rows={3}
              disabled={submitting}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Catatan koordinasi internal untuk operator lain…"
              className="w-full rounded-2xl border border-input bg-card px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          {assignment?.status === "approved" && (
            <p className="text-xs font-semibold text-muted-foreground">
              Menyimpan perubahan membuat versi baru. Seluruh instansi penerima perlu mengonfirmasi ulang. Riwayat versi sebelumnya tetap tersimpan.
            </p>
          )}
          {/* 8. Aksi */}
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? (
                <Loader2
                  className="size-4 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <Check className="size-4" aria-hidden="true" />
              )}
              <span>Simpan dan Setujui</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={onCancel}
            >
              Batal
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
