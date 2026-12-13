import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Compass,
  FileText,
  Home,
  MapPin,
  MapPinOff,
  MessageCircle,
  Radio,
  Settings,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Star,
  User,
  UserPlus,
  X,
} from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { VolcanoSummitInfo } from "@/components/shared/VolcanoSummitInfo";
import { AttributionFooter, VolcanoLevelBadge } from "@/components/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui";
import {
  buildCircleBanners,
  type CircleMemberStateDto,
  type CircleStateResponse,
  formatDateId,
  formatMemberAgeId,
  formatSafetyStatusLine,
  formatWibClock,
} from "@/lib/circle-api";
import {
  fetchVolcanoMapDetail,
  type VolcanoMapDetail,
} from "@/lib/radar-map-geo";
import { cn } from "@/lib/utils";
import {
  CIRCLE_SHEET_HEIGHT_DVH,
  CircleBottomSheet,
  type CircleSheetSnap,
} from "./CircleBottomSheet";
import { CircleMapCanvas } from "./CircleMapCanvas";
import { useVolcanoCatalog } from "@/lib/use-volcano-catalog";

export interface CircleMainMapScreenProps {
  state: CircleStateResponse;
  offline: boolean;
  lastSavedTimeStr?: string | null;
  pendingOutboxCount?: number;
  locationDenied: boolean;
  refreshing?: boolean;
  onRefresh: () => void;
  onSelectMember: (member: CircleMemberStateDto) => void;
  onOpenInvite: () => void;
  onOpenRecommendation: (
    volcanoName: string,
    rec: NonNullable<CircleMemberStateDto["risk_profile"]>["recommendation"],
  ) => void;
  onOpenPointSim: () => void;
  onOpenCheckin: () => void;
  onOpenSafetyStatus: () => void;
  onOpenFixedPins: () => void;
  onOpenShareSummary: () => void;
  onOpenJoinRequests: () => void;
  onOpenSettings: () => void;
  /** Pemberitahuan singkat non-blocking (mis. hasil check-in / bergabung). */
  joinedNotice?: string | null;
  /** ID anggota yang sedang difokuskan di peta (saat S-08 dibuka di dalam sheet). */
  focusMemberId?: string | null;
  /** Konten pengganti isi sheet (mis. S-08 Detail Anggota). */
  sheetContentOverride?: ReactNode;
  /** Paksa posisi snap sheet saat membuka/menutup S-08. */
  forcedSnap?: CircleSheetSnap | null;
}

const VOLCANO_LEVEL_NAMES: Record<1 | 2 | 3 | 4, string> = {
  1: "Level I (Normal)",
  2: "Level II (Waspada)",
  3: "Level III (Siaga)",
  4: "Level IV (Awas)",
};

const DISMISSED_BANNERS_STORAGE_PREFIX = "vulkas:circle:dismissed-banners:";
const BANNER_AUTO_HIDE_MS = 8_000;
const JOINED_NOTICE_AUTO_HIDE_MS = 5_000;

function readDismissedBanners(circleId: string): number[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(
      `${DISMISSED_BANNERS_STORAGE_PREFIX}${circleId}`,
    );
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is number => typeof v === "number" && v > 2);
  } catch {
    return [];
  }
}

function saveDismissedBanners(circleId: string, priorities: number[]): void {
  if (typeof window === "undefined") return;
  try {
    const unique = Array.from(new Set(priorities.filter((v) => v > 2)));
    window.localStorage.setItem(
      `${DISMISSED_BANNERS_STORAGE_PREFIX}${circleId}`,
      JSON.stringify(unique),
    );
  } catch {
    // Abaikan bila localStorage tidak tersedia
  }
}

function clampVolcanoLevel(level: number | undefined | null): 1 | 2 | 3 | 4 {
  if (!level || level <= 1) return 1;
  if (level === 2) return 2;
  if (level === 3) return 3;
  return 4;
}

/**
 * Urutan prioritas anggota sesuai Bagian 4.1:
 * Diri sendiri selalu paling kiri; lalu Butuh Bantuan → Belum melapor (Darurat) →
 * Sedang Mengungsi → Lokasi lama (>24 jam) / tidak dibagikan → Aman → lainnya.
 */
function getMemberPriorityRank(
  member: CircleMemberStateDto,
  meId: string,
  emergencyActive: boolean,
): number {
  if (member.id === meId) return 0;
  if (member.safety_status?.status === "need_help") return 1;
  if (emergencyActive && !member.safety_status) return 2;
  if (member.safety_status?.status === "evacuating") return 3;
  if (!member.location || member.location.stale_24h) return 4;
  if (member.safety_status?.status === "safe") return 5;
  return 6;
}

/**
 * Layar S-07: Peta Lingkar Bersama & Daftar Anggota Keluarga (Re-layout Mobile-First).
 * Kerangka: peta layar penuh, top bar mengambang, maks. 1 banner prioritas,
 * kontrol peta + legenda + atribusi menempel di atas tepi sheet,
 * bottom sheet 3-posisi (34% / 56% / 82% dvh) di mobile & panel samping kiri 400px di desktop.
 *
 * Kata "Aman" di layar ini HANYA pernah muncul melalui status keselamatan yang dilaporkan
 * manusia beserta nama pelapor dan waktunya (R-STATUS).
 */
export function CircleMainMapScreen({
  state,
  offline,
  lastSavedTimeStr = null,
  pendingOutboxCount = 0,
  locationDenied,
  refreshing = false,
  onRefresh,
  onSelectMember,
  onOpenInvite,
  onOpenRecommendation,
  onOpenPointSim,
  onOpenCheckin,
  onOpenSafetyStatus,
  onOpenFixedPins,
  onOpenShareSummary,
  onOpenJoinRequests,
  onOpenSettings,
  joinedNotice = null,
  focusMemberId = null,
  sheetContentOverride = null,
  forcedSnap = null,
}: CircleMainMapScreenProps) {
  const [loadedVolcano, setLoadedVolcano] = useState<VolcanoMapDetail | null>(
    null,
  );
  const [snap, setSnap] = useState<CircleSheetSnap>("low");
  const [showAllBanners, setShowAllBanners] = useState(false);
  const [dismissedPriorities, setDismissedPriorities] = useState<number[]>(() =>
    readDismissedBanners(state.circle.id),
  );
  const [autoHiddenPriorities, setAutoHiddenPriorities] = useState<number[]>(
    [],
  );
  const [visibleJoinedNotice, setVisibleJoinedNotice] = useState<string | null>(
    joinedNotice,
  );
  const volcanoSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDismissedPriorities(readDismissedBanners(state.circle.id));
  }, [state.circle.id]);

  // Durasi tampil otomatis untuk pemberitahuan singkat (joinedNotice)
  useEffect(() => {
    setVisibleJoinedNotice(joinedNotice);
    if (!joinedNotice) return;
    const timer = setTimeout(() => {
      setVisibleJoinedNotice(null);
    }, JOINED_NOTICE_AUTO_HIDE_MS);
    return () => clearTimeout(timer);
  }, [joinedNotice]);

  useEffect(() => {
    if (forcedSnap) {
      setSnap(forcedSnap);
    }
  }, [forcedSnap]);

  const profiles = [
    state.members.find((member) => member.is_me)?.risk_profile,
    ...state.members.map((member) => member.risk_profile),
    ...state.fixed_pins.map((pin) => pin.risk_profile),
  ];
  const targetVolcanoCode =
    state.emergency.volcano_code ?? profiles.find((profile) => profile?.volcano)?.volcano?.code;
  const [selectedSummit, setSelectedSummit] = useState<{
    code: string;
    name: string;
    point?: { x: number; y: number };
  } | null>(null);
  const [summitResult, setSummitResult] = useState<{ code: string; detail: VolcanoMapDetail | null } | null>(null);
  useEffect(() => {
    if (!selectedSummit) return;
    let active = true;
    const { code } = selectedSummit;
    void fetchVolcanoMapDetail(code).then((detail) => {
      if (active) setSummitResult({ code, detail });
    });
    return () => { active = false; };
  }, [selectedSummit]);

  const myLocation = state.members.find((member) => member.is_me)?.location;
  const summitLocation = typeof myLocation?.lat === "number" && typeof myLocation.lng === "number"
    ? { lat: myLocation.lat, lng: myLocation.lng }
    : null;
  const { summits } = useVolcanoCatalog();
  const volcanoDetail = loadedVolcano?.code === targetVolcanoCode ? loadedVolcano : null;
  const relatedProfile = profiles.find((profile) => profile?.volcano?.code === targetVolcanoCode)?.volcano;
  const primaryRecommendation = profiles.find(
    (profile) => profile?.volcano?.code === targetVolcanoCode && profile?.recommendation,
  )?.recommendation;

  useEffect(() => {
    if (!targetVolcanoCode) return;
    let active = true;
    fetchVolcanoMapDetail(targetVolcanoCode).then((detail) => {
      if (active) setLoadedVolcano(detail);
    });
    return () => {
      active = false;
    };
  }, [targetVolcanoCode]);

  const sortedMembers = useMemo(() => {
    return [...state.members].sort((a, b) => {
      const rankDiff =
        getMemberPriorityRank(a, state.me.id, state.emergency.active) -
        getMemberPriorityRank(b, state.me.id, state.emergency.active);
      if (rankDiff !== 0) return rankDiff;
      return a.nickname.localeCompare(b.nickname, "id");
    });
  }, [state.members, state.me.id, state.emergency.active]);

  const allBanners = buildCircleBanners({
    emergencyActive: state.emergency.active,
    emergencyVolcanoName: state.emergency.volcano_name,
    offline,
    lastSavedTimeStr,
    locationDenied,
    pendingCount: state.pending_requests?.length ?? 0,
    isAdmin: state.me.role === "admin",
    needsSecondAdminHint: state.circle.needs_second_admin_hint,
    showInstallHint: false,
  });

  // Banner bisa ditutup kecuali Mode Darurat (1) & Offline (2)
  const activeBanners = allBanners.filter(
    (b) =>
      b.priority <= 2 ||
      (!dismissedPriorities.includes(b.priority) &&
        !autoHiddenPriorities.includes(b.priority)),
  );
  const visibleBanners = showAllBanners
    ? activeBanners
    : activeBanners.slice(0, 1);

  const visibleDismissibleKey = visibleBanners
    .filter((b) => b.priority > 2)
    .map((b) => b.priority)
    .join(",");

  // Durasi tampil otomatis untuk banner non-darurat/non-offline (8 detik)
  useEffect(() => {
    if (!visibleDismissibleKey) return;
    const prioritiesToHide = visibleDismissibleKey
      .split(",")
      .map((s) => Number(s))
      .filter((n) => Number.isFinite(n) && n > 2);
    if (prioritiesToHide.length === 0) return;

    const timer = setTimeout(() => {
      setAutoHiddenPriorities((prev) =>
        Array.from(new Set([...prev, ...prioritiesToHide])),
      );
    }, BANNER_AUTO_HIDE_MS);
    return () => clearTimeout(timer);
  }, [visibleDismissibleKey]);

  function handleDismissBanner(priority: number) {
    setDismissedPriorities((prev) => {
      const next = prev.includes(priority) ? prev : [...prev, priority];
      saveDismissedBanners(state.circle.id, next);
      return next;
    });
  }

  const activeVolcanoName =
    relatedProfile?.name ?? volcanoDetail?.name ?? state.emergency.volcano_name;
  const activeVolcanoLevel = clampVolcanoLevel(
    relatedProfile?.status_level ?? volcanoDetail?.status_level,
  );
  const activeVolcanoSince =
    relatedProfile?.status_since ?? volcanoDetail?.since_date ?? null;

  const isAdmin = state.me.role === "admin";
  const pendingRequestCount = state.pending_requests?.length ?? 0;

  // Hitung padding bawah peta berdasarkan posisi sheet saat ini (mobile)
  const viewportHeight =
    typeof window !== "undefined" ? window.innerHeight || 740 : 740;
  const sheetHeightPx = Math.round(
    (CIRCLE_SHEET_HEIGHT_DVH[snap] / 100) * viewportHeight,
  );

  // Di posisi Tengah (56%) tampilkan 3 kartu teratas + tombol Lihat semua (n)
  const visibleMemberCards =
    snap === "mid" ? sortedMembers.slice(0, 3) : sortedMembers;

  function handleScrollToVolcano() {
    setSnap("high");
    setTimeout(() => {
      volcanoSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 220);
  }

  return (
    <div
      data-screen="S-07"
      className="relative h-full w-full overflow-hidden bg-background"
    >
      {/* Lapisan 3 & 4: Peta Layar Penuh + Kontrol Peta + Legenda + Atribusi */}
      <div className="absolute inset-0 z-0">
        <CircleMapCanvas
          volcano={volcanoDetail}
          catalogSummits={summits}
          onSelectSummit={(code, name, point) => {
            setSummitResult(null);
            setSelectedSummit({ code, name, point });
          }}
          members={state.members}
          fixedPins={state.fixed_pins}
          onSelectMember={onSelectMember}
          fullBleed
          focusMemberId={focusMemberId}
          bottomPaddingPx={sheetHeightPx + 56}
          overlayBottomStyle={`calc(${CIRCLE_SHEET_HEIGHT_DVH[snap]}dvh + 10px)`}
          onRefresh={onRefresh}
          refreshing={refreshing}
          magmaUpdatedLabel={
            state.sources.updated_at
              ? formatWibClock(state.sources.updated_at)
              : lastSavedTimeStr
          }
        />
      </div>

      {/* Lapisan 1 & 2: Top Bar Mengambang + Maksimal 1 Banner Prioritas */}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-30 px-3">
        <div className="mx-auto flex max-w-full flex-col gap-2">
          {/* Top bar mengambang: Brand VULKAS (tengah di mobile, kiri di desktop) + Settings + Lokasi + User */}
          <div className="relative flex items-center justify-between gap-2">
            <div className="pointer-events-auto flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
              {/* Brand VULKAS: tengah atas di mobile (Vulkas-Teks.png), kiri di desktop (Vulkas-logo.png), tanpa bg, tidak bisa diselect */}
              <span className="pointer-events-none absolute left-1/2 inline-flex h-11 -translate-x-1/2 select-none items-center justify-center md:pointer-events-auto md:static md:translate-x-0 md:px-1">
                <img
                  src="/Vulkas-Teks.png"
                  alt="VULKAS"
                  draggable={false}
                  className="block h-5 w-auto select-none object-contain md:hidden"
                />
                <img
                  src="/Vulkas-logo.png"
                  alt="VULKAS"
                  draggable={false}
                  className="hidden h-6 w-auto select-none object-contain md:block"
                />
              </span>

              <button
                type="button"
                onClick={onOpenSettings}
                aria-label={`Pengaturan lingkar ${state.circle.name}`}
                title={`Pengaturan lingkar ${state.circle.name}`}
                className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border/80 bg-card/95 text-primary shadow-floating transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Settings className="size-5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onOpenCheckin}
                aria-label={
                  locationDenied ? "Lokasi tidak dibagikan" : "Lokasi dibagikan"
                }
                title={
                  locationDenied ? "Lokasi tidak dibagikan" : "Lokasi dibagikan"
                }
                className={cn(
                  "inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border/80 bg-card/95 shadow-floating transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  locationDenied ? "text-muted-foreground" : "text-safe",
                )}
              >
                <Radio className="size-5" aria-hidden="true" />
              </button>
            </div>

            <a
              href="/operator"
              aria-label="Buka Dashboard Operator Pusdalops"
              title="Dashboard Operator Pusdalops"
              className="pointer-events-auto inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-border/80 bg-card/95 text-foreground shadow-floating transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <User className="size-5" aria-hidden="true" />
            </a>
          </div>

          {/* Pemberitahuan singkat (mis. setelah check-in atau bergabung) */}
          {visibleJoinedNotice && (
            <div
              role="status"
              className="pointer-events-auto flex items-center justify-between gap-2 rounded-full border border-safe/30 bg-card/95 px-3.5 py-2 text-[13px] font-bold text-safe shadow-floating md:mx-auto md:w-full md:max-w-lg"
            >
              <span className="flex min-w-0 items-center gap-2">
                <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{visibleJoinedNotice}</span>
              </span>
              <button
                type="button"
                aria-label="Tutup pemberitahuan"
                onClick={() => setVisibleJoinedNotice(null)}
                className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Area Banner Berprioritas — Maksimal 1 tampil bersamaan (3.4, AC-L-04) */}
          {activeBanners.length > 0 && (
            <div
              aria-label="Pemberitahuan Lingkar"
              className="pointer-events-auto space-y-1.5 md:mx-auto md:w-full md:max-w-lg"
            >
              {visibleBanners.map((b) => {
                const canDismiss = b.priority > 2;
                return (
                  <div
                    key={b.priority}
                    role="status"
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-[20px] border px-3.5 py-2.5 text-[13px] font-bold shadow-floating",
                      b.tone === "danger"
                        ? "border-destructive/50 bg-destructive text-white"
                        : b.tone === "warning"
                          ? "border-warning/60 bg-card/95 text-foreground"
                          : "border-primary/25 bg-card/95 text-foreground",
                    )}
                  >
                    <span className="flex min-w-0 flex-1 items-center gap-2">
                      <AlertTriangle
                        className={cn(
                          "size-4 shrink-0",
                          b.tone === "danger"
                            ? "text-white"
                            : b.tone === "warning"
                              ? "text-alert"
                              : "text-primary",
                        )}
                        aria-hidden="true"
                      />
                      <span className="line-clamp-2 leading-snug">{b.text}</span>
                    </span>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {b.actionLabel &&
                        (b.actionId === "report_safety" ||
                          b.actionId === "checkin" ||
                          b.actionId === "pending_requests" ||
                          b.actionId === "add_admin") && (
                          <Button
                            type="button"
                            size="sm"
                            variant={
                              b.tone === "danger" ? "accent" : "outline"
                            }
                            className="h-9 px-3 text-xs"
                            onClick={() => {
                              if (b.actionId === "report_safety") {
                                onOpenSafetyStatus();
                              } else if (b.actionId === "checkin") {
                                onOpenCheckin();
                              } else if (b.actionId === "pending_requests") {
                                onOpenJoinRequests();
                              } else if (b.actionId === "add_admin") {
                                onOpenSettings();
                              }
                            }}
                          >
                            {b.actionLabel}
                          </Button>
                        )}

                      {activeBanners.length > 1 && b === visibleBanners[0] && (
                        <button
                          type="button"
                          onClick={() => setShowAllBanners((v) => !v)}
                          aria-label={
                            showAllBanners
                              ? "Sembunyikan pemberitahuan tambahan"
                              : `Lihat ${activeBanners.length - 1} pemberitahuan lainnya`
                          }
                          className={cn(
                            "inline-flex h-8 cursor-pointer items-center justify-center rounded-full px-2.5 text-xs font-extrabold transition-colors",
                            b.tone === "danger"
                              ? "bg-white/20 text-white hover:bg-white/30"
                              : "bg-secondary text-secondary-foreground hover:bg-secondary/80",
                          )}
                        >
                          {showAllBanners
                            ? "Tutup"
                            : `+${activeBanners.length - 1}`}
                        </button>
                      )}

                      {canDismiss && (
                        <button
                          type="button"
                          aria-label="Tutup pemberitahuan"
                          onClick={() => handleDismissBanner(b.priority)}
                          className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          <X className="size-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Lapisan 5: Bottom Sheet 3-Posisi Biru (Mobile) / Panel Samping Kiri 400px (Desktop) */}
      <CircleBottomSheet snap={snap} onSnapChange={setSnap}>
        {sheetContentOverride ? (
          sheetContentOverride
        ) : (
          <div className="space-y-3">
            {/* 4.1 Hero Card — Midnight Navy (selalu terlihat sejak Rendah) */}
            <Card variant="navy" className="p-3.5">
              {/* Baris 1: Nama lingkar · jumlah anggota + Badge MODE DARURAT */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                <div className="min-w-0">
                  <h2 className="truncate text-2xl font-extrabold leading-[1.2] tracking-[-0.02em] text-white">
                    {state.circle.name}
                  </h2>
                  <p className="mt-0.5 text-[13px] font-semibold text-white/75">
                    {state.members.length} anggota
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {state.emergency.active && (
                    <Badge variant="danger" className="uppercase tracking-wide">
                      <ShieldAlert className="size-3.5" aria-hidden="true" />
                      <span>MODE DARURAT</span>
                    </Badge>
                  )}
                  {pendingOutboxCount > 0 && (
                    <Badge variant="warning">
                      {pendingOutboxCount} menunggu sinyal
                    </Badge>
                  )}
                </div>
              </div>

              {/* Baris 2: Gunung terkait & level resmi (ketuk -> scroll ke Gunung Terkait 4.4) */}
              {activeVolcanoName && (relatedProfile || volcanoDetail) ? (
                <button
                  type="button"
                  onClick={handleScrollToVolcano}
                  className="mt-2 flex w-full cursor-pointer items-center justify-between gap-2 rounded-2xl bg-white/10 px-3 py-2 text-left text-[13px] font-semibold text-white/95 transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span className="truncate">
                    G. {activeVolcanoName} ·{" "}
                    {VOLCANO_LEVEL_NAMES[activeVolcanoLevel]}
                    {activeVolcanoSince
                      ? ` sejak ${formatDateId(activeVolcanoSince)}`
                      : ""}
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-accent" aria-hidden="true" />
                </button>
              ) : (
                <p className="mt-2 text-[13px] font-semibold text-white/95">
                  {targetVolcanoCode
                    ? "Informasi gunung terkait belum tersedia"
                    : "Lokasi belum dibagikan — bagikan lokasi atau tambah tempat untuk melihat gunung terdekat"}
                </p>
              )}
            </Card>

            {/* 4.2 Dua Tombol Aksi Utama (pill >= 56px, posisi & warna tetap saat Darurat — AC-L-09) */}
            <div
              aria-label="Aksi Cepat Lingkar"
              className="grid grid-cols-2 gap-2.5"
            >
              <Button
                type="button"
                variant="default"
                className="h-14 text-[15px]"
                onClick={onOpenCheckin}
              >
                <MapPin className="size-4" aria-hidden="true" />
                <span>Check-in</span>
              </Button>
              <Button
                type="button"
                variant="accent"
                className="h-14 text-[15px]"
                onClick={onOpenSafetyStatus}
              >
                <ShieldCheck className="size-4" aria-hidden="true" />
                <span>Lapor Kondisi</span>
              </Button>
            </div>

            {/* 4.3 Daftar Anggota Keluarga */}
            <section
              aria-label="Daftar Anggota Keluarga"
              className="space-y-2.5 pt-1"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-extrabold text-white">
                  Anggota Keluarga ({state.members.length})
                </h3>
              </div>

              <div className="grid gap-2.5">
                {visibleMemberCards.map((member) => {
                  const isStale24h = Boolean(member.location?.stale_24h);
                  const ageLabel = member.location
                    ? formatMemberAgeId(member.location.age_ms)
                    : null;
                  const unreportedInEmergency =
                    state.emergency.active && !member.safety_status;

                  const initial =
                    member.nickname.trim().charAt(0).toUpperCase() || "?";

                  return (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => onSelectMember(member)}
                      className={cn(
                        "w-full cursor-pointer rounded-[22px] border bg-card p-3.5 text-left text-card-foreground transition-colors hover:bg-card/95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                        unreportedInEmergency
                          ? "border-destructive ring-2 ring-destructive/60"
                          : isStale24h
                            ? "border-dashed border-white/60 bg-card/95"
                            : "border-transparent",
                      )}
                    >
                      <div className="space-y-2.5">
                        {/* 1. Baris atas: Inisial + Nama + Badge + Chevron */}
                        <div className="flex items-center justify-between gap-2.5">
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-extrabold text-secondary-foreground">
                              {initial}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate text-[16px] font-extrabold leading-tight text-foreground">
                                  {member.nickname}
                                </span>
                                {member.id === state.me.id && (
                                  <Badge
                                    variant="secondary"
                                    className="px-2 py-0.5 text-[10px]"
                                  >
                                    Saya
                                  </Badge>
                                )}
                                {member.role === "admin" && (
                                  <Badge
                                    variant="accent"
                                    className="px-2 py-0.5 text-[10px]"
                                  >
                                    <Star
                                      className="size-2.5 fill-current"
                                      aria-hidden="true"
                                    />
                                    <span>Pengelola</span>
                                  </Badge>
                                )}
                              </div>
                              {ageLabel && (
                                <p
                                  className={cn(
                                    "mt-0.5 flex items-center gap-1 text-[12px] font-semibold",
                                    isStale24h
                                      ? "text-muted-foreground"
                                      : "text-primary",
                                  )}
                                >
                                  <Clock
                                    className="size-3 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span className="truncate">
                                    {isStale24h
                                      ? `Data lama · ${ageLabel}`
                                      : ageLabel}
                                  </span>
                                </p>
                              )}
                            </div>
                          </div>

                          <ChevronRight
                            className="size-5 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                        </div>

                        {/* 2. Status keselamatan manusia (ikon + teks; "Aman" selalu dengan pelapor & waktu) */}
                        {member.safety_status ? (
                          <Badge
                            variant={
                              member.safety_status.status === "safe"
                                ? "safe-soft"
                                : member.safety_status.status === "need_help"
                                  ? "danger-soft"
                                  : "warning-soft"
                            }
                            className="h-auto max-w-full justify-start whitespace-normal rounded-2xl px-3 py-1.5 text-left text-[13px] leading-snug"
                          >
                            {member.safety_status.status === "safe" ? (
                              <CheckCircle2
                                className="size-3.5 shrink-0"
                                aria-hidden="true"
                              />
                            ) : (
                              <AlertTriangle
                                className="size-3.5 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <span>
                              {formatSafetyStatusLine(member.safety_status)}
                            </span>
                          </Badge>
                        ) : unreportedInEmergency ? (
                          <Badge
                            variant="danger-soft"
                            className="h-auto max-w-full justify-start whitespace-normal rounded-2xl px-3 py-1.5 text-left text-[13px] leading-snug"
                          >
                            <AlertTriangle
                              className="size-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>
                              {member.nickname} — belum melapor
                              {ageLabel ? ` · lokasi terakhir ${ageLabel}` : ""}
                            </span>
                          </Badge>
                        ) : null}

                        {/* 3. Status baku faktual sistem (tanpa kata vonis) */}
                        <div className="rounded-2xl bg-background px-3 py-2 text-[13px] leading-relaxed text-foreground">
                          {member.risk_profile ? (
                            <p className="break-words">
                              {member.risk_profile.status_line}
                            </p>
                          ) : (
                            <p className="flex items-center gap-1.5 font-medium text-muted-foreground">
                              <MapPinOff
                                className="size-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>Lokasi tidak dibagikan</span>
                            </p>
                          )}
                        </div>

                        {/* 4. Peringatan sektor (diawali ⚠) */}
                        {member.risk_profile?.status_warnings.map((w) => (
                          <p
                            key={w}
                            className="rounded-xl bg-warning-soft px-3 py-2 text-[12px] font-bold leading-snug text-foreground"
                          >
                            ⚠ {w}
                          </p>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Di posisi Tengah (56%): tombol Lihat semua (n) bila anggota > 3 */}
              {snap === "mid" && sortedMembers.length > 3 && (
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full bg-card text-foreground hover:bg-card/90 md:hidden"
                  onClick={() => setSnap("high")}
                >
                  Lihat semua ({sortedMembers.length})
                </Button>
              )}
            </section>

            {/* 4.4 Gunung Terkait */}
            {activeVolcanoName && (relatedProfile || volcanoDetail) && (
              <div ref={volcanoSectionRef}>
                <Card variant="default">
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <VolcanoLevelBadge level={activeVolcanoLevel} />
                      {activeVolcanoSince && (
                        <span className="text-[13px] font-medium text-muted-foreground">
                          sejak {formatDateId(activeVolcanoSince)}
                        </span>
                      )}
                    </div>
                    <CardTitle className="mt-1">
                      G. {activeVolcanoName}
                    </CardTitle>
                    <CardDescription className="text-[14px] text-foreground/85">
                      {volcanoDetail?.primary_radius_km
                        ? `Radius larangan resmi ${volcanoDetail.primary_radius_km} km dari puncak`
                        : "Radius larangan: lihat rekomendasi resmi"}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {primaryRecommendation?.published_at && (
                      <p className="text-[13px] text-muted-foreground">
                        Sumber: MAGMA Indonesia, PVMBG · Rekomendasi{" "}
                        {formatDateId(primaryRecommendation.published_at)}
                      </p>
                    )}
                    {primaryRecommendation && (
                      <Button
                        type="button"
                        variant="outline"
                        className="w-full"
                        onClick={() =>
                          onOpenRecommendation(
                            activeVolcanoName,
                            primaryRecommendation,
                          )
                        }
                      >
                        <FileText className="size-4" aria-hidden="true" />
                        <span>Lihat Rekomendasi Resmi</span>
                      </Button>
                    )}
                  </CardContent>
                </Card>
              </div>
            )}

            {/* 4.5 Menu Lingkar (Grid 2 kolom, tile minimal 72px tinggi, ikon + label teks wajib) */}
            <section aria-label="Menu Lingkar" className="space-y-2.5">
              <h3 className="text-base font-extrabold text-white">
                Menu Lingkar
              </h3>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onOpenFixedPins}
                  className="flex min-h-[72px] cursor-pointer flex-col items-start justify-between gap-2 rounded-[20px] bg-card p-3.5 text-left text-card-foreground transition-colors hover:bg-card/95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <Home className="size-5 text-primary" aria-hidden="true" />
                  <span className="text-[14px] font-extrabold text-foreground">
                    Titik Tetap ({state.fixed_pins.length})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onOpenShareSummary}
                  className="flex min-h-[72px] cursor-pointer flex-col items-start justify-between gap-2 rounded-[20px] bg-card p-3.5 text-left text-card-foreground transition-colors hover:bg-card/95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <MessageCircle
                    className="size-5 text-safe"
                    aria-hidden="true"
                  />
                  <span className="text-[14px] font-extrabold text-foreground">
                    Bagikan Ringkasan
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onOpenPointSim}
                  className="flex min-h-[72px] cursor-pointer flex-col items-start justify-between gap-2 rounded-[20px] bg-card p-3.5 text-left text-card-foreground transition-colors hover:bg-card/95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <Compass className="size-5 text-primary" aria-hidden="true" />
                  <span className="text-[14px] font-extrabold text-foreground">
                    Cek Titik
                  </span>
                </button>

                {isAdmin && (
                  <button
                    type="button"
                    onClick={onOpenInvite}
                    className="flex min-h-[72px] cursor-pointer flex-col items-start justify-between gap-2 rounded-[20px] bg-accent p-3.5 text-left text-accent-foreground transition-colors hover:bg-accent/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  >
                    <Share2 className="size-5 text-ink" aria-hidden="true" />
                    <span className="text-[14px] font-extrabold text-accent-foreground">
                      Undang Keluarga
                    </span>
                  </button>
                )}

                {isAdmin && (
                  <button
                    type="button"
                    onClick={onOpenJoinRequests}
                    className="flex min-h-[72px] cursor-pointer flex-col items-start justify-between gap-2 rounded-[20px] bg-card p-3.5 text-left text-card-foreground transition-colors hover:bg-card/95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <UserPlus
                        className="size-5 text-primary"
                        aria-hidden="true"
                      />
                      {pendingRequestCount > 0 && (
                        <Badge variant="danger">{pendingRequestCount}</Badge>
                      )}
                    </div>
                    <span className="text-[14px] font-extrabold text-foreground">
                      Permintaan Bergabung
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="flex min-h-[72px] cursor-pointer flex-col items-start justify-between gap-2 rounded-[20px] bg-card p-3.5 text-left text-card-foreground transition-colors hover:bg-card/95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <Settings
                    className="size-5 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="text-[14px] font-extrabold text-foreground">
                    Pengaturan Lingkar
                  </span>
                </button>
              </div>
            </section>

            {/* Footer Atribusi Lengkap di akhir sheet */}
            <AttributionFooter
              compact
              updatedAt={state.sources.updated_at}
              dataMode={
                offline || state.sources.mode !== "LIVE API"
                  ? "snapshot"
                  : "live"
              }
              className="rounded-[24px] border-transparent bg-card"
            />
          </div>
        )}
      </CircleBottomSheet>
      {selectedSummit && (
        <>
          <div
            className="fixed inset-0 z-30"
            aria-hidden="true"
            onClick={() => setSelectedSummit(null)}
          />
          <div
            role="dialog"
            aria-label={`Informasi Gunung ${selectedSummit.name}`}
            className="fixed z-40 w-[min(320px,calc(100vw-2rem))] shadow-2xl"
            style={
              selectedSummit.point
                ? {
                    left: `${selectedSummit.point.x}px`,
                    top: `${selectedSummit.point.y}px`,
                    transform: "translate(-50%, calc(-100% - 14px))",
                  }
                : {
                    left: "50%",
                    top: "50%",
                    transform: "translate(-50%, -50%)",
                  }
            }
          >
            <div className="relative">
              <button
                type="button"
                aria-label="Tutup informasi gunung"
                onClick={() => setSelectedSummit(null)}
                className="absolute top-3 right-3 z-10 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white/15 text-sm font-bold text-white transition-colors hover:bg-white/25"
              >
                ✕
              </button>
              <VolcanoSummitInfo
                name={selectedSummit.name}
                detail={summitResult?.code === selectedSummit.code ? summitResult.detail : null}
                loading={summitResult?.code !== selectedSummit.code}
                location={summitLocation}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
