import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Loader2,
  RefreshCw,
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
  fetchOperatorWorkload,
  getWorkloadRatioPercent,
  type PicWorkloadItem,
} from "@/lib/operator-pic";
import { cn } from "@/lib/utils";

export interface OperatorPicWorkloadViewProps {
  onUnauthorized: () => void;
  onSelectAgency: (agencyId: string) => void;
}

/**
 * S-06 Beban Kerja Instansi.
 * Kartu per instansi aktif menampilkan rasio tugas aktif / kapasitas maksimal,
 * jumlah tugas prioritas Kritis & Tinggi, dan penanda kelebihan kapasitas.
 * Klik kartu membuka S-02 dengan filter instansi tersebut.
 */
export function OperatorPicWorkloadView({
  onUnauthorized,
  onSelectAgency,
}: OperatorPicWorkloadViewProps) {
  const [usesAgencyTasks, setUsesAgencyTasks] = useState(false);
  const [items, setItems] = useState<PicWorkloadItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadWorkload = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const res = await fetchOperatorWorkload();
        if (!res.ok) {
          if (res.status === 401) {
            onUnauthorized();
            return;
          }
          setErrorMessage(res.message);
          return;
        }
        setErrorMessage(null);
        setItems(res.data.items);
        setUsesAgencyTasks(!!res.data.uses_agency_tasks);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onUnauthorized],
  );

  useEffect(() => {
    void loadWorkload(false);
  }, [loadWorkload]);

  const activeItems = items.filter((item) => item.active);
  const totalActiveTasks = activeItems.reduce(
    (sum, item) => sum + item.active_count,
    0,
  );
  const overloadedCount = activeItems.filter((item) => item.over_capacity).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-foreground">
            Beban Kerja Instansi
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {usesAgencyTasks
              ? "Tugas aktif mencakup tugas utama dan pendukung yang sudah diterima atau sedang diproses."
              : "Beban dihitung dari seluruh penugasan utama pada rekomendasi aktif."}{" "}
            Ketuk kartu untuk menyaring
            antrean rekomendasi.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void loadWorkload(true)}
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

      {/* Ringkasan beban */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="border-border">
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-semibold text-muted-foreground">
                Instansi Aktif
              </p>
              <p className="mt-1 text-2xl font-extrabold text-foreground">
                {activeItems.length}
              </p>
            </div>
            <div className="flex size-10 items-center justify-center rounded-full bg-tint-blue text-primary">
              <BarChart3 className="size-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>
        <Card className="border-border">
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-semibold text-muted-foreground">
                Total Tugas Aktif (PIC Utama)
              </p>
              <p className="mt-1 text-2xl font-extrabold text-foreground">
                {totalActiveTasks}
              </p>
            </div>
            <Badge variant="outline" className="text-xs">
              Non-arsip
            </Badge>
          </CardContent>
        </Card>
        <Card
          className={cn(
            "border-border",
            overloadedCount > 0 && "border-destructive/40 bg-destructive/5",
          )}
        >
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-semibold text-muted-foreground">
                Melebihi Kapasitas
              </p>
              <p
                className={cn(
                  "mt-1 text-2xl font-extrabold",
                  overloadedCount > 0 ? "text-destructive" : "text-safe",
                )}
              >
                {overloadedCount}
              </p>
            </div>
            <Badge variant={overloadedCount > 0 ? "danger" : "safe"}>
              {overloadedCount > 0 ? "Perlu perhatian" : "Dalam batas"}
            </Badge>
          </CardContent>
        </Card>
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
            onClick={() => void loadWorkload(true)}
          >
            Coba lagi
          </Button>
        </div>
      )}

      {loading && items.length === 0 ? (
        <Card className="border-border">
          <CardContent className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            <span>Memuat data beban kerja instansi…</span>
          </CardContent>
        </Card>
      ) : activeItems.length === 0 ? (
        <Card className="border-border">
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Belum ada instansi aktif yang tercatat.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {activeItems.map((item) => {
            const percent = getWorkloadRatioPercent(
              item.active_count,
              item.max_capacity,
            );
            const isNearLimit = !item.over_capacity && percent >= 80;
            return (
              <button
                key={item.agency_id}
                type="button"
                onClick={() => onSelectAgency(item.agency_id)}
                className="group w-full cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-[24px]"
              >
                <Card
                  className={cn(
                    "h-full border-border transition-colors group-hover:border-primary/50",
                    item.over_capacity &&
                      "border-destructive/45 bg-destructive/5 group-hover:border-destructive",
                  )}
                >
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <CardTitle className="text-base leading-snug text-foreground">
                          {item.name}
                        </CardTitle>
                        <CardDescription className="mt-1 line-clamp-2 text-xs">
                          {item.role}
                        </CardDescription>
                      </div>
                      <Badge
                        variant={
                          item.over_capacity
                            ? "danger"
                            : isNearLimit
                              ? "warning"
                              : "safe"
                        }
                        className="shrink-0"
                      >
                        {item.over_capacity
                          ? "Melebihi batas"
                          : isNearLimit
                            ? "Mendekati batas"
                            : "Tersedia"}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3 pt-0">
                    <div className="space-y-1.5">
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="font-semibold text-muted-foreground">
                          Tugas aktif / Kapasitas maksimal
                        </span>
                        <span
                          className={cn(
                            "text-sm font-extrabold tabular-nums",
                            item.over_capacity
                              ? "text-destructive"
                              : "text-foreground",
                          )}
                        >
                          {item.active_count} / {item.max_capacity}
                        </span>
                      </div>
                      <div
                        className="h-3 w-full overflow-hidden rounded-full bg-tint-blue"
                        role="progressbar"
                        aria-valuenow={item.active_count}
                        aria-valuemin={0}
                        aria-valuemax={item.max_capacity}
                        aria-label={`Kapasitas ${item.name}: ${item.active_count} dari ${item.max_capacity} tugas aktif`}
                      >
                        <div
                          className={cn(
                            "h-full rounded-full transition-all",
                            item.over_capacity
                              ? "bg-destructive"
                              : isNearLimit
                                ? "bg-alert"
                                : "bg-primary",
                          )}
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </div>

                    {item.over_capacity && (
                      <div className="flex items-start gap-1.5 rounded-[14px] border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">
                        <AlertTriangle
                          className="mt-0.5 size-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>
                          ⚠ {item.name} sudah menangani {item.active_count} dari{" "}
                          {item.max_capacity} tugas aktif.
                        </span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <span
                          className={cn(
                            "inline-block size-2 rounded-full",
                            item.critical_or_high_count > 0
                              ? "bg-destructive"
                              : "bg-muted-foreground/40",
                          )}
                          aria-hidden="true"
                        />
                        <span>
                          {item.critical_or_high_count} tugas prioritas Kritis /
                          Tinggi
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-primary group-hover:underline">
                        <span>Saring antrean</span>
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </span>
                    </div>
                  </CardContent>
                </Card>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
