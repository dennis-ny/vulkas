import { useEffect, useRef, useState } from "react";
import type * as ML from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { haversineKm } from "@vulkas/shared";
import { LocateFixed, Maximize2 } from "lucide-react";
import { Button } from "@/components/ui";
import { createOsmStyle } from "@/lib/osm-style";
import { buildPrimaryRadiusGeoJson } from "@/lib/radar-map-geo";
import { formatDateTimeWibId, taskLabels } from "@/lib/operator-pic";
import type { Task } from "./AgencyDashboard";

export type Position = { lat: number; lng: number };
export type TaskPoint = Position & {
  volcanic: boolean;
  from_catalog: boolean;
  radius_km: number | null;
};
export function distanceText(user: Position, point: Position) {
  const km = haversineKm([user.lng, user.lat], [point.lng, point.lat]);
  return (
    km.toLocaleString("id-ID", { maximumFractionDigits: 2 }) + " km garis lurus"
  );
}
const colors: Record<string, string> = {
  Kritis: "var(--destructive)",
  Tinggi: "var(--alert)",
  Sedang: "var(--warning)",
  Rendah: "var(--safe)",
  Selesai: "var(--ink)",
};
const xy = (point: Position): [number, number] => [point.lng, point.lat];
type Located = Task & { point: TaskPoint };
type Engine = { map: ML.Map; ml: typeof import("maplibre-gl") };
export function AgencyTaskMap({
  tasks,
  selected,
  onSelect,
  onDetail,
  user,
  onUser,
  focusVersion,
}: {
  focusVersion: number;
  tasks: Task[];
  selected: string | null;
  onSelect: (id: string) => void;
  onDetail: (id: string) => void;
  user: Position | null;
  onUser: (point: Position | null) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [problem, setProblem] = useState("");
  const [gps, setGps] = useState("");
  const [locating, setLocating] = useState(false);
  const [showAll, setShowAll] = useState(0);
  const focusGps = useRef(false);
  const points = tasks.filter((t): t is Located => !!t.point);
  const chosen = points.find((t) => t.id === selected);
  const key = JSON.stringify(
    points.map((t) => [t.id, t.point, t.status, t.priority, t.title]),
  );
  const alive = useRef(false);
  useEffect(() => {
    let disposed = false;
    alive.current = true;
    let map: ML.Map | undefined;
    let observer: ResizeObserver | undefined;
    import("maplibre-gl")
      .then((ml) => {
        if (disposed || !host.current) return;
        ml.setWorkerUrl(workerUrl);
        const instance = new ml.Map({
          container: host.current,
          style: createOsmStyle(),
          center: [118, -2],
          zoom: 3,
          attributionControl: false,
        });
        map = instance;
        instance.addControl(new ml.AttributionControl({ compact: true }));
        instance.addControl(
          new ml.NavigationControl({ showCompass: false }),
          "top-right",
        );
        instance.on("error", () =>
          setProblem("Sebagian peta tidak termuat. Periksa koneksi internet."),
        );
        instance.on("style.load", () => {
          instance.addSource("agency-radius", {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          });
          instance.addLayer({
            id: "radius-area",
            type: "fill",
            source: "agency-radius",
            paint: { "fill-color": "#F65A4B", "fill-opacity": 0.13 },
          });
          instance.addLayer({
            id: "radius-edge",
            type: "line",
            source: "agency-radius",
            paint: {
              "line-color": "#F65A4B",
              "line-width": 2,
              "line-dasharray": [3, 2],
            },
          });
          setEngine({ map: instance, ml });
        });
        observer = new ResizeObserver(() => instance.resize());
        observer.observe(host.current);
      })
      .catch(() => {
        if (!disposed)
          setProblem(
            "Peta tidak tersedia. Gunakan daftar tugas untuk melihat lokasi.",
          );
      });
    return () => {
      alive.current = false;
      disposed = true;
      observer?.disconnect();
      map?.remove();
    };
  }, []);
  useEffect(() => {
    if (!engine) return;
    const { map, ml } = engine;
    const markers: ML.Marker[] = [];
    const groups = new Map<string, Located[]>();
    for (const t of points) {
      const coord = xy(t.point).join(",");
      const group = groups.get(coord) ?? [];
      group.push(t);
      groups.set(coord, group);
    }
    for (const group of groups.values()) {
      const index = group.findIndex((t) => t.id === selected);
      const t = group[Math.max(0, index)]!;
      const button = document.createElement("button");
      const priority = t.status === "completed" ? "Selesai" : t.priority;
      button.type = "button";
      button.className =
        "grid size-9 place-items-center rounded-full border-[3px] border-white text-sm font-extrabold shadow-md";
      button.style.background = colors[priority] ?? "#0F0B2C";
      button.style.color =
        priority === "Tinggi" || priority === "Sedang" ? "#0F0B2C" : "white";
      button.style.outline = index >= 0 ? "3px solid #0F0B2C" : "";
      button.style.zIndex = index >= 0 ? "3" : "1";
      button.textContent =
        group.length > 1 ? String(group.length) : String(tasks.indexOf(t) + 1);
      button.title =
        group.length > 1
          ? group.length + " tugas di lokasi ini · klik untuk berganti"
          : t.title + " · " + priority;
      button.setAttribute("aria-label", button.title);
      button.onclick = (e) => {
        e.stopPropagation();
        onSelect(group[(index + 1) % group.length]!.id);
      };
      markers.push(
        new ml.Marker({ element: button }).setLngLat(xy(t.point)).addTo(map),
      );
    }
    if (user) {
      const el = document.createElement("div");
      el.className =
        "size-5 rounded-full border-[3px] border-white bg-primary ring-4 ring-primary/25";
      el.title = "Lokasi saya";
      el.style.zIndex = "4";
      markers.push(
        new ml.Marker({ element: el }).setLngLat(xy(user)).addTo(map),
      );
    }
    const source = map.getSource("agency-radius") as ML.GeoJSONSource;
    const point = chosen?.point;
    const radius = buildPrimaryRadiusGeoJson(
      point?.lng ?? 0,
      point?.lat ?? 0,
      point?.radius_km ?? null,
    );
    source.setData(
      radius as unknown as Parameters<ML.GeoJSONSource["setData"]>[0],
    );
    return () => markers.forEach((m) => m.remove());
  }, [engine, key, user, selected, onSelect]);
  useEffect(() => {
    if (!engine) return;
    const { map, ml } = engine;
    const point = chosen?.point;
    const targets: Position[] = point ? [point] : points.map((t) => t.point);
    if (user && (!point || focusGps.current)) targets.push(user);
    focusGps.current = false;
    if (!targets.length) return;
    const bounds = new ml.LngLatBounds();
    for (const p of targets) bounds.extend(xy(p));
    if (point?.radius_km) {
      const area = buildPrimaryRadiusGeoJson(
        point.lng,
        point.lat,
        point.radius_km,
      );
      for (const [lng, lat] of area.features[0]?.geometry.coordinates[0] ?? [])
        bounds.extend([lng, lat]);
    }
    map.fitBounds(bounds, { padding: 50, maxZoom: 12, duration: 400 });
  }, [engine, key, selected, user, showAll, focusVersion]);
  function locate() {
    if (!navigator.geolocation) {
      setGps("GPS tidak didukung browser ini.");
      return;
    }
    setLocating(true);
    setGps("");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!alive.current) return;
        setLocating(false);
        focusGps.current = true;
        onUser({ lat: coords.latitude, lng: coords.longitude });
        setGps("Akurasi GPS ±" + Math.round(coords.accuracy) + " m");
      },
      (err) => {
        if (!alive.current) return;
        setLocating(false);
        setGps(
          err.code === 1
            ? "Izin lokasi ditolak. Izinkan lokasi di pengaturan browser."
            : "Lokasi belum diperoleh. Coba lagi.",
        );
      },
      { timeout: 12000, enableHighAccuracy: true, maximumAge: 30000 },
    );
  }
  return (
    <section
      aria-label="Peta penugasan"
      className="overflow-hidden rounded-[24px] border border-border bg-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <h2 className="font-extrabold">
          Peta tugas{" "}
          <span className="text-xs text-muted-foreground">
            {points.length}/{tasks.length} lokasi
          </span>
        </h2>
        <div className="flex gap-1">
          <Button
            variant="secondary"
            size="sm"
            disabled={locating}
            onClick={locate}
          >
            <LocateFixed />
            {locating ? "Mencari…" : "Lokasi saya"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Tampilkan semua lokasi"
            onClick={() => {
              onSelect("");
              setShowAll((x) => x + 1);
            }}
          >
            <Maximize2 />
          </Button>
        </div>
      </div>
      <div className="relative">
        <div
          ref={host}
          className="h-[47dvh] min-h-64 bg-muted lg:h-[clamp(280px,calc(100dvh-445px),640px)]"
        />
        {!points.length && (
          <p className="pointer-events-none absolute left-3 top-3 rounded-full bg-card px-3 py-2 text-xs">
            Tidak ada koordinat pada filter ini.
          </p>
        )}
      </div>
      <div className="space-y-2 p-4 text-xs text-muted-foreground">
        <div className="flex flex-wrap gap-x-3 gap-y-1 font-semibold">
          {Object.entries(colors).map(([label, color]) => (
            <span key={label} className="inline-flex items-center gap-1">
              <span
                className="size-2.5 rounded-full"
                style={{ backgroundColor: color }}
              />
              {label}
            </span>
          ))}
        </div>
        {problem && <p role="status">{problem}</p>}
        {gps && <p role="status">{gps}</p>}
        {user && (
          <button
            className="font-bold text-primary"
            onClick={() => {
              onUser(null);
              setGps("");
              focusGps.current = false;
            }}
          >
            Hapus lokasi saya
          </button>
        )}
        {chosen ? (
          <div className="space-y-1 border-t pt-3">
            <h3 className="text-sm font-extrabold text-foreground">
              {chosen.title}
            </h3>
            <p>
              {chosen.location} · {taskLabels[chosen.status]} · Prioritas{" "}
              {chosen.priority}
            </p>
            {user && <p>{distanceText(user, chosen.point)}</p>}
            {chosen.point.radius_km && (
              <p>Radius dari teks rekomendasi · {chosen.point.radius_km} km</p>
            )}
            <button
              type="button"
              className="py-1 font-bold text-primary"
              onClick={() => onDetail(chosen.id)}
            >
              Lihat detail tugas →
            </button>
            <p className="text-muted-foreground">
              Sumber: MAGMA Indonesia, PVMBG · diperbarui{" "}
              {formatDateTimeWibId(chosen.fetched_at)}
            </p>
          </div>
        ) : (
          <p>
            Pilih titik untuk melihat tugas. Ketuk lagi untuk berganti tugas di
            lokasi yang sama.
          </p>
        )}
        <p className="text-muted-foreground">
          Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG
        </p>
      </div>
    </section>
  );
}
