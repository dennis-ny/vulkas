import {
  AlertTriangle,
  ChevronRight,
  Compass,
  FileText,
  Home,
  MapPin,
  MessageCircle,
  RefreshCw,
  Settings,
  Share2,
  ShieldCheck,
  Star,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { VolcanoLevelBadge } from "@/components/shared";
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
  buildCircleBanners,
  type CircleMemberStateDto,
  type CircleStateResponse,
  formatMemberAgeId,
  formatSafetyStatusLine,
} from "@/lib/circle-api";
import {
  fetchVolcanoMapDetail,
  type VolcanoMapDetail,
} from "@/lib/radar-map-geo";
import { cn } from "@/lib/utils";
import { CircleMapCanvas } from "./CircleMapCanvas";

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
  onOpenWithMember: () => void;
  onOpenFixedPins: () => void;
  onOpenShareSummary: () => void;
  onOpenJoinRequests: () => void;
  onOpenSettings: () => void;
}

/**
 * Layar S-07: Peta Lingkar Bersama & Daftar Anggota Keluarga.
 * Kata "Aman" di layar ini HANYA pernah muncul melalui formatSafetyStatusLine()
 * (status keselamatan yang dilaporkan manusia beserta nama pelapor dan jamnya).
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
  onOpenWithMember,
  onOpenFixedPins,
  onOpenShareSummary,
  onOpenJoinRequests,
  onOpenSettings,
}: CircleMainMapScreenProps) {
  const [volcanoDetail, setVolcanoDetail] = useState<VolcanoMapDetail | null>(
    null,
  );
  const [showAllBanners, setShowAllBanners] = useState(false);

  // Cari gunung utama dari mode darurat atau anggota pertama yang punya profil risiko
  const primaryVolcanoFromMember =
    state.members.find((m) => m.risk_profile?.volcano)?.risk_profile?.volcano ??
    state.fixed_pins.find((p) => p.risk_profile?.volcano)?.risk_profile
      ?.volcano ??
    null;

  const primaryRecommendation =
    state.members.find((m) => m.risk_profile?.recommendation)?.risk_profile
      ?.recommendation ??
    state.fixed_pins.find((p) => p.risk_profile?.recommendation)?.risk_profile
      ?.recommendation ??
    null;

  const targetVolcanoCode =
    state.emergency.volcano_code ?? primaryVolcanoFromMember?.code ?? "SMR";

  useEffect(() => {
    let active = true;
    fetchVolcanoMapDetail(targetVolcanoCode).then((detail) => {
      if (active && detail) setVolcanoDetail(detail);
    });
    return () => {
      active = false;
    };
  }, [targetVolcanoCode]);

  const banners = buildCircleBanners({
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

  const visibleBanners = showAllBanners ? banners : banners.slice(0, 1);

  return (
    <div data-screen="S-07" className="space-y-4">
      {/* Header Lingkar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-extrabold tracking-tight text-foreground">
              {state.circle.name}
            </h2>
            <Badge variant="secondary">
              {state.members.length} anggota
            </Badge>
            {pendingOutboxCount > 0 && (
              <Badge variant="warning-soft">
                {pendingOutboxCount} menunggu sinyal
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Perangkat Anda: <strong className="text-foreground">{state.me.nickname}</strong>
            {state.me.role === "admin" ? " (Pengelola ★)" : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenFixedPins}
          >
            <Home className="size-3.5" aria-hidden="true" />
            <span>Tempat ({state.fixed_pins.length})</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenShareSummary}
          >
            <MessageCircle className="size-3.5" aria-hidden="true" />
            <span>Ringkasan WA</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenPointSim}
          >
            <Compass className="size-3.5" aria-hidden="true" />
            <span>Cek Titik</span>
          </Button>
          {state.me.role === "admin" && (
            <Button
              type="button"
              variant="accent"
              size="sm"
              onClick={onOpenInvite}
            >
              <Share2 className="size-3.5" aria-hidden="true" />
              <span>Undang</span>
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Pengaturan lingkar"
            onClick={onOpenSettings}
          >
            <Settings className="size-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Segarkan data lingkar"
            disabled={refreshing}
            onClick={onRefresh}
          >
            <RefreshCw
              className={cn("size-4", refreshing && "animate-spin")}
              aria-hidden="true"
            />
          </Button>
        </div>
      </div>

      {/* Area Banner Berprioritas (1–6) */}
      {banners.length > 0 && (
        <div className="space-y-2" aria-label="Pemberitahuan Lingkar">
          {visibleBanners.map((b) => (
            <div
              key={b.priority}
              role="status"
              className={cn(
                "flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs font-bold",
                b.tone === "danger"
                  ? "border-destructive/40 bg-destructive text-white"
                  : b.tone === "warning"
                    ? "border-warning/40 bg-warning/15 text-foreground"
                    : "border-primary/25 bg-secondary/60 text-foreground",
              )}
            >
              <span className="flex items-center gap-2">
                <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                <span>{b.text}</span>
              </span>
              {b.actionLabel &&
                (b.actionId === "report_safety" ||
                  b.actionId === "checkin" ||
                  b.actionId === "pending_requests" ||
                  b.actionId === "add_admin") && (
                  <Button
                    type="button"
                    size="sm"
                    variant={b.tone === "danger" ? "secondary" : "outline"}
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
            </div>
          ))}
          {banners.length > 1 && (
            <button
              type="button"
              onClick={() => setShowAllBanners((v) => !v)}
              className="cursor-pointer text-xs font-bold text-primary hover:underline"
            >
              {showAllBanners
                ? "Sembunyikan pemberitahuan tambahan"
                : `Lihat ${banners.length - 1} pemberitahuan lainnya`}
            </button>
          )}
        </div>
      )}

      {/* Peta MapLibre 2D OpenStreetMap */}
      <CircleMapCanvas
        volcano={volcanoDetail}
        members={state.members}
        fixedPins={state.fixed_pins}
        onSelectMember={onSelectMember}
      />

      {/* Aksi Cepat Keluarga: Check-in (S-09), Lapor Kondisi (S-10), Bersama Saya (S-11) */}
      <div
        aria-label="Aksi Cepat Lingkar"
        className="grid grid-cols-1 gap-2 sm:grid-cols-3"
      >
        <Button type="button" onClick={onOpenCheckin}>
          <MapPin className="size-4" aria-hidden="true" />
          <span>Check-in</span>
        </Button>
        <Button type="button" variant="accent" onClick={onOpenSafetyStatus}>
          <ShieldCheck className="size-4" aria-hidden="true" />
          <span>Lapor Kondisi</span>
        </Button>
        <Button type="button" variant="outline" onClick={onOpenWithMember}>
          <Users className="size-4" aria-hidden="true" />
          <span>Bersama Saya</span>
        </Button>
      </div>

      {/* Ringkasan Gunung Terkait & Tautan Rekomendasi Resmi (S-17) */}
      {(primaryVolcanoFromMember || volcanoDetail) && (
        <Card>
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <VolcanoLevelBadge
                  level={
                    (primaryVolcanoFromMember?.status_level ??
                      volcanoDetail?.status_level ??
                      1) as 1 | 2 | 3 | 4
                  }
                />
                {(primaryVolcanoFromMember?.status_since ??
                  volcanoDetail?.since_date) && (
                  <span className="text-xs font-medium text-muted-foreground">
                    sejak{" "}
                    {primaryVolcanoFromMember?.status_since ??
                      volcanoDetail?.since_date}
                  </span>
                )}
              </div>
              <p className="text-sm font-extrabold text-foreground">
                G. {primaryVolcanoFromMember?.name ?? volcanoDetail?.name}
                {volcanoDetail?.primary_radius_km
                  ? ` · Radius larangan resmi ${volcanoDetail.primary_radius_km} km`
                  : ""}
              </p>
            </div>

            {primaryRecommendation && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={() =>
                  onOpenRecommendation(
                    primaryVolcanoFromMember?.name ??
                      volcanoDetail?.name ??
                      "Gunung Api",
                    primaryRecommendation,
                  )
                }
              >
                <FileText className="size-3.5" aria-hidden="true" />
                <span>Rekomendasi Resmi</span>
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {/* Ajakan Undang Keluarga jika baru 1 anggota */}
      {state.members.length === 1 && state.me.role === "admin" && (
        <Card className="border-dashed border-primary/40 bg-secondary/35">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">
              Belum ada anggota keluarga lain
            </CardTitle>
            <CardDescription>
              Bagikan kode keluarga kepada anggota lain agar posisi dan kondisi
              mereka tampil di peta ini.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button type="button" size="sm" onClick={onOpenInvite}>
              <Share2 className="size-3.5" aria-hidden="true" />
              <span>Undang Keluarga</span>
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Daftar Kartu Anggota Keluarga */}
      <section aria-label="Daftar Anggota Keluarga" className="space-y-2.5">
        <h3 className="text-sm font-extrabold text-foreground">
          Anggota Keluarga ({state.members.length})
        </h3>

        <div className="grid gap-3">
          {state.members.map((member) => {
            const isStale24h = Boolean(member.location?.stale_24h);
            const ageLabel = member.location
              ? formatMemberAgeId(member.location.age_ms)
              : null;

            return (
              <button
                key={member.id}
                type="button"
                onClick={() => onSelectMember(member)}
                className={cn(
                  "w-full cursor-pointer rounded-[24px] border bg-card p-4 text-left transition-colors hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isStale24h
                    ? "border-dashed border-border opacity-75"
                    : "border-border shadow-sm",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-extrabold text-foreground">
                        {member.nickname}
                      </span>
                      {member.role === "admin" && (
                        <Badge variant="accent" className="px-2 py-0.5 text-[10px]">
                          <Star className="size-2.5 fill-current" aria-hidden="true" />
                          <span>Pengelola</span>
                        </Badge>
                      )}
                      {ageLabel && (
                        <span
                          className={cn(
                            "text-[11px] font-semibold",
                            isStale24h
                              ? "text-muted-foreground"
                              : "text-primary",
                          )}
                        >
                          {isStale24h ? `Data lama · ${ageLabel}` : ageLabel}
                        </span>
                      )}
                    </div>

                    {/* Laporan keselamatan manusia (satu-satunya sumber kata "Aman") */}
                    {member.safety_status && (
                      <Badge
                        variant={
                          member.safety_status.status === "safe"
                            ? "safe-soft"
                            : member.safety_status.status === "need_help"
                              ? "danger-soft"
                              : "warning-soft"
                        }
                        className="text-xs"
                      >
                        {formatSafetyStatusLine(member.safety_status)}
                      </Badge>
                    )}

                    {/* Status baku faktual sistem (bebas kata vonis) */}
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {member.risk_profile ? (
                        member.risk_profile.status_line
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="size-3" aria-hidden="true" />
                          Lokasi tidak dibagikan
                        </span>
                      )}
                    </p>

                    {/* Peringatan sektor (bila ada) */}
                    {member.risk_profile?.status_warnings.map((w) => (
                      <p
                        key={w}
                        className="rounded-xl bg-warning/15 px-2.5 py-1.5 text-[11px] font-bold text-foreground"
                      >
                        {w}
                      </p>
                    ))}
                  </div>

                  <ChevronRight
                    className="mt-1 size-5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
