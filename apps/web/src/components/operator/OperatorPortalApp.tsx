import { AgencyDashboard } from "./AgencyDashboard";
import type { SourcesMetadata } from "@vulkas/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DataSourceMode } from "@/components/shared";
import { Toaster, toast } from "@/components/ui";
import {
  buildOperatorLoginUrl,
  fetchAllVolcanoSelectorOptions,
  fetchOperatorMe,
  fetchOperatorRadarVolcano,
  formatDrillCountdown,
  logoutOperator,
  type OperatorRadarOverviewResponse,
  type OperatorUserDto,
  type OperatorVolcanoRadarResponse,
  parseOperatorSseEvent,
  stopOperatorDrill,
  type VolcanoSelectorOption,
} from "@/lib/operator-radar";
import {
  OperatorDashboardShell,
  type OperatorTabId,
} from "./OperatorDashboardShell";
import { OperatorDrillModal } from "./OperatorDrillModal";
import { OperatorPicUsersView } from "./OperatorPicUsersView";
import { OperatorPicView } from "./OperatorPicView";
import { OperatorRadarMap } from "./OperatorRadarMap";
import { OperatorRadarView } from "./OperatorRadarView";
import { useOperatorMobileViewport } from "./useOperatorMobileViewport";

export interface OperatorPortalAppProps {
  initialUpdatedAt?: string | null;
  initialDataMode?: DataSourceMode;
}

const DEFAULT_VOLCANO_CODE = "SMR";
const VALID_OPERATOR_TABS = new Set<OperatorTabId>([
  "radar",
  "disposisi",
]);

function readInitialOperatorTab(): OperatorTabId {
  if (typeof window === "undefined") return "radar";
  const tab = new URLSearchParams(window.location.search).get("tab");
  if (tab && VALID_OPERATOR_TABS.has(tab as OperatorTabId)) {
    return tab as OperatorTabId;
  }
  return "radar";
}

/**
 * Orkestrator Dashboard Pusdalops (`/operator`):
 * - S-01 Masuk Operator bila belum terautentikasi
 * - R-01/R-02 Tab Radar Evakuasi dengan peta MapLibre, filter cepat, & panel detail pin
 * - R-03 Modal Simulasi Latihan Level IV (khusus Admin)
 * - Koneksi SSE `/api/events/operator` untuk pembaruan titik warga & status drill real-time
 * - Tab Pantauan 3D menyematkan `/3d?code=...&embed=1`
 */
export function OperatorPortalApp({
  initialUpdatedAt = null,
  initialDataMode = "snapshot",
}: OperatorPortalAppProps) {
  const [authChecked, setAuthChecked] = useState(false);
  const [operator, setOperator] = useState<OperatorUserDto | null>(null);

  const [activeTab, setActiveTab] = useState<OperatorTabId>("radar");
  useEffect(() => {
    setActiveTab(readInitialOperatorTab());
  }, []);

  const handleTabChange = useCallback((tab: OperatorTabId) => {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", tab);
      window.history.replaceState({}, "", url);
    }
  }, []);
  const [overview, setOverview] =
    useState<OperatorRadarOverviewResponse | null>(null);
  const [volcanoOptions, setVolcanoOptions] = useState<VolcanoSelectorOption[]>(
    [],
  );
  const [selectedVolcanoCode, setSelectedVolcanoCode] = useState<string>(
    DEFAULT_VOLCANO_CODE,
  );
  const [loadedRadarData, setRadarData] =
    useState<OperatorVolcanoRadarResponse | null>(null);
  const radarData = loadedRadarData?.volcano.code === selectedVolcanoCode ? loadedRadarData : null;
  const [radarReceivedAt, setRadarReceivedAt] = useState<number | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [drillModalOpen, setDrillModalOpen] = useState(false);
  const [sseConnected, setSseConnected] = useState(false);

  const [updatedAt, setUpdatedAt] = useState<string | null>(initialUpdatedAt);
  const [dataMode, setDataMode] = useState<DataSourceMode>(initialDataMode);
  const [clockMs, setClockMs] = useState(() => Date.now());
  const [mobileActiveSubPage, setMobileActiveSubPage] = useState<
    "operators" | null
  >(null);
  const [mobileHideBottomNav, setMobileHideBottomNav] = useState(false);
  const [disposisiBadgeCount, setDisposisiBadgeCount] = useState(0);
  const isMobile = useOperatorMobileViewport();

  const selectedCodeRef = useRef(selectedVolcanoCode);
  const radarRequestRef = useRef(0);
  const overviewRequestRef = useRef(0);
  const refreshRadarAfterOverviewRef = useRef(false);
  const hasAutoSelectedRef = useRef(false);

  // Periksa sesi operator aktif saat mount
  useEffect(() => {
    let active = true;
    fetchOperatorMe().then((res) => {
      if (!active) return;
      if (res.authenticated) {
        setOperator(res.operator);
      } else {
        setOperator(null);
      }
      setAuthChecked(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Alihkan otomatis ke /operator/masuk bila belum login atau sesi berakhir
  useEffect(() => {
    if (!authChecked || operator) return;
    if (typeof window === "undefined") return;
    const currentPath = `${window.location.pathname}${window.location.search}`;
    window.location.replace(buildOperatorLoginUrl(currentPath));
  }, [authChecked, operator]);

  const loadVolcanoRadar = useCallback(async (code: string) => {
    if (!code || code !== selectedCodeRef.current) return;
    const request = ++radarRequestRef.current;
    setLoading(true);
    try {
      const res = await fetchOperatorRadarVolcano(code);
      if (request !== radarRequestRef.current || code !== selectedCodeRef.current) return;
      if (!res.ok) {
        if (res.status === 401) {
          setOperator(null);
          return;
        }
        setErrorMessage(res.message);
        return;
      }
      setErrorMessage(null);
      setRadarData(res.data);
      setRadarReceivedAt(Date.now());
      setUpdatedAt(res.data.sources.updated_at);
      setDataMode(res.data.sources.mode === "LIVE API" ? "live" : "snapshot");
    } finally {
      if (request === radarRequestRef.current) setLoading(false);
    }
  }, []);

  const loadOverviewAndSelected = useCallback(
    async (refreshRadar = true) => {
      const request = ++overviewRequestRef.current;
      if (refreshRadar) refreshRadarAfterOverviewRef.current = true;
      setOverviewLoading(true);
      try {
        const res = await fetchAllVolcanoSelectorOptions();
        if (request !== overviewRequestRef.current) return;
        if (res.unauthorized) {
          setOperator(null);
          return;
        }
        if (res.errorMessage) {
          setErrorMessage(res.errorMessage);
          return;
        }
        setErrorMessage(null);
        setOverview(res.overview);
        setVolcanoOptions(res.options);
        if (res.overview?.sources) {
          setUpdatedAt(res.overview.sources.updated_at);
          setDataMode(
            res.overview.sources.mode === "LIVE API" ? "live" : "snapshot",
          );
        }

        let targetCode = selectedCodeRef.current;
        const initialSelection = !hasAutoSelectedRef.current;
        if (!hasAutoSelectedRef.current) {
          hasAutoSelectedRef.current = true;
          const topCritical =
            res.overview?.critical_volcanoes[0]?.code ??
            res.options[0]?.code ??
            DEFAULT_VOLCANO_CODE;
          targetCode = topCritical;
          selectedCodeRef.current = targetCode;
          setSelectedVolcanoCode(targetCode);
        }

        if (refreshRadarAfterOverviewRef.current || initialSelection) {
          refreshRadarAfterOverviewRef.current = false;
          await loadVolcanoRadar(targetCode);
        }
      } finally {
        if (request === overviewRequestRef.current) setOverviewLoading(false);
      }
    },
    [loadVolcanoRadar],
  );

  // Muat overview + detail gunung saat operator masuk
  useEffect(() => {
    if (!operator || operator.role === "instansi") return;
    void loadOverviewAndSelected();
  }, [operator, loadOverviewAndSelected]);

  // Muat ulang detail radar ketika user memilih gunung lain
  const handleSelectVolcano = useCallback(
    (code: string) => {
      hasAutoSelectedRef.current = true;
      if (selectedCodeRef.current !== code) setRadarData(null);
      selectedCodeRef.current = code;
      setSelectedVolcanoCode(code);
      setErrorMessage(null);
      void loadVolcanoRadar(code);
    },
    [loadVolcanoRadar],
  );

  // Koneksi SSE Real-Time `/api/events/operator`
  const operatorId = operator?.role === "instansi" ? null : operator?.id ?? null;
  useEffect(() => {
    if (
      !operatorId ||
      typeof window === "undefined" ||
      typeof EventSource === "undefined"
    ) {
      return;
    }

    const source = new EventSource("/api/events/operator", {
      withCredentials: true,
    });

    const handleOpen = () => {
      setSseConnected(true);
      void loadOverviewAndSelected();
    };

    const handleError = () => {
      setSseConnected(false);
    };

    const handlePinUpdated = (event: MessageEvent<string>) => {
      const parsed = parseOperatorSseEvent("pin_updated", event.data);
      if (!parsed || parsed.kind !== "pin_updated") return;
      if (!parsed.volcanoCode || parsed.volcanoCode === selectedCodeRef.current) {
        void loadVolcanoRadar(selectedCodeRef.current);
      }
      void loadOverviewAndSelected(false);
    };

    const handleDrillChanged = (event: MessageEvent<string>) => {
      const parsed = parseOperatorSseEvent("drill_changed", event.data);
      if (!parsed || parsed.kind !== "drill_changed") return;
      void loadOverviewAndSelected();
      toast.info(
        parsed.action === "started"
          ? `Simulasi Drill Level IV dimulai di G. ${parsed.volcanoCode ?? ""}.`
          : `Simulasi Drill dihentikan di G. ${parsed.volcanoCode ?? ""}.`,
      );
    };

    const handleVolcanoChanged = (event: MessageEvent<string>) => {
      const parsed = parseOperatorSseEvent("volcano_level_changed", event.data);
      if (!parsed) return;
      void loadOverviewAndSelected();
    };

    source.addEventListener("open", handleOpen);
    source.addEventListener("error", handleError);
    source.addEventListener("pin_updated", handlePinUpdated);
    source.addEventListener("drill_changed", handleDrillChanged);
    source.addEventListener("volcano_level_changed", handleVolcanoChanged);

    return () => {
      setSseConnected(false);
      source.removeEventListener("open", handleOpen);
      source.removeEventListener("error", handleError);
      source.removeEventListener("pin_updated", handlePinUpdated);
      source.removeEventListener("drill_changed", handleDrillChanged);
      source.removeEventListener("volcano_level_changed", handleVolcanoChanged);
      source.close();
    };
  }, [operatorId, loadVolcanoRadar, loadOverviewAndSelected]);

  useEffect(() => {
    if (!operatorId || sseConnected) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void loadOverviewAndSelected();
    }, 30_000);
    return () => clearInterval(timer);
  }, [operatorId, sseConnected, loadOverviewAndSelected]);

  // Hitung-mundur pita simulasi Drill (detik)
  const activeDrill =
    radarData?.active_drill ??
    overview?.critical_volcanoes.find((v) => v.active_drill !== null)
      ?.active_drill ??
    null;

  const activeDrillVolcano =
    radarData?.active_drill
      ? radarData.volcano
      : overview?.critical_volcanoes.find((v) => v.active_drill !== null) ??
        null;

  useEffect(() => {
    if (!activeDrill) return;
    setClockMs(Date.now());
    const timer = setInterval(() => {
      setClockMs(Date.now());
    }, 1_000);

    const expMs = Date.parse(activeDrill.expires_at);
    let expireRefreshTimer: ReturnType<typeof setTimeout> | null = null;
    if (Number.isFinite(expMs)) {
      const delay = Math.max(500, expMs - Date.now() + 1_000);
      expireRefreshTimer = setTimeout(() => {
        void loadOverviewAndSelected();
      }, delay);
    }

    return () => {
      clearInterval(timer);
      if (expireRefreshTimer) clearTimeout(expireRefreshTimer);
    };
  }, [activeDrill?.id, activeDrill?.expires_at, loadOverviewAndSelected]);

  async function handleStopBannerDrill() {
    if (!activeDrill) return;
    const res = await stopOperatorDrill(activeDrill.id);
    if (!res.ok) {
      toast.error(res.message);
      return;
    }
    toast.success("Simulasi latihan evakuasi telah dihentikan.");
    await loadOverviewAndSelected();
  }

  async function handleLogout() {
    await logoutOperator();
    setOperator(null);
    setOverview(null);
    setRadarData(null);
    hasAutoSelectedRef.current = false;
    if (typeof window !== "undefined") {
      window.location.replace("/operator/masuk");
    }
  }

  const handleUnauthorized = useCallback(() => {
    setOperator(null);
  }, []);

  const handleSourcesChange = useCallback((sources: SourcesMetadata) => {
    setUpdatedAt(sources.updated_at);
    setDataMode(sources.mode === "LIVE API" ? "live" : "snapshot");
  }, []);

  if (!authChecked) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-4 text-sm font-semibold text-muted-foreground">
        Memeriksa sesi Pusdalops...
      </div>
    );
  }

  if (!operator) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-background px-4 text-center text-sm font-semibold text-muted-foreground">
        <p>Mengalihkan ke halaman masuk operator...</p>
        <a
          href="/operator/masuk"
          className="text-xs font-bold text-primary hover:underline"
        >
          Klik di sini jika tidak dialihkan otomatis
        </a>
      </div>
    );
  }

  if (operator.role === "instansi") {
    return <AgencyDashboard displayName={operator.display_name} onLogout={handleLogout} onUnauthorized={handleUnauthorized} />;
  }

  const isAdmin = operator.role === "admin";
  const drillBannerVolcanoLabel = activeDrillVolcano
    ? `G. ${activeDrillVolcano.name} (${activeDrillVolcano.official_status_label})`
    : undefined;
  const drillBannerMeta = activeDrill
    ? `Sisa ${formatDrillCountdown(activeDrill.expires_at, clockMs)}`
    : undefined;

  const radarPanel = (
    <OperatorRadarView
      overview={overview}
      volcanoOptions={volcanoOptions}
      selectedVolcanoCode={selectedVolcanoCode}
      radarData={radarData}
      loading={loading || overviewLoading}
      errorMessage={errorMessage}
      sseConnected={sseConnected}
      radarReceivedAt={radarData ? radarReceivedAt : null}
      onSelectVolcano={handleSelectVolcano}
      onOpen3dTab={(code) => {
        handleSelectVolcano(code);
        handleTabChange("pantauan-3d");
      }}
      onRefresh={() => void loadOverviewAndSelected()}
      canManageDrill={isAdmin}
      onOpenDrillModal={() => setDrillModalOpen(true)}
      updatedAt={radarData?.sources.updated_at ?? null}
      dataMode={radarData?.sources.mode === "LIVE API" ? "live" : "snapshot"}
    />
  );

  const disposisiPanel = (
    <OperatorPicView
      isAdmin={isAdmin}
      currentOperatorId={operator.id}
      onUnauthorized={handleUnauthorized}
      onSourcesChange={handleSourcesChange}
      onMobileHideBottomNavChange={setMobileHideBottomNav}
      onMobileBadgeCountChange={setDisposisiBadgeCount}
      updatedAt={updatedAt}
      dataMode={dataMode}
      mobileBackgroundMap={
        isMobile ? (
          <OperatorRadarMap
            radarData={radarData}
            pins={radarData?.pins ?? []}
            selectedPinTag={null}
            onSelectPin={() => {}}
            fullScreen
            hideInlineOverlays
          />
        ) : undefined
      }
    />
  );

  const pantauan3dPanel =
    activeTab !== "pantauan-3d" ? null : isMobile ? (
      <div className="fixed inset-0 z-0 bg-ink">
        <iframe
          title={`Pantauan 3D Gunung ${selectedVolcanoCode}`}
          src={`/3d?code=${encodeURIComponent(selectedVolcanoCode)}&embed=1`}
          loading="lazy"
          className="h-dvh w-full border-0"
        />
      </div>
    ) : (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold text-foreground">
            Pantauan Lereng 3D — G.{" "}
            {radarData?.volcano.name ?? selectedVolcanoCode} (
            {selectedVolcanoCode})
          </p>
          <a
            href={`/3d?code=${encodeURIComponent(selectedVolcanoCode)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-bold text-primary hover:bg-muted"
          >
            Buka Layar Penuh /3d ↗
          </a>
        </div>
        <div className="overflow-hidden rounded-[24px] border border-border bg-ink shadow-card">
          <iframe
            title={`Pantauan 3D Gunung ${selectedVolcanoCode}`}
            src={`/3d?code=${encodeURIComponent(selectedVolcanoCode)}&embed=1`}
            loading="lazy"
            className="h-[640px] w-full border-0"
          />
        </div>
      </div>
    );

  const mobileSubPageContent =
    mobileActiveSubPage === "operators" && isAdmin ? (
      <OperatorPicUsersView
        isAdmin={isAdmin}
        currentOperatorId={operator.id}
        onUnauthorized={handleUnauthorized}
      />
    ) : null;

  const mobileRadarBadgeCount = radarData?.privacy_locked
    ? 0
    : (radarData?.stats?.by_bucket.need_help_active ?? 0);

  return (
    <>
      <Toaster />

      <OperatorDashboardShell
        activeTab={activeTab}
        onTabChange={(tab) => {
          setMobileActiveSubPage(null);
          setMobileHideBottomNav(false);
          handleTabChange(tab);
        }}
        operatorLabel={`${operator.display_name} · ${isAdmin ? "Admin" : "Operator"}`}
        canManageDrill={isAdmin}
        drillActive={Boolean(activeDrill)}
        drillVolcanoName={drillBannerVolcanoLabel}
        drillMeta={drillBannerMeta}
        onToggleDrill={() => setDrillModalOpen(true)}
        onStopDrill={() => void handleStopBannerDrill()}
        onLogout={() => void handleLogout()}
        dataMode={dataMode}
        updatedAt={updatedAt}
        mobileVolcanoOptions={volcanoOptions}
        mobileSelectedVolcanoCode={selectedVolcanoCode}
        onMobileSelectVolcano={handleSelectVolcano}
        mobileRadarBadgeCount={mobileRadarBadgeCount}
        mobileDisposisiBadgeCount={disposisiBadgeCount}
        mobileSseConnected={sseConnected}
        mobileHideBottomNav={mobileHideBottomNav}
        mobileActiveSubPage={mobileActiveSubPage}
        onMobileOpenSubPage={setMobileActiveSubPage}
        mobileSubPageContent={mobileSubPageContent}
        mobileOperatorName={operator.display_name}
        mobileOperatorRole={isAdmin ? "Admin" : "Operator"}
        mobileDrillVolcanoPlainName={activeDrillVolcano?.name}
        mobileDrillOfficialStatus={activeDrillVolcano?.official_status_label}
        panels={{
          radar: radarPanel,
          disposisi: disposisiPanel,
          "pantauan-3d": pantauan3dPanel,
        }}
      />

      {isAdmin && (
        <OperatorDrillModal
          open={drillModalOpen}
          onOpenChange={setDrillModalOpen}
          volcanoes={volcanoOptions}
          defaultVolcanoCode={selectedVolcanoCode}
          onDrillStarted={(code) => {
            handleSelectVolcano(code);
            toast.success(
              `Simulasi Drill Level IV aktif untuk gunung ${code}.`,
            );
            void loadOverviewAndSelected();
          }}
          onDrillStopped={(code) => {
            toast.success(`Simulasi Drill untuk gunung ${code} dihentikan.`);
            void loadOverviewAndSelected();
          }}
        />
      )}
    </>
  );
}
