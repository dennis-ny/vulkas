import type { CircleMemberStateDto } from "@/lib/circle-api";
import { getVulnerabilityOption } from "@/lib/citizen-api";
import { createOsmStyle } from "@/lib/osm-style";
import {
  buildPrimaryRadiusGeoJson,
  buildSectorZonesGeoJson,
  formatGpsAgeId,
  type VolcanoMapDetail,
} from "@/lib/radar-map-geo";
import { useVolcanoCatalog } from "@/lib/use-volcano-catalog";
import type { VulnerabilityCategory } from "@vulkas/shared";
import {
  Loader2,
  LocateFixed,
  MapPin,
  MapPinOff,
  Settings,
  User,
} from "lucide-react";
import type * as maplibregl from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

export interface CitizenMyRiskMapProps {
  volcano: VolcanoMapDetail | null;
  userCoords: { lat: number; lng: number } | null;
  familyMembers?: CircleMemberStateDto[];
  locationUpdatedAt: string | null;
  vulnerability: VulnerabilityCategory;
  refreshingGps?: boolean;
  fullScreen?: boolean;
  bottomOffsetPct?: number;
  disableBottomTransition?: boolean;
  onOpenProfile: () => void;
  onRefreshGps: () => void;
  onMapTap?: () => void;
  onSelectSummit?: (code: string, name: string) => void;
}

const DEFAULT_CENTER: [number, number] = [118, -2.5];

function createOsmStyle(): maplibregl.StyleSpecification {
  return {
    version: 8,
    sources: {
      osm: {
        type: "raster",
        tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
        tileSize: 256,
        attribution: "© OpenStreetMap contributors",
      },
    },
    layers: [
      {
        id: "osm-tiles",
        type: "raster",
        source: "osm",
        minzoom: 0,
        maxzoom: 19,
      },
    ],
  };
}

function createSummitMarkerElement(
  name: string,
  statusLabel: string,
  onSelect: () => void,
): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "flex flex-col items-center pointer-events-none select-none";

  const pill = document.createElement("div");
  pill.className =
    "mb-1 whitespace-nowrap rounded-full border border-[#0F0B2C]/15 bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#0F0B2C] shadow-md";
  pill.textContent = `G. ${name} • ${statusLabel}`;

  const pin = document.createElement("button");
  pin.type = "button";
  pin.className =
    "flex size-7 items-center justify-center rounded-full border-2 border-white bg-[#0F0B2C] text-[12px] font-bold text-[#FED41E] shadow-lg";
  pin.textContent = "▲";
  pin.classList.add("pointer-events-auto", "cursor-pointer");
  pin.setAttribute("aria-label", `Lihat informasi G. ${name}`);
  pin.addEventListener("click", (event) => {
    event.stopPropagation();
    onSelect();
  });

  wrap.appendChild(pill);
  wrap.appendChild(pin);
  return wrap;
}

function createUserMarkerElement(): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "relative flex size-6 items-center justify-center";

  const pulse = document.createElement("span");
  pulse.className =
    "absolute inline-flex size-6 animate-ping rounded-full bg-[#303CEC]/45";

  const dot = document.createElement("span");
  dot.className =
    "relative inline-flex size-4 rounded-full border-2 border-white bg-[#303CEC] shadow-md";

  wrap.appendChild(pulse);
  wrap.appendChild(dot);
  return wrap;
}

/**
 * Peta MapLibre 2D berbasis OpenStreetMap untuk tab Risiko Saya (W-02):
 * - Titik lokasi pengguna (#303CEC pulse)
 * - Marker puncak gunung api terkait
 * - Poligon lingkaran radius larangan utama (#F65A4B)
 * - Poligon sektor bahaya rekomendasi (#F2994A)
 * - Atribusi resmi © OpenStreetMap contributors
 */
function createFamilyMemberMarkerElement(
  member: CircleMemberStateDto,
): HTMLElement {
  const isStale = Boolean(member.location?.stale_24h);
  const status = member.safety_status?.status;
  const dotColor =
    status === "need_help"
      ? "#F65A4B"
      : status === "evacuating"
        ? "#FED41E"
        : status === "safe"
          ? "#3C8558"
          : "#0F0B2C";

  const wrap = document.createElement("div");
  wrap.className = `flex flex-col items-center pointer-events-none select-none${
    isStale ? " opacity-60" : ""
  }`;

  const pill = document.createElement("div");
  pill.className =
    "mb-1 flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#0F0B2C]/20 bg-white px-2.5 py-0.5 text-[11px] font-extrabold text-[#0F0B2C] shadow-md";

  const dot = document.createElement("span");
  dot.className = "inline-block size-2 rounded-full";
  dot.style.backgroundColor = dotColor;

  const label = document.createElement("span");
  label.textContent = member.nickname;

  pill.appendChild(dot);
  pill.appendChild(label);

  const pin = document.createElement("div");
  pin.className = "size-3.5 rounded-full border-2 border-white shadow-md";
  pin.style.backgroundColor = dotColor;

  wrap.appendChild(pill);
  wrap.appendChild(pin);
  return wrap;
}

export function CitizenMyRiskMap({
  volcano,
  userCoords,
  familyMembers = [],
  locationUpdatedAt,
  vulnerability,
  refreshingGps = false,
  fullScreen = false,
  bottomOffsetPct = 36,
  disableBottomTransition = false,
  onOpenProfile,
  onRefreshGps,
  onMapTap,
  onSelectSummit,
}: CitizenMyRiskMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const mapLoadedRef = useRef(false);
  const summitMarkerRef = useRef<maplibregl.Marker | null>(null);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const familyMarkersRef = useRef<maplibregl.Marker[]>([]);

  const { summits } = useVolcanoCatalog();
  const catalogViewRef = useRef(true);
  const initialCatalogFitRef = useRef(false);
  const onSelectSummitRef = useRef(onSelectSummit);
  onSelectSummitRef.current = onSelectSummit;
  const selectedVolcanoCode = volcano?.code;

  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState(false);
  const [gpsAgeTick, setGpsAgeTick] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setGpsAgeTick(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  // Inisialisasi MapLibre GL secara aman hanya di sisi klien
  useEffect(() => {
    let cancelled = false;
    const container = containerRef.current;
    if (!container) return;

    import("maplibre-gl")
      .then((mod) => {
        if (cancelled || !containerRef.current) return;
        const ml = mod;
        ml.setWorkerUrl(maplibreWorkerUrl);
        const map = new ml.Map({
          container: containerRef.current,
          style: createOsmStyle(),
          center: DEFAULT_CENTER,
          zoom: 4,
          attributionControl: false,
        });

        map.on("load", () => {
          if (cancelled) return;
          mapLoadedRef.current = true;

          map.addSource("sector-zones", {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          });
          map.addLayer({
            id: "sector-zones-fill",
            type: "fill",
            source: "sector-zones",
            paint: {
              "fill-color": "#F2994A",
              "fill-opacity": 0.22,
            },
          });
          map.addLayer({
            id: "sector-zones-line",
            type: "line",
            source: "sector-zones",
            paint: {
              "line-color": "#F2994A",
              "line-width": 2,
              "line-dasharray": [3, 2],
            },
          });

          map.addSource("primary-radius", {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          });
          map.addSource("user-to-volcano-line", {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          });
          map.addLayer({
            id: "user-to-volcano-line-layer",
            type: "line",
            source: "user-to-volcano-line",
            paint: {
              "line-color": "#303CEC",
              "line-width": 2.5,
              "line-dasharray": [2, 2],
            },
          });
          map.addLayer({
            id: "primary-radius-fill",
            type: "fill",
            source: "primary-radius",
            paint: {
              "fill-color": "#F65A4B",
              "fill-opacity": 0.18,
            },
          });
          map.addLayer({
            id: "primary-radius-line",
            type: "line",
            source: "primary-radius",
            paint: {
              "line-color": "#F65A4B",
              "line-width": 2.5,
            },
          });
        });

        map.on("error", () => {
          // Abaikan error tile sementara agar peta tidak crash
        });

        mapRef.current = map;
        setMapReady(true);
      })
      .catch(() => {
        if (!cancelled) setMapError(true);
      });

    return () => {
      cancelled = true;
      summitMarkerRef.current?.remove();
      summitMarkerRef.current = null;
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      for (const m of familyMarkersRef.current) m.remove();
      familyMarkersRef.current = [];
      mapRef.current?.remove();
      mapRef.current = null;
      mapLoadedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!mapReady || !summits.length) return;
    let cancelled = false;
    const markers: maplibregl.Marker[] = [];
    void import("maplibre-gl").then((ml) => {
      const map = mapRef.current;
      if (!map || cancelled) return;
      for (const summit of summits) {
        if (summit.code === selectedVolcanoCode) continue;
        const marker = document.createElement("button");
        marker.type = "button";
        marker.className =
          "flex size-5 items-center justify-center rounded-full border-2 border-white bg-ink text-[9px] font-bold text-accent shadow-md cursor-pointer focus-visible:ring-2 focus-visible:ring-accent";
        marker.title = `G. ${summit.name} · ${summit.level_label}`;
        marker.textContent = "▲";
        marker.setAttribute("aria-label", `Lihat informasi G. ${summit.name}`);
        marker.addEventListener("click", (event) => {
          event.stopPropagation();
          catalogViewRef.current = true;
          initialCatalogFitRef.current = true;
          onSelectSummitRef.current?.(summit.code, summit.name);
          map.easeTo({
            center: [summit.lng, summit.lat],
            zoom: Math.max(map.getZoom(), 9),
            padding: { top: 0, bottom: 0, left: 0, right: 0 },
            duration: 350,
          });
        });
        markers.push(
          new ml.Marker({ element: marker, anchor: "center" })
            .setLngLat([summit.lng, summit.lat])
            .addTo(map),
        );
      }
    });
    return () => {
      cancelled = true;
      for (const marker of markers) marker.remove();
    };
  }, [mapReady, summits, selectedVolcanoCode]);

  const fitSummitCatalog = useCallback(
    (
      map: maplibregl.Map,
      bounds: maplibregl.LngLatBounds,
      duration: number,
    ) => {
      for (const summit of summits) bounds.extend([summit.lng, summit.lat]);
      const bottom = fullScreen
        ? Math.min(0.45, bottomOffsetPct / 100) *
          map.getContainer().clientHeight
        : 56;
      map.fitBounds(bounds, {
        padding: { top: 85, bottom, left: 24, right: 24 },
        maxZoom: 10,
        duration,
      });
    },
    [summits, fullScreen, bottomOffsetPct],
  );

  useEffect(() => {
    if (!mapReady || !summits.length || initialCatalogFitRef.current) return;
    let cancelled = false;
    void import("maplibre-gl").then(({ LngLatBounds }) => {
      const map = mapRef.current;
      if (cancelled || !map) return;
      const fit = () => {
        if (
          cancelled ||
          !catalogViewRef.current ||
          initialCatalogFitRef.current
        )
          return;
        initialCatalogFitRef.current = true;
        fitSummitCatalog(map, new LngLatBounds(), 0);
      };
      if (mapLoadedRef.current) fit();
      else map.once("load", fit);
    });
    return () => {
      cancelled = true;
    };
  }, [mapReady, summits.length, fitSummitCatalog]);

  // Sinkronkan poligon zona, marker puncak, & titik GPS pengguna
  useEffect(() => {
    let cancelled = false;

    async function syncOverlays() {
      const ml = await import("maplibre-gl");
      const map = mapRef.current;
      if (cancelled || !map) return;

      const apply = () => {
        if (cancelled || !mapRef.current) return;

        // 1. Update poligon radius utama & sektor bahaya
        const primarySource = map.getSource("primary-radius") as
          | maplibregl.GeoJSONSource
          | undefined;
        const sectorSource = map.getSource("sector-zones") as
          | maplibregl.GeoJSONSource
          | undefined;

        if (primarySource && sectorSource) {
          primarySource.setData(
            buildPrimaryRadiusGeoJson(
              volcano?.lng ?? 0,
              volcano?.lat ?? 0,
              volcano?.primary_radius_km ?? null,
            ) as unknown as Parameters<maplibregl.GeoJSONSource["setData"]>[0],
          );
          sectorSource.setData(
            buildSectorZonesGeoJson(
              volcano?.lng ?? 0,
              volcano?.lat ?? 0,
              volcano?.zones ?? [],
            ) as unknown as Parameters<maplibregl.GeoJSONSource["setData"]>[0],
          );
        }

        // 2. Marker puncak gunung
        summitMarkerRef.current?.remove();
        summitMarkerRef.current = null;
        if (volcano) {
          summitMarkerRef.current = new ml.Marker({
            element: createSummitMarkerElement(
              volcano.name,
              volcano.status_label,
              () => onSelectSummitRef.current?.(volcano.code, volcano.name),
            ),
            anchor: "bottom",
          })
            .setLngLat([volcano.lng, volcano.lat])
            .addTo(map);
        }

        // 3. Marker titik GPS pengguna
        userMarkerRef.current?.remove();
        userMarkerRef.current = null;
        if (userCoords) {
          userMarkerRef.current = new ml.Marker({
            element: createUserMarkerElement(),
            anchor: "center",
          })
            .setLngLat([userCoords.lng, userCoords.lat])
            .addTo(map);
        }

        // 3b. Marker anggota keluarga (selain perangkat sendiri)
        for (const m of familyMarkersRef.current) m.remove();
        familyMarkersRef.current = [];
        const locatedFamily = familyMembers.filter(
          (m) =>
            !m.is_me &&
            m.location &&
            m.location.lat !== null &&
            m.location.lng !== null,
        );
        for (const member of locatedFamily) {
          const marker = new ml.Marker({
            element: createFamilyMemberMarkerElement(member),
            anchor: "bottom",
          })
            .setLngLat([member.location!.lng!, member.location!.lat!])
            .addTo(map);
          familyMarkersRef.current.push(marker);
        }

        if (catalogViewRef.current) return;

        // 4. Sesuaikan viewport agar mencakup puncak, pengguna, & anggota keluarga
        const points: Array<[number, number]> = [];
        if (volcano) points.push([volcano.lng, volcano.lat]);
        if (userCoords) points.push([userCoords.lng, userCoords.lat]);
        for (const member of locatedFamily) {
          points.push([member.location!.lng!, member.location!.lat!]);
        }

        const lineSource = map.getSource("user-to-volcano-line") as
          | maplibregl.GeoJSONSource
          | undefined;
        if (lineSource) {
          lineSource.setData(
            userCoords && volcano
              ? {
                  type: "FeatureCollection",
                  features: [
                    {
                      type: "Feature",
                      properties: {},
                      geometry: {
                        type: "LineString",
                        coordinates: [
                          [userCoords.lng, userCoords.lat],
                          [volcano.lng, volcano.lat],
                        ],
                      },
                    },
                  ],
                }
              : { type: "FeatureCollection", features: [] },
          );
        }

        if (userCoords) {
          const isDesktop = map.getContainer().clientWidth >= 768;
          map.flyTo({
            center: [userCoords.lng, userCoords.lat],
            zoom: volcano ? 11 : 12,
            padding: isDesktop
              ? { top: 80, bottom: 80, left: 420, right: 40 }
              : { top: 88, bottom: 72, left: 24, right: 24 },
            duration: 450,
          });
        } else if (volcano) {
          map.flyTo({
            center: [volcano.lng, volcano.lat],
            zoom: 11,
            duration: 400,
          });
        }
      };

      if (mapLoadedRef.current) {
        apply();
      } else {
        map.once("load", apply);
      }
    }

    if (mapReady) void syncOverlays();
    return () => {
      cancelled = true;
    };
  }, [mapReady, volcano, userCoords, familyMembers]);

  const vulnOption = getVulnerabilityOption(vulnerability);
  const hasGps = Boolean(userCoords || locationUpdatedAt);
  const gpsAgeText = formatGpsAgeId(locationUpdatedAt, gpsAgeTick);

  return (
    <div
      data-slot="citizen-my-risk-map"
      className={
        fullScreen
          ? "fixed inset-0 z-10 h-dvh w-full overflow-hidden bg-[#E8ECF4]"
          : "relative h-[380px] w-full overflow-hidden rounded-[24px] border border-border bg-[#E8ECF4] shadow-sm sm:h-[440px]"
      }
    >
      {/* Kanvas MapLibre GL */}
      {!mapError ? (
        <div
          ref={containerRef}
          onClick={onMapTap}
          aria-label="Peta Risiko Saya berbasis OpenStreetMap"
          className="h-full w-full"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-6 text-center text-sm text-muted-foreground">
          <MapPin className="size-6 text-primary" aria-hidden="true" />
          <p className="font-bold text-foreground">
            Peta interaktif tidak dapat dimuat di perangkat ini
          </p>
          <p className="text-xs">
            Ringkasan jarak faktual &amp; status gunung tetap tersedia pada
            kartu di bawah.
          </p>
        </div>
      )}

      {/* Floating Top Bar: Brand VULKAS (tengah di mobile, kiri di desktop) + Kategori & GPS + User */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {/* Brand VULKAS: tengah atas di mobile (Vulkas-Teks.png), kiri di desktop (Vulkas-logo.png), tanpa bg */}
          <span className="pointer-events-none absolute left-1/2 inline-flex h-10 -translate-x-1/2 select-none items-center justify-center md:static md:translate-x-0 md:px-1">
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
            onClick={onOpenProfile}
            aria-label={`Pengaturan profil (${vulnOption.label})`}
            title={`Kategori: ${vulnOption.label}`}
            className="pointer-events-auto inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border/80 bg-card/95 text-foreground shadow-[0_8px_24px_rgba(15,11,44,0.12)] transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Settings className="size-5" aria-hidden="true" />
          </button>
        </div>

        <a
          href="/operator"
          aria-label="Buka Dashboard Operator Pusdalops"
          title="Dashboard Operator Pusdalops"
          className="pointer-events-auto inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-border/80 bg-card/95 text-foreground shadow-floating transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <User className="size-5" aria-hidden="true" />
        </a>
      </div>

      {/* Kontrol GPS + Legenda ringkas + Atribusi OpenStreetMap */}
      <div
        style={
          fullScreen
            ? ({
                "--risk-legend-bottom": `calc(${bottomOffsetPct}dvh + 10px)`,
              } as CSSProperties)
            : undefined
        }
        className={
          fullScreen
            ? `pointer-events-none absolute inset-x-3 bottom-[var(--risk-legend-bottom)] z-15 flex items-end justify-between gap-2 md:bottom-24 md:left-[424px] md:right-4 md:flex-col md:items-end${
                disableBottomTransition
                  ? ""
                  : " transition-[bottom,opacity] duration-200 ease-out"
              }${
                bottomOffsetPct >= 72
                  ? " opacity-0 md:opacity-100"
                  : " opacity-100"
              }`
            : "pointer-events-none absolute inset-x-3 bottom-2 z-10 flex items-end justify-between gap-2 md:flex-col md:items-end"
        }
      >
        {/* Legenda ringkas + Atribusi wajib OpenStreetMap (kiri di mobile sejajar tombol GPS; bawah di desktop) */}
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 md:order-2 md:flex-col-reverse md:items-end md:gap-2">
          <div className="flex flex-wrap items-center gap-2 rounded-full bg-card/92 px-2.5 py-1 text-[10px] font-semibold text-foreground shadow-sm">
            <span className="inline-flex items-center gap-1">
              <span
                className="size-2 rounded-full bg-[#F65A4B]"
                aria-hidden="true"
              />
              Radius larangan
            </span>
            <span className="inline-flex items-center gap-1">
              <span
                className="size-2 rounded-full bg-[#F2994A]"
                aria-hidden="true"
              />
              Sektor bahaya
            </span>
            {summits.length > 0 && (
              <span className="inline-flex items-center gap-1">
                <span
                  className="inline-flex size-3.5 items-center justify-center rounded-full border border-white bg-ink text-[8px] leading-none text-accent"
                  aria-hidden="true"
                >
                  ▲
                </span>
                Puncak gunung
              </span>
            )}
          </div>

          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noreferrer"
            className={`rounded-full bg-card/92 px-2.5 py-1 text-[10px] font-semibold text-muted-foreground no-underline shadow-sm hover:text-foreground ${
              fullScreen && bottomOffsetPct >= 72
                ? "pointer-events-none md:pointer-events-auto"
                : "pointer-events-auto"
            }`}
          >
            © OpenStreetMap
            <span className="hidden sm:inline"> contributors</span>
          </a>
        </div>

        {/* Tombol GPS tunggal pintar (kanan bawah): dicoret + kuning saat mati, putih + biru saat aktif */}
        <div className="flex shrink-0 items-center gap-2 md:order-1">
          <button
            type="button"
            onClick={() => {
              catalogViewRef.current = false;
              onRefreshGps();
            }}
            disabled={refreshingGps}
            aria-label={
              hasGps
                ? `Kembali ke gunung terdekat · GPS Aktif (${gpsAgeText})`
                : "GPS belum aktif — ketuk untuk menyalakan lokasi"
            }
            title={
              hasGps
                ? `GPS Aktif • ${gpsAgeText} (klik untuk segarkan)`
                : "GPS belum aktif (klik untuk menyalakan)"
            }
            className={`inline-flex size-10 cursor-pointer items-center justify-center rounded-full border border-accent bg-accent text-accent-foreground shadow-md transition-all hover:brightness-95 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 md:size-11 ${
              fullScreen && bottomOffsetPct >= 72
                ? "pointer-events-none md:pointer-events-auto"
                : "pointer-events-auto"
            }`}
          >
            {refreshingGps ? (
              <Loader2 className="size-5 animate-spin" aria-hidden="true" />
            ) : hasGps ? (
              <LocateFixed className="size-5" aria-hidden="true" />
            ) : (
              <MapPinOff className="size-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
