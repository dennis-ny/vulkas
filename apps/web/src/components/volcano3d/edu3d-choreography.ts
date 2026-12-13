import { destination } from "@vulkas/shared";
import * as maplibregl from "maplibre-gl";
import type { Map as MapLibreMap } from "maplibre-gl";
import type {
  AshPlumeData,
  Volcano3dItem,
  Volcano3dZone,
} from "@/lib/volcano3d-api";
import type { Map3dEngine } from "./map3d-engine";

export type EduStepNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface EduStepMeta {
  step: EduStepNumber;
  durationMs: number;
  simLevel: 3 | 4;
  simLevelLabel: string;
  title: string;
  points: readonly string[];
}

export const EDU_STEPS: readonly EduStepMeta[] = [
  {
    step: 1,
    durationMs: 9500,
    simLevel: 3,
    simLevelLabel: "Studi Kasus G. Semeru · Level III (Siaga)",
    title: "1. Zona Rekomendasi G. Semeru",
    points: [
      "Lingkaran merah: radius larangan 5 km dari kawah.",
      "Sektor oranye: jalur bahaya tenggara 13 km (Besuk Kobokan).",
    ],
  },
  {
    step: 2,
    durationMs: 9500,
    simLevel: 3,
    simLevelLabel: "Studi Kasus G. Semeru · Level III (Siaga)",
    title: "2. Warga di Kaki Gunung",
    points: [
      "Jalur pendakian puncak (< 5 km) sudah ditutup.",
      "4 warga berada di desa & lembah kaki gunung (5,6–10,8 km).",
    ],
  },
  {
    step: 3,
    durationMs: 10500,
    simLevel: 3,
    simLevelLabel: "Studi Kasus G. Semeru · Level III (Siaga)",
    title: "3. Posisi Faktual Warga",
    points: [
      "Pak Budi (7,8 km) & Riko (6,8 km): di dalam sektor 13 km.",
      "Siti (5,6 km): di tepi lereng · Andi (10,8 km): di luar zona.",
    ],
  },
  {
    step: 4,
    durationMs: 10000,
    simLevel: 4,
    simLevelLabel: "Skenario Latihan · Level IV (Awas)",
    title: "4. Naik ke Level IV (Awas)",
    points: [
      "Abu membumbung, radius larangan meluas jadi 6,5 km.",
      "Alarm darurat otomatis dikirim ke HP warga sekitar.",
    ],
  },
  {
    step: 5,
    durationMs: 11500,
    simLevel: 4,
    simLevelLabel: "Skenario Latihan · Level IV (Awas)",
    title: "5. Respons di Layar HP Warga",
    points: [
      "Pak Budi: Butuh Bantuan · Siti: Sedang Evakuasi · Andi: Saya Aman.",
      "Riko (6,8 km): mengabaikan alarm & tetap di lokasi.",
    ],
  },
  {
    step: 6,
    durationMs: 12000,
    simLevel: 4,
    simLevelLabel: "Skenario Latihan · Level IV (Awas)",
    title: "6. Prioritas Evakuasi Pusdalops",
    points: [
      "Laporan warga masuk real-time ke Radar Pusdalops.",
      "Tim menjemput Pak Budi (Lansia) dulu; Siti keluar ke 9,2 km.",
    ],
  },
  {
    step: 7,
    durationMs: 12500,
    simLevel: 4,
    simLevelLabel: "Skenario Latihan · Level IV (Awas)",
    title: "7. Dampak Patuh vs Mengabaikan",
    points: [
      "Pak Budi (11,4 km) & Siti (9,2 km): sudah keluar zona bahaya.",
      "Riko (6,8 km): tetap di lembah tenggara & terdampak aliran.",
    ],
  },
];

interface EduCitizenSpec {
  id: "budi" | "siti" | "riko" | "andi";
  name: string;
  role: string;
  initials: string;
  pinColor: string;
  startDistKm: number;
  startBearingDeg: number;
  evacDistKm: number;
  evacBearingDeg: number;
  step3Fact: string;
  step3Inside: boolean;
  phoneChoiceLabel: string;
  phoneChoiceTone: "danger" | "warning" | "safe" | "ignored";
  step6Tag: string;
  step7Tag: string;
  impactedAtEnd: boolean;
}

const CITIZEN_SPECS: readonly EduCitizenSpec[] = [
  {
    id: "budi",
    name: "Pak Budi",
    role: "Lansia",
    initials: "PB",
    pinColor: "#F65A4B",
    startDistKm: 7.8,
    startBearingDeg: 126,
    evacDistKm: 11.4,
    evacBearingDeg: 78,
    step3Fact: "7,8 km · Dalam sektor tenggara 13 km",
    step3Inside: true,
    phoneChoiceLabel: "Butuh Bantuan ✓",
    phoneChoiceTone: "danger",
    step6Tag: "Dijemput Tim Pusdalops →",
    step7Tag: "11,4 km · Berhasil dievakuasi keluar sektor",
    impactedAtEnd: false,
  },
  {
    id: "siti",
    name: "Siti",
    role: "Ibu Hamil",
    initials: "ST",
    pinColor: "#8B5CF6",
    startDistKm: 5.6,
    startBearingDeg: 202,
    evacDistKm: 9.2,
    evacBearingDeg: 222,
    step3Fact: "5,6 km · Tepi lereng (masuk radius Lv.IV)",
    step3Inside: true,
    phoneChoiceLabel: "Sedang Evakuasi ✓",
    phoneChoiceTone: "warning",
    step6Tag: "Bergerak menjauh ke 9,2 km →",
    step7Tag: "9,2 km · Tiba di luar radius larangan",
    impactedAtEnd: false,
  },
  {
    id: "riko",
    name: "Riko",
    role: "Umum",
    initials: "RK",
    pinColor: "#303CEC",
    startDistKm: 6.8,
    startBearingDeg: 142,
    evacDistKm: 6.8,
    evacBearingDeg: 142,
    step3Fact: "6,8 km · Lembah sektor tenggara 13 km",
    step3Inside: true,
    phoneChoiceLabel: "✕ Abaikan Alarm",
    phoneChoiceTone: "ignored",
    step6Tag: "⚠ Bertahan di lembah 6,8 km (tidak lapor)",
    step7Tag: "⚠ Terdampak aliran di sektor tenggara!",
    impactedAtEnd: true,
  },
  {
    id: "andi",
    name: "Andi",
    role: "Umum",
    initials: "AN",
    pinColor: "#3C8558",
    startDistKm: 10.8,
    startBearingDeg: 278,
    evacDistKm: 10.8,
    evacBearingDeg: 278,
    step3Fact: "10,8 km · Di luar radius & sektor",
    step3Inside: false,
    phoneChoiceLabel: "Saya Aman ✓",
    phoneChoiceTone: "safe",
    step6Tag: "10,8 km · Lapor Aman (luar radius)",
    step7Tag: "10,8 km · Di luar radius & sektor",
    impactedAtEnd: false,
  },
];

export function buildEduZones(level: 3 | 4): Volcano3dZone[] {
  const mainRadiusKm = level === 4 ? 6.5 : 5;
  return [
    {
      type: "circle",
      radius_km: mainRadiusKm,
      snippet: `Radius larangan utama ${mainRadiusKm} km dari kawah`,
    },
    {
      type: "sector",
      radius_km: 13,
      directions: ["tenggara"],
      arcs: [{ from: 112.5, to: 157.5 }],
      snippet:
        "Sektor bahaya arah tenggara sejauh 13 km (jalur aliran awan panas & lahar)",
    },
  ];
}

export function buildEduAsh(
  volcano: Volcano3dItem,
  step: EduStepNumber,
): AshPlumeData | null {
  if (step < 4) return null;
  const aboveSummitM = step === 7 ? 3200 : 2200;
  return {
    above_summit_m: aboveSummitM,
    asl_m: (volcano.elevation || 3000) + aboveSummitM,
    directions: ["tenggara"],
    bearings: step === 7 ? [130, 145] : [135],
  };
}

interface CitizenMarkerRecord {
  spec: EduCitizenSpec;
  marker: maplibregl.Marker;
  root: HTMLDivElement;
  phoneEl: HTMLDivElement;
  factEl: HTMLDivElement;
  avatarWrapEl: HTMLDivElement;
  startLngLat: [number, number];
  evacLngLat: [number, number];
  currentLngLat: [number, number];
}

export interface EduMarkersController {
  applyStep(
    step: EduStepNumber,
    engine: Map3dEngine,
    volcano: Volcano3dItem,
  ): void;
  destroy(): void;
}

function phoneToneBg(tone: EduCitizenSpec["phoneChoiceTone"]): {
  bg: string;
  fg: string;
} {
  switch (tone) {
    case "danger":
      return { bg: "#F65A4B", fg: "#FFFFFF" };
    case "warning":
      return { bg: "#FED41E", fg: "#0F0B2C" };
    case "safe":
      return { bg: "#3C8558", fg: "#FFFFFF" };
    case "ignored":
      return { bg: "#4A4668", fg: "#FED41E" };
  }
}

function buildCitizenDom(spec: EduCitizenSpec): {
  root: HTMLDivElement;
  phoneEl: HTMLDivElement;
  factEl: HTMLDivElement;
  avatarWrapEl: HTMLDivElement;
} {
  const root = document.createElement("div");
  root.style.cssText =
    "display:flex;flex-direction:column;align-items:center;pointer-events:none;user-select:none;will-change:transform;contain:layout style;";

  // 1) Virtual Smartphone Screen (Babak 5) — ringan tanpa shadow berat
  const phoneEl = document.createElement("div");
  const tone = phoneToneBg(spec.phoneChoiceTone);
  phoneEl.style.cssText = [
    "display:none",
    "margin-bottom:5px",
    "width:114px",
    "border-radius:12px",
    "border:1.5px solid #FFFFFF",
    "background:#0F0B2C",
    "padding:4px 6px 5px",
    "color:#FFFFFF",
    "font-family:'Plus Jakarta Sans',sans-serif",
    "text-align:center",
  ].join(";");

  const notch = document.createElement("div");
  notch.style.cssText =
    "width:24px;height:3px;border-radius:999px;background:rgba(255,255,255,0.35);margin:0 auto 4px;";
  phoneEl.appendChild(notch);

  const phoneHeader = document.createElement("div");
  phoneHeader.textContent = "ALARM LEVEL IV";
  phoneHeader.style.cssText =
    "font-size:8px;font-weight:800;letter-spacing:0.04em;color:#F65A4B;margin-bottom:4px;";
  phoneEl.appendChild(phoneHeader);

  const phoneBtn = document.createElement("div");
  phoneBtn.textContent = spec.phoneChoiceLabel;
  phoneBtn.style.cssText = [
    `background:${tone.bg}`,
    `color:${tone.fg}`,
    "border-radius:999px",
    "padding:3px 6px",
    "font-size:9px",
    "font-weight:800",
    "line-height:1.2",
    "white-space:nowrap",
  ].join(";");
  phoneEl.appendChild(phoneBtn);

  // 2) Factual / Status Badge above avatar (Babak 3, 4, 6, 7)
  const factEl = document.createElement("div");
  factEl.style.cssText = [
    "display:none",
    "margin-bottom:4px",
    "border-radius:999px",
    "border:1px solid rgba(15,11,44,0.25)",
    "padding:2.5px 8px",
    "font-size:10px",
    "font-weight:800",
    "line-height:1.2",
    "white-space:nowrap",
    "font-family:'Plus Jakarta Sans',sans-serif",
  ].join(";");

  // 3) Circular Avatar + Name/Role Label + Pin Pointer
  const avatarWrapEl = document.createElement("div");
  avatarWrapEl.style.cssText =
    "display:flex;flex-direction:column;align-items:center;position:relative;";

  const circle = document.createElement("div");
  circle.textContent = spec.initials;
  circle.style.cssText = [
    "width:34px",
    "height:34px",
    "border-radius:999px",
    `background:${spec.pinColor}`,
    "border:2px solid #FFFFFF",
    "color:#FFFFFF",
    "display:flex",
    "align-items:center",
    "justify-content:center",
    "font-size:11.5px",
    "font-weight:800",
    "font-family:'Plus Jakarta Sans',sans-serif",
  ].join(";");

  const pointer = document.createElement("div");
  pointer.style.cssText = [
    "width:0",
    "height:0",
    "border-left:6px solid transparent",
    "border-right:6px solid transparent",
    `border-top:7px solid ${spec.pinColor}`,
    "margin-top:-1px",
  ].join(";");

  const nameTag = document.createElement("div");
  nameTag.textContent = `${spec.name} (${spec.role})`;
  nameTag.style.cssText = [
    "margin-top:2px",
    "background:#0F0B2C",
    "color:#FFFFFF",
    "border:1px solid rgba(255,255,255,0.22)",
    "border-radius:999px",
    "padding:1.5px 7px",
    "font-size:9.5px",
    "font-weight:700",
    "white-space:nowrap",
    "font-family:'Plus Jakarta Sans',sans-serif",
  ].join(";");

  avatarWrapEl.appendChild(circle);
  avatarWrapEl.appendChild(pointer);
  avatarWrapEl.appendChild(nameTag);

  root.appendChild(phoneEl);
  root.appendChild(factEl);
  root.appendChild(avatarWrapEl);

  return { root, phoneEl, factEl, avatarWrapEl };
}

export function createEduMarkersController(
  map: MapLibreMap,
  volcano: Volcano3dItem,
): EduMarkersController {
  const crater: [number, number] = [volcano.lng, volcano.lat];
  let animFrameId: number | null = null;

  const records: CitizenMarkerRecord[] = CITIZEN_SPECS.map((spec) => {
    const startRaw = destination(
      crater,
      spec.startDistKm,
      spec.startBearingDeg,
    );
    const evacRaw = destination(
      crater,
      spec.evacDistKm,
      spec.evacBearingDeg,
    );
    const startLngLat: [number, number] = [startRaw[0], startRaw[1]];
    const evacLngLat: [number, number] = [evacRaw[0], evacRaw[1]];
    const dom = buildCitizenDom(spec);
    const marker = new maplibregl.Marker({
      element: dom.root,
      anchor: "bottom",
    }).setLngLat(startLngLat);

    return {
      spec,
      marker,
      ...dom,
      startLngLat,
      evacLngLat,
      currentLngLat: startLngLat,
    };
  });

  let attached = false;
  let lastZoneLevel: 3 | 4 | null = null;
  let lastAshStage: 0 | 1 | 2 | null = null;

  function cancelAnim() {
    if (animFrameId !== null) {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
  }

  function ensureAttached(visible: boolean) {
    if (visible && !attached) {
      for (const rec of records) {
        rec.marker.addTo(map);
      }
      attached = true;
    } else if (!visible && attached) {
      for (const rec of records) {
        rec.marker.remove();
      }
      attached = false;
    }
  }

  function setMarkersPositionImmediate(evacuated: boolean) {
    cancelAnim();
    for (const rec of records) {
      const target = evacuated ? rec.evacLngLat : rec.startLngLat;
      if (
        rec.currentLngLat[0] !== target[0] ||
        rec.currentLngLat[1] !== target[1]
      ) {
        rec.currentLngLat = target;
        rec.marker.setLngLat(target);
      }
    }
  }

  function animateEvacuation() {
    cancelAnim();
    // Hanya animasikan marker yang benar-benar berpindah (Pak Budi & Siti)
    const movingRecords = records.filter(
      (r) =>
        r.startLngLat[0] !== r.evacLngLat[0] ||
        r.startLngLat[1] !== r.evacLngLat[1],
    );
    const startTime = performance.now();
    const duration = 2000;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      for (const rec of movingRecords) {
        const from = rec.startLngLat;
        const to = rec.evacLngLat;
        const lng = from[0] + (to[0] - from[0]) * eased;
        const lat = from[1] + (to[1] - from[1]) * eased;
        rec.currentLngLat = [lng, lat];
        rec.marker.setLngLat(rec.currentLngLat);
      }
      if (t < 1) {
        animFrameId = requestAnimationFrame(tick);
      } else {
        animFrameId = null;
      }
    };

    animFrameId = requestAnimationFrame(tick);
  }

  function updateMarkerVisuals(step: EduStepNumber) {
    for (const rec of records) {
      const circleEl = rec.avatarWrapEl.firstElementChild as HTMLDivElement | null;
      rec.phoneEl.style.display = step === 5 ? "block" : "none";

      if (step <= 2 || step === 5) {
        rec.factEl.style.display = "none";
      } else if (step === 3) {
        rec.factEl.style.display = "block";
        rec.factEl.textContent = rec.spec.step3Fact;
        rec.factEl.style.background = rec.spec.step3Inside
          ? "#F2994A"
          : "#3C8558";
        rec.factEl.style.color = rec.spec.step3Inside ? "#0F0B2C" : "#FFFFFF";
      } else if (step === 4) {
        rec.factEl.style.display = "block";
        rec.factEl.textContent = "🔔 Sinyal Darurat Masuk!";
        rec.factEl.style.background = "#F65A4B";
        rec.factEl.style.color = "#FFFFFF";
      } else if (step === 6) {
        rec.factEl.style.display = "block";
        rec.factEl.textContent = rec.spec.step6Tag;
        rec.factEl.style.background = rec.spec.impactedAtEnd
          ? "#F2994A"
          : "#303CEC";
        rec.factEl.style.color = rec.spec.impactedAtEnd
          ? "#0F0B2C"
          : "#FFFFFF";
      } else if (step === 7) {
        rec.factEl.style.display = "block";
        rec.factEl.textContent = rec.spec.step7Tag;
        rec.factEl.style.background = rec.spec.impactedAtEnd
          ? "#F65A4B"
          : "#3C8558";
        rec.factEl.style.color = "#FFFFFF";
      }

      if (circleEl) {
        if (step === 7 && rec.spec.impactedAtEnd) {
          circleEl.style.background = "#F65A4B";
          circleEl.style.outline = "6px solid rgba(246,90,75,0.45)";
          circleEl.style.transform = "scale(1.12)";
        } else {
          circleEl.style.background = rec.spec.pinColor;
          circleEl.style.outline = "none";
          circleEl.style.transform = "scale(1)";
        }
      }
    }
  }

  function moveCameraForStep(step: EduStepNumber) {
    // Fokus ke kaki gunung & lembah tenggara (5,6–11 km) agar permukiman, sektor 13 km, & kawah terlihat proporsional
    const seRaw = destination(crater, step === 7 ? 4.8 : 3.4, 138);
    const seFocus: [number, number] = [seRaw[0], seRaw[1]];
    const cameraByStep: Record<
      EduStepNumber,
      { center: [number, number]; zoom: number; pitch: number; bearing: number }
    > = {
      1: { center: seFocus, zoom: 10.65, pitch: 54, bearing: -24 },
      2: { center: seFocus, zoom: 10.75, pitch: 50, bearing: -14 },
      3: { center: seFocus, zoom: 10.65, pitch: 48, bearing: -8 },
      4: { center: seFocus, zoom: 10.6, pitch: 56, bearing: -28 },
      5: { center: seFocus, zoom: 10.8, pitch: 46, bearing: -16 },
      6: { center: seFocus, zoom: 10.55, pitch: 50, bearing: -10 },
      7: { center: seFocus, zoom: 11.0, pitch: 56, bearing: -24 },
    };

    const target = cameraByStep[step];
    map.easeTo({
      ...target,
      duration: 750,
    });
  }

  return {
    applyStep(step, engine, activeVolcano) {
      const level: 3 | 4 = step >= 4 ? 4 : 3;
      const ashStage: 0 | 1 | 2 = step < 4 ? 0 : step === 7 ? 2 : 1;

      engine.stopSpin();
      // Hindari regenerasi geometri poligon 3D & 2.184 partikel abu jika tidak berubah antar babak!
      if (lastZoneLevel !== level) {
        lastZoneLevel = level;
        engine.setZones(buildEduZones(level));
      }
      if (lastAshStage !== ashStage) {
        lastAshStage = ashStage;
        engine.setAsh(buildEduAsh(activeVolcano, step));
      }

      if (step === 1) {
        ensureAttached(false);
        setMarkersPositionImmediate(false);
      } else {
        ensureAttached(true);
        if (step <= 5) {
          setMarkersPositionImmediate(false);
        } else if (step === 6) {
          setMarkersPositionImmediate(false);
          animateEvacuation();
        } else if (step === 7) {
          setMarkersPositionImmediate(true);
        }
        updateMarkerVisuals(step);
      }

      moveCameraForStep(step);
    },

    destroy() {
      cancelAnim();
      ensureAttached(false);
    },
  };
}
