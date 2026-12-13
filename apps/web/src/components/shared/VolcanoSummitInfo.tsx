import { haversineKm } from "@vulkas/shared";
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

  const region = detail ? [detail.regency, detail.province].filter(Boolean).join(", ") : "";

  return (
    <div className="space-y-3 rounded-[20px] bg-ink p-4 text-white">
      <div>
        <h3 className="text-lg font-extrabold text-white">G. {detail?.name ?? name}</h3>
        {detail && (
          <p className="text-sm font-semibold text-white/80">
            {detail.status_label}
            {detail.since_date ? ` · sejak ${detail.since_date.slice(0, 10)}` : ""}
            {region ? ` · ${region}` : ""}
          </p>
        )}
      </div>
      {loading ? (
        <p role="status" className="text-sm text-white/80">Memuat informasi gunung…</p>
      ) : detail ? (
        <div className="space-y-2 rounded-2xl bg-white/10 p-3 text-sm">
          {distance !== null && (
            <p className="font-semibold text-white">
              {distance.toFixed(1).replace(".", ",")} km dari lokasi Anda ke puncak
            </p>
          )}
          <a
            className="inline-block rounded-full text-xs font-bold text-white underline decoration-accent decoration-2 underline-offset-4 transition-colors hover:text-accent"
            href={`/3d?code=${encodeURIComponent(detail.code)}`}
          >
            Buka Kontur 3D
          </a>
        </div>
      ) : (
        <p role="status" className="text-sm text-white/80">Informasi gunung belum dapat dimuat.</p>
      )}
    </div>
  );
}
