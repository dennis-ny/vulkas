import { haversineKm, OFFICIAL_ATTRIBUTION } from "@vulkas/shared";
import type { VolcanoMapDetail } from "@/lib/radar-map-geo";


export function VolcanoSummitInfo({
  name,
  detail,
  loading,
  location,
}: {
  name: string;
  detail: VolcanoMapDetail | null;
  loading: boolean;
  location?: { lat: number; lng: number } | null;
}) {
  const distance = detail && location
    ? haversineKm([location.lng, location.lat], [detail.lng, detail.lat])
    : null;

  const updatedAt = detail?.recommendation_date ?? detail?.since_date;
  const region = detail ? [detail.regency, detail.province].filter(Boolean).join(", ") : "";

  return (
    <div className="space-y-3 rounded-[24px] border border-border bg-card p-4 text-card-foreground">
      <div>
        <h3 className="text-lg font-extrabold">G. {detail?.name ?? name}</h3>
        {detail && (
          <p className="text-sm font-semibold text-muted-foreground">
            {detail.status_label}
            {detail.since_date ? ` · sejak ${detail.since_date.slice(0, 10)}` : ""}
            {region ? ` · ${region}` : ""}
          </p>
        )}
      </div>
      {loading ? (
        <p role="status" className="text-sm text-muted-foreground">Memuat informasi gunung…</p>
      ) : detail ? (
        <div className="space-y-2 rounded-2xl bg-muted/50 p-3 text-sm">
          {distance !== null && (
            <p>{distance.toFixed(1).replace(".", ",")} km dari lokasi Anda ke puncak</p>
          )}
          <p className="font-semibold">
            {detail.primary_radius_km === null
              ? "Radius larangan utama belum tersedia"
              : `Radius larangan utama resmi ${detail.primary_radius_km} km dari puncak`}
          </p>
          {detail.recommendation_text && (
            <details>
              <summary className="cursor-pointer font-semibold text-primary">Rekomendasi resmi PVMBG</summary>
              <p className="mt-2 whitespace-pre-line">{detail.recommendation_text}</p>
            </details>
          )}
          <a className="inline-block rounded-full px-2 py-1 text-xs font-bold text-primary underline" href={`/3d?code=${encodeURIComponent(detail.code)}`}>
            Buka Kontur 3D
          </a>
        </div>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">Informasi gunung belum dapat dimuat.</p>
      )}
      <footer className="space-y-0.5 border-t border-border pt-2 text-xs text-muted-foreground">
        <p>
          Sumber: {OFFICIAL_ATTRIBUTION.provider}
          {updatedAt ? ` · Diperbarui ${updatedAt.slice(0, 10)}` : ""}
        </p>
        <p>{OFFICIAL_ATTRIBUTION.disclaimer}</p>
      </footer>
    </div>
  );
}
