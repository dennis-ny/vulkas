import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Cpu,
  Database,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import {
  fetchOperatorSystemStatus,
  formatDateTimeWibId,
  formatSyncJobLabel,
  getWorkloadRatioPercent,
  type PicSystemStatusResponse,
} from "@/lib/operator-pic";
import { cn } from "@/lib/utils";

export interface OperatorPicSystemStatusViewProps {
  onUnauthorized: () => void;
}

/**
 * S-10 Status Sistem (hanya baca).
 * Menampilkan kesegaran tiap sumber sinkronisasi MAGMA, mode pembuat usulan (AI/aturan lokal),
 * pemakaian kuota AI harian, dan panjang antrean usulan.
 * Tidak pernah menampilkan atau menyediakan kolom input kredensial/kunci API.
 */
export function OperatorPicSystemStatusView({
  onUnauthorized,
}: OperatorPicSystemStatusViewProps) {
  const [status, setStatus] = useState<PicSystemStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadStatus = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const res = await fetchOperatorSystemStatus();
        if (!res.ok) {
          if (res.status === 401) {
            onUnauthorized();
            return;
          }
          setErrorMessage(res.message);
          return;
        }
        setErrorMessage(null);
        setStatus(res.data);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onUnauthorized],
  );

  useEffect(() => {
    void loadStatus(false);
  }, [loadStatus]);

  const llm = status?.llm ?? null;
  const llmUsagePercent = llm
    ? getWorkloadRatioPercent(llm.today_requests, llm.daily_limit)
    : 0;
  const llmActive = Boolean(llm && llm.provider !== "none" && llm.available);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-foreground">
            Status Sistem
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Pemantauan kesegaran sinkronisasi sumber data MAGMA, antrean usulan,
            dan pemakaian kuota AI harian. Halaman ini hanya informasi.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void loadStatus(true)}
          disabled={refreshing}
        >
          {refreshing ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw className="size-3.5" aria-hidden="true" />
          )}
          <span>Muat ulang</span>
        </Button>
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
            onClick={() => void loadStatus(true)}
          >
            Coba lagi
          </Button>
        </div>
      )}

      {loading && !status ? (
        <Card className="border-border">
          <CardContent className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            <span>Memuat status sistem…</span>
          </CardContent>
        </Card>
      ) : status ? (
        <>
          {/* Ringkasan layanan */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Card className="border-border">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Database className="size-4 text-primary" aria-hidden="true" />
                    <span>Sumber Data</span>
                  </CardTitle>
                  <Badge
                    variant={status.mode === "LIVE API" ? "safe" : "warning"}
                  >
                    {status.mode}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Pembaruan terakhir:{" "}
                <strong className="text-foreground">
                  {formatDateTimeWibId(status.sources.updated_at, "WIB")}
                </strong>
              </CardContent>
            </Card>

            <Card className="border-border">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Sparkles className="size-4 text-primary" aria-hidden="true" />
                    <span>Pembuat Usulan</span>
                  </CardTitle>
                  <Badge variant={llmActive ? "primary" : "outline"}>
                    {llmActive ? "AI Aktif" : "Aturan Lokal"}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                <p className="text-xs font-bold text-foreground">
                  {llmActive && llm
                    ? `AI (${llm.provider}${llm.model ? `, ${llm.model}` : ""})`
                    : "Aturan lokal (AI tidak aktif)"}
                </p>
                {llm && llm.daily_limit > 0 && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>Pemakaian AI hari ini</span>
                      <span className="font-bold text-foreground tabular-nums">
                        {llm.today_requests} dari {llm.daily_limit} permintaan
                      </span>
                    </div>
                    <div
                      className="h-2 w-full overflow-hidden rounded-full bg-tint-blue"
                      role="progressbar"
                      aria-valuenow={llm.today_requests}
                      aria-valuemin={0}
                      aria-valuemax={llm.daily_limit}
                      aria-label={`Pemakaian AI hari ini: ${llm.today_requests} dari ${llm.daily_limit} permintaan`}
                    >
                      <div
                        className={cn(
                          "h-full rounded-full transition-all",
                          llmUsagePercent >= 100
                            ? "bg-destructive"
                            : llmUsagePercent >= 80
                              ? "bg-alert"
                              : "bg-primary",
                        )}
                        style={{ width: `${llmUsagePercent}%` }}
                      />
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="border-border">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Cpu className="size-4 text-primary" aria-hidden="true" />
                    <span>Antrean Usulan</span>
                  </CardTitle>
                  <Badge variant={status.queue_length > 0 ? "warning" : "safe"}>
                    {status.queue_length > 0 ? "Memproses" : "Lancar"}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="flex items-baseline gap-2">
                <span className="text-2xl font-extrabold text-foreground tabular-nums">
                  {status.queue_length}
                </span>
                <span className="text-xs text-muted-foreground">
                  rekomendasi menunggu usulan
                </span>
              </CardContent>
            </Card>
          </div>

          {/* Tabel kesegaran sumber MAGMA */}
          <Card className="border-border">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity className="size-4 text-primary" aria-hidden="true" />
                <span>Kesegaran Sinkronisasi Sumber MAGMA</span>
              </CardTitle>
              <CardDescription>
                Sumber yang gagal diperbarui 2 siklus berturut-turut ditandai{" "}
                <em>Tidak terkini</em>. Data lama tetap ditampilkan selama
                pemulihan.
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {status.sync_state.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Belum ada catatan sinkronisasi sumber data.
                </p>
              ) : (
                <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs font-bold text-muted-foreground">
                      <th className="py-2.5 pr-4">Sumber Data</th>
                      <th className="py-2.5 pr-4">Status</th>
                      <th className="py-2.5 pr-4">Berhasil Terakhir</th>
                      <th className="py-2.5 pr-4">Gagal Beruntun</th>
                      <th className="py-2.5">Keterangan Terakhir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {status.sync_state.map((entry) => {
                      const isStale =
                        entry.stale || entry.consecutive_fails >= 2;
                      return (
                        <tr key={entry.job} className="align-top">
                          <td className="py-3 pr-4 font-bold text-foreground">
                            {formatSyncJobLabel(entry.job)}
                          </td>
                          <td className="py-3 pr-4">
                            <Badge variant={isStale ? "danger" : "safe"}>
                              {isStale ? (
                                <AlertCircle
                                  className="mr-1 size-3"
                                  aria-hidden="true"
                                />
                              ) : (
                                <CheckCircle2
                                  className="mr-1 size-3"
                                  aria-hidden="true"
                                />
                              )}
                              <span>{isStale ? "Tidak terkini" : "Terkini"}</span>
                            </Badge>
                          </td>
                          <td className="py-3 pr-4 text-xs text-foreground tabular-nums">
                            {entry.last_success_at
                              ? formatDateTimeWibId(
                                  entry.last_success_at,
                                  "WIB",
                                )
                              : "Belum pernah"}
                          </td>
                          <td className="py-3 pr-4 text-xs font-bold tabular-nums">
                            <span
                              className={cn(
                                entry.consecutive_fails >= 2
                                  ? "text-destructive"
                                  : entry.consecutive_fails > 0
                                    ? "text-alert"
                                    : "text-muted-foreground",
                              )}
                            >
                              {entry.consecutive_fails}
                            </span>
                          </td>
                          <td className="py-3 text-xs text-muted-foreground">
                            {entry.last_error
                              ? entry.last_error
                              : "Sinkronisasi berjalan normal."}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>

          {/* Catatan keamanan kredensial (anti-secret-leak) */}
          <div className="flex items-start gap-2.5 rounded-[20px] border border-border bg-muted/50 px-4 py-3 text-xs text-muted-foreground">
            <ShieldCheck
              className="mt-0.5 size-4 shrink-0 text-safe"
              aria-hidden="true"
            />
            <p>
              Seluruh kredensial MAGMA, token sesi, dan kunci API AI hanya
              dikelola melalui konfigurasi server. Kredensial dan kunci API
              tidak pernah ditampilkan atau dapat diisi dari layar ini.
            </p>
          </div>
        </>
      ) : null}
    </div>
  );
}
