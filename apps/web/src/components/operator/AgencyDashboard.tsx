import {
  AgencyTaskMap,
  distanceText,
  type Position,
  type TaskPoint,
} from "./AgencyTaskMap";
import { useCallback, useEffect, useState } from "react";
import {
  Building2,
  ChevronDown,
  UserCheck,
  Clock3,
  CircleCheck,
  ClipboardList,
  RotateCcw,
  Map,
  List,
  Globe,
  LogOut,
  RefreshCw,
  MapPin,
  ExternalLink,
} from "lucide-react";
import {
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui";
import {
  formatDateTimeWibId,
  taskLabels,
  PRIORITY_TAG_META,
  type WorkPriority,
  type TaskState,
} from "@/lib/operator-pic";

type Action = Exclude<TaskState, "pending">;
export type Task = {
  point: TaskPoint | null;
  id: string;
  title: string;
  location: string;
  official_status: string;
  fetched_at: string;
  version: number;
  priority: WorkPriority;
  sla: string;
  primary: boolean;
  recommendation: string;
  actions: string[];
  status: TaskState;
  note: string;
  updated_at: string | null;
  history: { actor: string; at: string; status: TaskState; note: string }[];
};
type Inbox = { agency: { name: string; capacity: number }; items: Task[] };
const endpoint = "/api/operator/agency-tasks";
const labels: Record<Action, string> = {
  accepted: "Terima tugas",
  returned: "Kembalikan",
  in_progress: "Perbarui progres",
  completed: "Tandai selesai",
};
const actions: Record<TaskState, Action[]> = {
  pending: ["accepted", "returned"],
  accepted: ["in_progress", "completed"],
  in_progress: ["in_progress", "completed"],
  completed: [],
  returned: [],
};
const groups = [
  { label: "Menunggu", icon: Clock3, states: ["pending"] },
  { label: "Aktif", icon: ClipboardList, states: ["accepted", "in_progress"] },
  { label: "Selesai", icon: CircleCheck, states: ["completed"] },
  { label: "Dikembalikan", icon: RotateCcw, states: ["returned"] },
];

export function AgencyDashboard({
  displayName,
  onLogout,
  onUnauthorized,
}: {
  displayName: string;
  onLogout: () => void;
  onUnauthorized: () => void;
}) {
  const [accountOpen, setAccountOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [data, setData] = useState<Inbox | null>(null);
  const [focusVersion, focus] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [mobileMap, setMobileMap] = useState(false);
  const [wide, setWide] = useState(false);
  const [user, setUser] = useState<Position | null>(null);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  function openDetail(id: string) {
    setExpanded(id);
    setMobileMap(false);
    requestAnimationFrame(() =>
      document
        .getElementById("agency-card-" + id)
        ?.scrollIntoView({ block: "start", behavior: "smooth" }),
    );
  }
  const selectMarker = useCallback((id: string) => {
    setSelected(id || null);
    if (id && window.matchMedia("(min-width: 1024px)").matches) {
      document
        .getElementById("agency-card-" + id)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, []);
  const [tab, setTab] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [choice, setChoice] = useState<{ task: Task; action: Action } | null>(
    null,
  );
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(endpoint, { cache: "no-store" });
      if (res.status === 401) return onUnauthorized();
      const body = await res.json();
      if (!res.ok) throw new Error(body.message);
      setData(body);
    } catch (err) {
      setData(null);
      setError(err instanceof Error ? err.message : "Gagal memuat tugas.");
    } finally {
      setBusy(false);
    }
  }, [onUnauthorized]);
  useEffect(() => {
    void load();
  }, [load]);

  async function submit() {
    if (!choice || busy) return;
    const { task, action } = choice;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch(endpoint + "/" + encodeURIComponent(task.id), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version: task.version,
          status: action,
          note: note.trim(),
        }),
      });
      if (res.status === 401) return onUnauthorized();
      const body = await res.json();
      if (!res.ok && res.status !== 409 && res.status !== 404)
        throw new Error(body.message);
      setChoice(null);
      if (res.ok) {
        setSelected(task.id);
        setExpanded(task.id);
        setTab(groups.findIndex((g) => g.states.includes(action)));
        setMessage(task.title + " · " + taskLabels[action]);
      }
      await load();
      if (!res.ok) setError(body.message);
    } catch {
      setError(
        "Perubahan belum dapat dikonfirmasi. Muat ulang tugas sebelum mencoba lagi.",
      );
    } finally {
      setBusy(false);
    }
  }

  const buckets = groups.map(
    (g) => data?.items.filter((item) => g.states.includes(item.status)) ?? [],
  );
  const used = buckets[1]!.length;
  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between gap-3 border-b border-border bg-card px-4 text-ink">
        <a
          href="/operator"
          className="inline-flex shrink-0 items-center gap-2.5"
        >
          <img
            src="/Vulkas-logo.png"
            alt="VULKAS"
            className="h-4 w-auto sm:h-6"
          />
          <span className="hidden border-l border-border pl-2.5 text-xs font-bold text-muted-foreground sm:inline">
            Portal Instansi
          </span>
        </a>
        <div className="flex min-w-0 items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="size-9 p-0 sm:w-auto sm:px-3"
            aria-label="Muat ulang"
            disabled={busy}
            onClick={() => {
              setMessage("");
              void load();
            }}
          >
            <RefreshCw className={busy ? "animate-spin" : ""} />
            <span className="hidden sm:inline">Muat ulang</span>
          </Button>
          <div
            className="relative min-w-0"
            onKeyDown={(e) => {
              if (e.key === "Escape") setAccountOpen(false);
            }}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget))
                setAccountOpen(false);
            }}
          >
            <button
              type="button"
              className="inline-flex h-9 max-w-full cursor-pointer items-center gap-1.5 rounded-full border border-primary/25 bg-secondary px-3 text-xs font-bold text-ink hover:bg-secondary/70"
              aria-expanded={accountOpen}
              onClick={() => setAccountOpen((v) => !v)}
            >
              <UserCheck className="size-4 shrink-0 text-primary" />
              <span className="max-w-40 truncate">{displayName}</span>
              <ChevronDown className="size-4 shrink-0" />
            </button>
            {accountOpen && (
              <div className="absolute right-0 top-11 w-56 space-y-1 rounded-[24px] border border-border bg-card p-2 text-xs font-bold shadow-floating">
                <p className="break-words border-b border-border px-3 py-2 text-muted-foreground">
                  {data?.agency.name}
                </p>
                <a
                  href="/"
                  className="flex items-center gap-2 rounded-full px-3 py-2.5 hover:bg-muted"
                >
                  <Globe className="size-4 text-primary" />
                  Portal Warga
                </a>
                <button
                  className="flex w-full cursor-pointer items-center gap-2 rounded-full px-3 py-2.5 hover:bg-destructive-soft"
                  onClick={onLogout}
                >
                  <LogOut className="size-4 text-destructive" />
                  Keluar
                </button>
              </div>
            )}
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-[1440px] space-y-4 px-3 pb-28 pt-4 md:px-6 lg:pb-6 lg:pt-5">
        {error && !choice && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="text-sm font-bold text-safe">
            {message}
          </p>
        )}
        {!data && busy && <p role="status">Memuat tugas…</p>}
        {data && (
          <>
            <section className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
                  <Building2 className="size-4 text-primary" />
                  {data.agency.name}
                </p>
                <h1 className="mt-1 text-xl font-extrabold tracking-tight sm:text-2xl">
                  Penugasan Instansi
                </h1>
              </div>
              <div
                className="w-full sm:w-64"
                title="Jumlah tugas diterima dan sedang diproses, termasuk tugas pendukung"
              >
                <div className="mb-1.5 flex items-center justify-between text-xs font-bold">
                  <span>
                    {used > data.agency.capacity
                      ? "Kapasitas terlampaui"
                      : "Kapasitas penugasan"}
                  </span>
                  <span>
                    {used} / {data.agency.capacity}
                  </span>
                </div>
                <div
                  className="h-2 overflow-hidden rounded-full bg-secondary"
                  role="meter"
                  aria-label="Tugas aktif"
                  aria-valuenow={Math.min(used, data.agency.capacity)}
                  aria-valuemax={data.agency.capacity}
                  aria-valuemin={0}
                >
                  <div
                    className={
                      used > data.agency.capacity
                        ? "h-full bg-destructive"
                        : "h-full rounded-full bg-primary"
                    }
                    style={{
                      width:
                        Math.min(
                          100,
                          (used / Math.max(data.agency.capacity, 1)) * 100,
                        ) + "%",
                    }}
                  />
                </div>
              </div>
            </section>
            <nav
              aria-label="Status tugas"
              className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3"
            >
              {groups.map(({ label, icon: Icon }, i) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={tab === i}
                  onClick={() => {
                    setTab(i);
                    setSelected(null);
                    setExpanded(null);
                  }}
                  className={`flex min-w-0 cursor-pointer items-center justify-between gap-1 rounded-[20px] border px-3 py-3 text-left font-bold transition-colors sm:px-4 sm:py-4 ${tab === i ? "border-primary bg-primary text-white" : "border-border bg-card text-ink hover:border-primary/50"}`}
                >
                  <span className="flex min-w-0 items-center gap-2 text-xs sm:text-sm">
                    <Icon
                      className={`hidden size-5 shrink-0 sm:block ${tab === i ? "text-white" : "text-primary"}`}
                    />
                    {label}
                  </span>
                  <span className="text-lg font-extrabold leading-none sm:text-2xl">
                    {buckets[i]!.length}
                  </span>
                </button>
              ))}
            </nav>
            <nav
              aria-label="Tampilan tugas"
              className="fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-md gap-1 rounded-full bg-ink p-1.5 shadow-floating lg:hidden"
            >
              {[
                { label: "Daftar tugas", icon: List },
                { label: "Peta", icon: Map },
              ].map(({ label, icon: Icon }, i) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={mobileMap === Boolean(i)}
                  onClick={() => {
                    setMobileMap(Boolean(i));
                    window.scrollTo({ top: 0 });
                  }}
                  className={`inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full text-xs font-extrabold ${mobileMap === Boolean(i) ? "bg-accent text-ink" : "text-white"}`}
                >
                  <Icon className="size-4" />
                  {label}
                </button>
              ))}
            </nav>
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <div
                className={
                  mobileMap ? "hidden lg:block lg:space-y-3" : "space-y-4"
                }
              >
                {!buckets[tab]?.length && (
                  <Card className="p-8 text-center text-sm text-muted-foreground">
                    Belum ada tugas dalam daftar ini.
                  </Card>
                )}
                {buckets[tab]?.map((task, index) => (
                  <Card
                    key={task.id + task.version}
                    id={"agency-card-" + task.id}
                    onClick={(e) => {
                      if (
                        task.point &&
                        !(e.target as Element).closest("button,a,details")
                      ) {
                        setSelected(task.id);
                        focus((x) => x + 1);
                      }
                    }}
                    className={`scroll-mt-20 space-y-3 break-words border border-border p-4 sm:p-5 ${selected === task.id ? "ring-2 ring-primary" : ""} ${task.point ? "cursor-pointer" : ""}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                      <span className="inline-flex items-center gap-2">
                        <span className="grid size-6 place-items-center rounded-full bg-ink text-white">
                          {index + 1}
                        </span>
                        {task.primary ? "PIC utama" : "Pendukung"}
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-tint-blue px-2.5 py-1 text-[11px]">
                        <span
                          className={`size-2 rounded-full ${PRIORITY_TAG_META[task.priority].dotClass}`}
                        />
                        {PRIORITY_TAG_META[task.priority].label}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      <h2 className="text-base font-extrabold leading-snug">
                        {task.title}
                      </h2>
                      <p className="flex items-start gap-1 text-xs font-semibold text-muted-foreground">
                        <MapPin className="size-4 shrink-0" />
                        {task.location || "Lokasi belum tersedia"}
                        {user &&
                          task.point &&
                          " · " + distanceText(user, task.point)}
                      </p>
                      <p className="flex flex-wrap items-center gap-2 text-xs font-bold">
                        <span>{task.official_status}</span>
                        <span className="text-primary">
                          {taskLabels[task.status]}
                        </span>
                      </p>
                    </div>
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                      <Clock3 className="size-4 shrink-0" />
                      Target waktu · {task.sla}
                    </p>
                    {expanded !== task.id && (
                      <p className="line-clamp-2 text-[13px] leading-relaxed">
                        {task.actions[0] || task.recommendation}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {task.point ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          className="text-xs"
                          onClick={() => {
                            setSelected(task.id);
                            focus((x) => x + 1);
                            if (!wide) setMobileMap(true);
                            requestAnimationFrame(() =>
                              document
                                .getElementById("agency-map")
                                ?.scrollIntoView({ block: "nearest" }),
                            );
                          }}
                        >
                          <MapPin />
                          Fokus lokasi
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          Koordinat belum tersedia
                        </span>
                      )}
                      <button
                        type="button"
                        aria-expanded={expanded === task.id}
                        aria-controls={"task-details-" + task.id}
                        className="inline-flex min-h-9 cursor-pointer items-center gap-1 text-xs font-extrabold text-primary"
                        onClick={() => {
                          if (expanded === task.id) setExpanded(null);
                          else {
                            setExpanded(task.id);
                            if (task.point) setSelected(task.id);
                          }
                        }}
                      >
                        {expanded === task.id ? "Tutup detail" : "Lihat detail"}
                        <ChevronDown
                          className={`size-4 ${expanded === task.id ? "rotate-180" : ""}`}
                        />
                      </button>
                    </div>
                    <div
                      id={"task-details-" + task.id}
                      hidden={expanded !== task.id}
                      className="space-y-3 border-t border-border pt-3"
                    >
                      {task.point && (
                        <div className="space-y-1 rounded-2xl bg-muted p-3 text-xs">
                          <p className="font-semibold">
                            {task.point.from_catalog
                              ? "Titik referensi gunung"
                              : "Koordinat laporan"}{" "}
                            · {task.point.lat.toFixed(5)},{" "}
                            {task.point.lng.toFixed(5)}
                          </p>
                          {task.point.radius_km && (
                            <p>Radius rekomendasi {task.point.radius_km} km</p>
                          )}
                          {!task.point.volcanic && (
                            <a
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-bold text-primary"
                              href={`https://www.google.com/maps/search/?api=1&query=${task.point.lat},${task.point.lng}`}
                            >
                              Buka Google Maps{" "}
                              <ExternalLink className="size-3" />
                            </a>
                          )}
                        </div>
                      )}
                      {!!task.actions.length && (
                        <div className="space-y-2 text-sm">
                          <h3 className="font-bold">
                            Tindak lanjut instansi Anda
                          </h3>
                          <ul className="list-disc space-y-1 pl-5">
                            {task.actions.map((text, i) => (
                              <li key={i}>{text}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      <details open={!task.actions.length} className="text-sm">
                        <summary className="cursor-pointer font-bold text-primary">
                          Rekomendasi resmi
                        </summary>
                        <p className="mt-2 whitespace-pre-line">
                          {task.recommendation}
                        </p>
                      </details>
                      {task.updated_at && (
                        <div className="rounded-[24px] bg-muted p-4 text-sm">
                          <p className="text-xs font-bold">
                            {taskLabels[task.status]} ·{" "}
                            {formatDateTimeWibId(task.updated_at)}
                          </p>
                          {task.note && (
                            <p className="mt-2 whitespace-pre-line">
                              {task.note}
                            </p>
                          )}
                        </div>
                      )}
                      {task.history.length > 0 && (
                        <details className="text-sm">
                          <summary className="cursor-pointer font-bold text-primary">
                            Riwayat instansi ({task.history.length})
                          </summary>
                          <ol className="mt-3 max-h-56 space-y-3 overflow-y-auto">
                            {task.history.map((entry, i) => (
                              <li key={i}>
                                <p className="font-bold">
                                  {taskLabels[entry.status]} · {entry.actor}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {formatDateTimeWibId(entry.at)}
                                </p>
                                {entry.note && (
                                  <p className="whitespace-pre-line">
                                    {entry.note}
                                  </p>
                                )}
                              </li>
                            ))}
                          </ol>
                        </details>
                      )}
                    </div>
                    <p className="text-[11px] font-medium text-muted-foreground">
                      Sumber: MAGMA Indonesia, PVMBG · diperbarui{" "}
                      {formatDateTimeWibId(task.fetched_at)}
                    </p>
                    <div className="flex flex-wrap gap-2 empty:hidden">
                      {actions[task.status].map((action, i) => (
                        <Button
                          key={action}
                          className="min-h-11 flex-1 text-xs sm:min-h-9"
                          variant={i === 0 ? "primary" : "outline"}
                          disabled={busy}
                          onClick={() => {
                            setNote("");
                            setError("");
                            setChoice({ task, action });
                          }}
                        >
                          {labels[action]}
                        </Button>
                      ))}
                    </div>
                  </Card>
                ))}
              </div>
              {(wide || mobileMap) && (
                <div
                  id="agency-map"
                  className="min-w-0 lg:sticky lg:top-[72px]"
                >
                  <AgencyTaskMap
                    focusVersion={focusVersion}
                    tasks={buckets[tab] ?? []}
                    selected={selected}
                    onSelect={selectMarker}
                    onDetail={openDetail}
                    user={user}
                    onUser={setUser}
                  />
                </div>
              )}
            </div>
          </>
        )}
        <footer className="space-y-1 text-xs text-muted-foreground">
          <p>Pembagian tugas ini merupakan alat bantu koordinasi internal.</p>
          <p>Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG</p>
        </footer>
      </div>
      <Dialog
        open={!!choice}
        onOpenChange={(open) => {
          if (!open && !busy) setChoice(null);
        }}
      >
        {choice && (
          <DialogContent className="max-h-[90dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{labels[choice.action]}</DialogTitle>
              <DialogDescription>
                {choice.task.title} · Versi {choice.task.version}
              </DialogDescription>
            </DialogHeader>
            {choice.action === "accepted" ? (
              <p className="text-sm">
                Tugas ini akan dihitung dalam beban aktif instansi Anda.
              </p>
            ) : (
              <label className="space-y-2 text-sm font-bold">
                <span>
                  {choice.action === "returned"
                    ? "Alasan pengembalian"
                    : choice.action === "completed"
                      ? "Hasil tindak lanjut"
                      : "Perkembangan terbaru"}
                </span>
                <textarea
                  className="w-full rounded-2xl border border-border bg-background p-3 font-normal"
                  maxLength={500}
                  rows={4}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  required
                />
                <span className="text-xs text-muted-foreground">
                  Catatan terlihat oleh operator. Hindari data pribadi.{" "}
                  {note.length}/500
                </span>
              </label>
            )}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <DialogFooter>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => setChoice(null)}
              >
                Batal
              </Button>
              <Button
                variant="primary"
                disabled={
                  busy || (choice.action !== "accepted" && !note.trim())
                }
                onClick={() => void submit()}
              >
                {busy ? "Menyimpan…" : "Konfirmasi"}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </main>
  );
}
