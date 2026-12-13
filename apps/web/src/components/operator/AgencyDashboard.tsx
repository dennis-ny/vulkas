import { useCallback, useEffect, useState } from "react";
import { Building2, LogOut, RefreshCw } from "lucide-react";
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
  type TaskState,
} from "@/lib/operator-pic";

type Action = Exclude<TaskState, "pending">;
type Task = {
  id: string;
  title: string;
  location: string;
  official_status: string;
  fetched_at: string;
  version: number;
  priority: string;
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
  { label: "Menunggu", states: ["pending"] },
  { label: "Aktif", states: ["accepted", "in_progress"] },
  { label: "Selesai", states: ["completed"] },
  { label: "Dikembalikan", states: ["returned"] },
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
  const [data, setData] = useState<Inbox | null>(null);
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
      <div className="mx-auto max-w-4xl space-y-5 px-4 py-6 md:py-10">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-xs font-bold text-primary">
              <Building2 className="size-4" /> VULKAS · Portal Instansi
            </p>
            <h1 className="mt-2 text-2xl font-extrabold">
              {data?.agency.name ?? "Penugasan instansi"}
            </h1>
            <p className="text-sm text-muted-foreground">{displayName}</p>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => {
                setMessage("");
                void load();
              }}
            >
              <RefreshCw className={busy ? "animate-spin" : ""} /> Muat ulang
            </Button>
            <Button variant="ghost" size="sm" onClick={onLogout}>
              <LogOut /> Keluar
            </Button>
          </div>
        </header>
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
            <section className="rounded-[24px] bg-ink p-5 text-white">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-bold">Kapasitas penugasan</h2>
                <span className="text-xl font-extrabold">
                  {used} / {data.agency.capacity}
                </span>
              </div>
              <div className="my-3 h-2 overflow-hidden rounded-full bg-white/20">
                <div
                  className="h-full rounded-full bg-accent"
                  style={{
                    width:
                      Math.min(
                        100,
                        (used / Math.max(1, data.agency.capacity)) * 100,
                      ) + "%",
                  }}
                />
              </div>
              <p className="text-xs">
                {used > data.agency.capacity ? "Kapasitas terlampaui. " : ""}
                Mencakup tugas utama dan pendukung yang diterima atau sedang
                diproses.
              </p>
            </section>
            <nav
              aria-label="Status tugas"
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              {groups.map((group, i) => (
                <Button
                  key={group.label}
                  size="sm"
                  variant={tab === i ? "primary" : "secondary"}
                  aria-pressed={tab === i}
                  onClick={() => setTab(i)}
                >
                  {group.label} · {buckets[i]!.length}
                </Button>
              ))}
            </nav>
            {!buckets[tab]?.length && (
              <Card className="p-8 text-center text-sm text-muted-foreground">
                Belum ada tugas dalam daftar ini.
              </Card>
            )}
            {buckets[tab]?.map((task) => (
              <Card
                key={task.id + task.version}
                className="space-y-4 break-words p-5"
              >
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                  <span className="rounded-full bg-secondary px-3 py-1 text-primary">
                    {taskLabels[task.status]}
                  </span>
                  <span>{task.primary ? "PIC utama" : "Pendukung"}</span>
                  <span className="ml-auto">Prioritas {task.priority}</span>
                </div>
                <div>
                  <h2 className="text-lg font-extrabold">{task.title}</h2>
                  <p className="text-sm text-muted-foreground">
                    {task.location} · {task.official_status}
                  </p>
                  <p className="mt-1 text-sm font-semibold">
                    Target waktu tindak lanjut · {task.sla}
                  </p>
                </div>
                {!!task.actions.length && (
                  <div className="space-y-2 text-sm">
                    <h3 className="font-bold">Tindak lanjut instansi Anda</h3>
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
                      <p className="mt-2 whitespace-pre-line">{task.note}</p>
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
                            <p className="whitespace-pre-line">{entry.note}</p>
                          )}
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
                <p className="text-xs text-muted-foreground">
                  Sumber: MAGMA Indonesia, PVMBG · diperbarui{" "}
                  {formatDateTimeWibId(task.fetched_at)}
                </p>
                <div className="flex flex-wrap gap-2">
                  {actions[task.status].map((action, i) => (
                    <Button
                      key={action}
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
