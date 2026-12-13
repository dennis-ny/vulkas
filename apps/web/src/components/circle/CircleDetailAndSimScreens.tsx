import { OFFICIAL_ATTRIBUTION } from "@vulkas/shared";
import {
  ArrowLeft,
  BookOpen,
  Compass,
  ExternalLink,
  FileText,
  Loader2,
  MapPin,
  ShieldCheck,
  Star,
} from "lucide-react";
import { useRef, useState } from "react";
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
  type CircleMemberStateDto,
  type CircleRiskProfileDto,
  fetchPublicRisk,
  formatDateId,
  formatMemberAgeId,
  formatSafetyStatusLine,
  GEOHAZARD_GLOSSARY,
  type PublicRiskResponse,
} from "@/lib/circle-api";
import { cn } from "@/lib/utils";
import {
  CIRCLE_SHEET_HEIGHT_DVH,
  CircleBottomSheet,
  type CircleSheetSnap,
} from "./CircleBottomSheet";
import { CirclePointPickerMap } from "./CirclePointPickerMap";

function formatLocationSourceLabel(
  loc: CircleMemberStateDto["location"],
): string {
  if (!loc) return "Lokasi tidak dibagikan";
  if (loc.source === "pin") {
    return loc.pin_label ? `Check-in di ${loc.pin_label}` : "Check-in titik tetap";
  }
  return "Lokasi GPS";
}

function RiskDetailBlock({
  risk,
  onOpenRecommendation,
}: {
  risk: CircleRiskProfileDto;
  onOpenRecommendation?: () => void;
}) {
  const regionLine = [risk.geohazard.regency, risk.geohazard.province]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="space-y-3">
      {risk.volcano && (
        <div className="space-y-2 rounded-2xl bg-background p-4">
          <div className="flex flex-wrap items-center gap-2">
            <VolcanoLevelBadge level={risk.volcano.status_level} />
            {risk.volcano.status_since && (
              <span className="text-xs font-medium text-muted-foreground">
                sejak {formatDateId(risk.volcano.status_since)}
              </span>
            )}
          </div>
          <p className="text-base font-extrabold text-foreground">
            G. {risk.volcano.name} ({risk.volcano.code})
          </p>
          <p className="text-sm font-semibold text-foreground">
            {risk.volcano.distance_km.toFixed(1).replace(".", ",")} km arah{" "}
            {risk.volcano.sector_name} dari puncak
          </p>
          <p className="text-xs text-muted-foreground">
            {!risk.exclusion.unreadable &&
            risk.exclusion.primary_radius_km !== null
              ? risk.exclusion.inside_primary
                ? `Berada di dalam radius larangan resmi ${risk.exclusion.primary_radius_km} km`
                : `Berada di luar radius larangan resmi ${risk.exclusion.primary_radius_km} km`
              : "Radius larangan: lihat rekomendasi resmi"}
          </p>

          {risk.exclusion.sector_warnings.map((w) => (
            <p
              key={w}
              className="rounded-xl bg-warning/15 px-3 py-2 text-xs font-bold text-foreground"
            >
              ⚠ {w}
            </p>
          ))}
        </div>
      )}

      {/* Detail Kebencanaan dari /my-location */}
      <div className="grid gap-2 rounded-2xl border border-border bg-card p-4 text-xs sm:grid-cols-2">
        {regionLine && (
          <div>
            <span className="block text-[11px] text-muted-foreground">
              Wilayah
            </span>
            <span className="font-bold text-foreground">{regionLine}</span>
          </div>
        )}
        <div>
          <span className="block text-[11px] text-muted-foreground">
            Kawasan Rawan Bencana (KRB)
          </span>
          <span className="font-bold text-foreground">
            {risk.hazard_unavailable
              ? "Data bahaya belum tersedia"
              : (risk.geohazard.krb_level ?? "Di luar KRB terpetakan")}
          </span>
        </div>
        <div>
          <span className="block text-[11px] text-muted-foreground">
            Kerentanan Gerakan Tanah
          </span>
          <span className="font-bold text-foreground">
            {risk.hazard_unavailable
              ? "Belum tersedia"
              : (risk.geohazard.landslide_class ?? "Tidak terpetakan")}
          </span>
        </div>
        <div>
          <span className="block text-[11px] text-muted-foreground">
            Kelas Rawan Gempa
          </span>
          <span className="font-bold text-foreground">
            {risk.geohazard.earthquake_class ?? "Tidak terpetakan"}
          </span>
        </div>
        {risk.geohazard.tsunami && (
          <div>
            <span className="block text-[11px] text-muted-foreground">
              Potensi Tsunami
            </span>
            <span className="font-bold text-foreground">
              {risk.geohazard.tsunami}
            </span>
          </div>
        )}
      </div>

      {/* Catatan advisory terpisah dari KRB (Bagian 8.1) */}
      {risk.geohazard.volcano_advisory && (
        <div className="rounded-2xl border border-border bg-muted/60 p-3.5 text-xs text-muted-foreground">
          <span className="mb-1 block font-bold text-foreground">
            Catatan Pemodelan / Advisory (Bukan Level KRB)
          </span>
          <p className="leading-relaxed">{risk.geohazard.volcano_advisory}</p>
        </div>
      )}

      {risk.recommendation && onOpenRecommendation && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full"
          onClick={onOpenRecommendation}
        >
          <FileText className="size-4" aria-hidden="true" />
          <span>Lihat Rekomendasi Resmi Utuh (S-17)</span>
        </Button>
      )}
    </div>
  );
}

// ============================================================================
// S-08: Detail Anggota Keluarga + Glosarium Ketuk Istilah
// ============================================================================

export function CircleMemberDetailScreen({
  member,
  isMe = false,
  onBack,
  onOpenRecommendation,
  onOpenSafetyStatus,
}: {
  member: CircleMemberStateDto;
  isMe?: boolean;
  onBack: () => void;
  onOpenRecommendation: (
    volcanoName: string,
    rec: NonNullable<CircleRiskProfileDto["recommendation"]>,
  ) => void;
  onOpenSafetyStatus?: (memberId: string) => void;
}) {
  const [activeTermKey, setActiveTermKey] = useState<string | null>(null);
  const activeEntry =
    GEOHAZARD_GLOSSARY.find((g) => g.key === activeTermKey) ?? null;

  const initial = member.nickname.trim().charAt(0).toUpperCase() || "?";

  return (
    <div data-screen="S-08" className="mx-auto max-w-xl space-y-3.5">
      {/* Header Anggota di atas sheet biru */}
      <div className="flex items-start gap-2.5">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="mt-0.5 shrink-0 text-white hover:bg-white/15 hover:text-white"
          aria-label="Kembali ke peta lingkar"
          onClick={onBack}
        >
          <ArrowLeft className="size-5" />
        </Button>

        <span className="mt-0.5 inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-sm font-extrabold text-ink">
          {initial}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h2 className="truncate text-xl font-extrabold tracking-tight text-white">
              {member.nickname}
            </h2>
            {isMe && (
              <Badge variant="secondary" className="px-2 py-0.5 text-[10px]">
                Saya
              </Badge>
            )}
            {member.role === "admin" && (
              <Badge variant="accent" className="px-2 py-0.5 text-[10px]">
                <Star className="size-2.5 fill-current" aria-hidden="true" />
                <span>Pengelola</span>
              </Badge>
            )}
          </div>
          <p className="mt-0.5 text-xs font-medium text-white/85">
            {formatLocationSourceLabel(member.location)}
            {member.location
              ? ` · ${formatMemberAgeId(member.location.age_ms)}`
              : ""}
          </p>
        </div>
      </div>

      {/* Status Keselamatan Manusia */}
      {member.safety_status && (
        <Badge
          variant={
            member.safety_status.status === "safe"
              ? "safe"
              : member.safety_status.status === "need_help"
                ? "danger"
                : "warning"
          }
          className="h-auto w-full justify-start whitespace-normal rounded-2xl px-4 py-3 text-left text-sm font-extrabold leading-snug shadow-sm"
        >
          {formatSafetyStatusLine(member.safety_status)}
        </Badge>
      )}

      {/* Aksi Cepat untuk Anggota (S-10) */}
      {onOpenSafetyStatus && (
        <Button
          type="button"
          variant="accent"
          className="h-12 w-full text-[15px]"
          onClick={() => onOpenSafetyStatus(member.id)}
        >
          <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
          <span>
            {isMe
              ? "Laporkan Kondisi Saya"
              : `Laporkan Kondisi ${member.nickname}`}
          </span>
        </Button>
      )}

      {/* Profil Risiko Titik */}
      <Card>
        <CardHeader className="p-4 pb-2">
          <CardTitle className="text-base">Profil Risiko Posisi</CardTitle>
          <CardDescription>
            Fakta terukur berdasarkan data resmi MAGMA Indonesia, PVMBG.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-4 pt-1">
          {member.risk_profile ? (
            <RiskDetailBlock
              risk={member.risk_profile}
              onOpenRecommendation={
                member.risk_profile.recommendation
                  ? () =>
                      onOpenRecommendation(
                        member.risk_profile!.volcano?.name ?? "Gunung Api",
                        member.risk_profile!.recommendation!,
                      )
                  : undefined
              }
            />
          ) : (
            <p className="flex items-center gap-2 rounded-2xl bg-background p-4 text-sm text-muted-foreground">
              <MapPin className="size-4 shrink-0" aria-hidden="true" />
              <span>Lokasi tidak dibagikan oleh anggota ini.</span>
            </p>
          )}
        </CardContent>
      </Card>

      {/* Glosarium Ketuk Istilah (KRB, Awan Panas, Lahar, dll.) */}
      <Card>
        <CardHeader className="p-4 pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <BookOpen className="size-4 text-primary" aria-hidden="true" />
            <span>Glosarium Istilah Kebencanaan</span>
          </CardTitle>
          <CardDescription>
            Ketuk istilah di bawah untuk melihat penjelasan singkat dalam bahasa
            sehari-hari.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 p-4 pt-1">
          <div className="flex flex-wrap gap-2">
            {GEOHAZARD_GLOSSARY.map((item) => {
              const selected = activeTermKey === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() =>
                    setActiveTermKey(selected ? null : item.key)
                  }
                  className={cn(
                    "cursor-pointer rounded-full border px-3 py-1.5 text-xs font-bold transition-colors",
                    selected
                      ? "border-ink bg-ink text-white"
                      : "border-border bg-background text-foreground hover:bg-muted",
                  )}
                >
                  {item.term}
                </button>
              );
            })}
          </div>

          {activeEntry && (
            <div className="rounded-2xl bg-secondary/50 p-3.5 text-xs leading-relaxed text-foreground">
              <p className="font-extrabold">{activeEntry.term}</p>
              <p className="mt-1 text-muted-foreground">{activeEntry.summary}</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ============================================================================
// S-17: Rekomendasi Resmi Utuh (PVMBG)
// ============================================================================

export function CircleRecommendationScreen({
  volcanoName,
  recommendation,
  onBack,
}: {
  volcanoName: string;
  recommendation: NonNullable<CircleRiskProfileDto["recommendation"]>;
  onBack: () => void;
}) {
  return (
    <div data-screen="S-17" className="mx-auto max-w-xl space-y-4">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-white hover:bg-white/15 hover:text-white"
          aria-label="Kembali"
          onClick={onBack}
        >
          <ArrowLeft className="size-5" />
        </Button>
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-white">
            Rekomendasi Resmi G. {volcanoName}
          </h2>
          <p className="text-xs text-white/85">
            {recommendation.source} · Ref {recommendation.source_ref} · Terbit{" "}
            {formatDateId(recommendation.published_at)}
          </p>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <Badge variant="secondary" className="w-fit">
            Teks Asli MAGMA Indonesia, PVMBG (Utuh Tanpa Diubah)
          </Badge>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="whitespace-pre-line rounded-2xl bg-background p-4 text-sm leading-relaxed text-foreground">
            {recommendation.recommendation_text}
          </div>

          <Button type="button" variant="outline" size="sm" asChild>
            <a
              href="https://magma.esdm.go.id"
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink className="size-4" aria-hidden="true" />
              <span>Buka Portal Resmi MAGMA Indonesia</span>
            </a>
          </Button>

          <p className="text-[11px] text-muted-foreground">
            Sumber: {OFFICIAL_ATTRIBUTION.provider} · Diperbarui{" "}
            {formatDateId(recommendation.published_at)} ·{" "}
            {OFFICIAL_ATTRIBUTION.disclaimer}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

// ============================================================================
// S-19: Simulasi Cek Risiko Titik Peta (Tanpa Menyimpan Data)
// ============================================================================

export function CirclePointSimScreen({
  onBack,
  contextVolcanoCode,
}: {
  onBack: () => void;
  contextVolcanoCode?: string | null;
}) {
  const [picked, setPicked] = useState<{ lat: number; lng: number } | null>(
    null,
  );
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PublicRiskResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [snap, setSnap] = useState<CircleSheetSnap>("mid");

  const previewRequest = useRef(0);

  async function handleMapClick(lat: number, lng: number) {
    const request = ++previewRequest.current;
    setPicked({ lat, lng });
    setLoading(true);
    setErrorMsg(null);
    setSnap("mid");
    try {
      const res = await fetchPublicRisk(lat, lng);
      if (request !== previewRequest.current) return;
      if (!res.ok) {
        setResult(null);
        setErrorMsg(res.message);
        return;
      }
      setResult(res.data);
    } finally {
      if (request === previewRequest.current) setLoading(false);
    }
  }

  const hasSheet = Boolean(loading || errorMsg || result);

  return (
    <div
      data-screen="S-19"
      className="relative h-full w-full overflow-hidden bg-background"
    >
      {/* Peta Layar Penuh */}
      <div className="absolute inset-0 z-0">
        <CirclePointPickerMap
          contextVolcanoCode={contextVolcanoCode}
          pointVolcanoCode={result?.risk_profile.volcano?.code}
          pickedPoint={picked}
          onMapClick={handleMapClick}
          fullBleed
          overlayBottomStyle={
            hasSheet
              ? `calc(${CIRCLE_SHEET_HEIGHT_DVH[snap]}dvh + 10px)`
              : "5.75rem"
          }
        />
      </div>

      {/* Bilah Atas Mengambang: Mode Cek Titik + Tombol Selesai */}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-30 px-3">
        <div className="pointer-events-auto mx-auto flex max-w-xl items-center justify-between gap-2 rounded-full border border-white/20 bg-primary px-3 py-2 text-primary-foreground shadow-floating">
          <div className="flex min-w-0 items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-9 shrink-0 text-white hover:bg-white/15 hover:text-white"
              aria-label="Kembali"
              onClick={onBack}
            >
              <ArrowLeft className="size-5" />
            </Button>
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold leading-tight text-white">
                Mode Cek Titik — tidak disimpan
              </p>
              <p className="truncate text-[11px] font-medium text-white/80">
                {contextVolcanoCode ? "Ketuk lokasi mana pun di peta" : "Perbesar area, lalu ketuk lokasi di peta"}
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="accent"
            size="sm"
            className="h-9 shrink-0 px-4 text-xs"
            onClick={onBack}
          >
            Selesai
          </Button>
        </div>
      </div>

      {/* Sheet Hasil Simulasi Titik (muncul saat mengetuk peta) */}
      {hasSheet && (
        <CircleBottomSheet
          snap={snap}
          onSnapChange={setSnap}
          ariaLabel="Hasil Cek Risiko Titik Peta"
          fitContentDesktop
        >
          <div className="space-y-3">
            {loading && (
              <Card>
                <CardContent className="flex items-center justify-center gap-2 p-5 text-sm font-semibold text-muted-foreground">
                  <Loader2 className="size-4 animate-spin text-primary" />
                  <span>Mengambil profil risiko titik...</span>
                </CardContent>
              </Card>
            )}

            {errorMsg && !loading && (
              <Card className="border-destructive/30">
                <CardContent className="p-4 text-sm font-semibold text-destructive">
                  {errorMsg}
                </CardContent>
              </Card>
            )}

            {result && !loading && (
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center gap-2">
                    <Compass
                      className="size-4 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <CardTitle className="text-base">
                      Hasil Simulasi Titik ({picked?.lat.toFixed(4)},{" "}
                      {picked?.lng.toFixed(4)})
                    </CardTitle>
                  </div>
                  <CardDescription>
                    {result.risk_profile.status_line}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <RiskDetailBlock risk={result.risk_profile} />
                </CardContent>
              </Card>
            )}
          </div>
        </CircleBottomSheet>
      )}
    </div>
  );
}
