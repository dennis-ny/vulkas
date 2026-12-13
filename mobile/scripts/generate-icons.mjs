#!/usr/bin/env node
/**
 * Generator ikon aplikasi & ikon notifikasi VULKAS (Android Capacitor + Web PWA & Web Push)
 * Sumber utama: apps/web/public/Vulkas-ikon.png (RGBA transparan)
 * Menggunakan ffmpeg Lanczos scaling + Node built-in zlib PNG encoder (tanpa dependensi tambahan).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..", "..");
const srcIconPath = path.join(repoRoot, "apps", "web", "public", "Vulkas-ikon.png");
const overlayResDir = path.join(repoRoot, "mobile", "android-overlay", "res");
const webIconsDir = path.join(repoRoot, "apps", "web", "public", "icons");

if (!fs.existsSync(srcIconPath)) {
  console.error(`[generate-icons] Sumber ikon tidak ditemukan: ${srcIconPath}`);
  process.exit(1);
}

// ─── Minimal Lossless RGBA PNG Encoder (zlib built-in) ──────────────────────
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", compressed),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ─── Decode & Lanczos-Resize Trimmed Logo via ffmpeg ────────────────────────
// Bbox konten Vulkas-ikon.png (1080x940) berada pada x=20..1059, y=20..919 (1040x900)
const CROP_X = 20;
const CROP_Y = 20;
const CROP_W = 1040;
const CROP_H = 900;

function sampleTrimmedLogo(targetW, targetH) {
  const raw = execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-i",
      srcIconPath,
      "-vf",
      `crop=${CROP_W}:${CROP_H}:${CROP_X}:${CROP_Y},scale=${targetW}:${targetH}:flags=lanczos`,
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgba",
      "-",
    ],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  return raw;
}

// Signed distance helper untuk anti-aliased background shape (4x4 supersampling di tepi)
function insideRoundedRect(px, py, size, radius) {
  const cx = Math.max(radius, Math.min(size - radius, px));
  const cy = Math.max(radius, Math.min(size - radius, py));
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy <= radius * radius;
}

function insideCircle(px, py, size) {
  const r = size / 2;
  const dx = px - r;
  const dy = py - r;
  return dx * dx + dy * dy <= r * r;
}

function renderIcon({
  size,
  bgShape, // "none" | "full" | "rounded" | "circle"
  bgColor = [255, 255, 255],
  logoWidthRatio,
  yOffsetRatio = 0,
  monochromeWhite = false,
}) {
  const out = Buffer.alloc(size * size * 4, 0);

  // 1. Gambar background (dengan 4x4 supersampling untuk anti-aliasing mulus)
  if (bgShape !== "none") {
    const radius = bgShape === "rounded" ? size * 0.225 : size / 2;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let cov = 1;
        if (bgShape === "rounded" || bgShape === "circle") {
          let hits = 0;
          for (let sy = 0; sy < 4; sy++) {
            for (let sx = 0; sx < 4; sx++) {
              const px = x + (sx + 0.5) / 4;
              const py = y + (sy + 0.5) / 4;
              const ok =
                bgShape === "circle"
                  ? insideCircle(px, py, size)
                  : insideRoundedRect(px, py, size, radius);
              if (ok) hits++;
            }
          }
          cov = hits / 16;
        }
        if (cov > 0) {
          const idx = (y * size + x) * 4;
          out[idx] = bgColor[0];
          out[idx + 1] = bgColor[1];
          out[idx + 2] = bgColor[2];
          out[idx + 3] = Math.round(cov * 255);
        }
      }
    }
  }

  // 2. Resample logo dengan Lanczos dan kompositkan di tengah (+ yOffsetRatio untuk keseimbangan optik bentuk V)
  const logoW = Math.max(1, Math.round(size * logoWidthRatio));
  const logoH = Math.max(1, Math.round((logoW * CROP_H) / CROP_W));
  const logoRgba = sampleTrimmedLogo(logoW, logoH);

  const offsetX = Math.round((size - logoW) / 2);
  const offsetY = Math.round((size - logoH) / 2 + size * yOffsetRatio);

  for (let ly = 0; ly < logoH; ly++) {
    const dy = offsetY + ly;
    if (dy < 0 || dy >= size) continue;
    for (let lx = 0; lx < logoW; lx++) {
      const dx = offsetX + lx;
      if (dx < 0 || dx >= size) continue;

      const sIdx = (ly * logoW + lx) * 4;
      const sA = logoRgba[sIdx + 3] / 255;
      if (sA <= 0) continue;

      const dIdx = (dy * size + dx) * 4;
      if (monochromeWhite) {
        // Ikon small notification / badge Android: murni putih (#FFFFFF) + alpha mask transparan
        out[dIdx] = 255;
        out[dIdx + 1] = 255;
        out[dIdx + 2] = 255;
        out[dIdx + 3] = logoRgba[sIdx + 3];
      } else {
        const sR = logoRgba[sIdx];
        const sG = logoRgba[sIdx + 1];
        const sB = logoRgba[sIdx + 2];

        const dA = out[dIdx + 3] / 255;
        const outA = sA + dA * (1 - sA);
        if (outA > 0) {
          out[dIdx] = Math.round((sR * sA + out[dIdx] * dA * (1 - sA)) / outA);
          out[dIdx + 1] = Math.round(
            (sG * sA + out[dIdx + 1] * dA * (1 - sA)) / outA,
          );
          out[dIdx + 2] = Math.round(
            (sB * sA + out[dIdx + 2] * dA * (1 - sA)) / outA,
          );
          out[dIdx + 3] = Math.round(outA * 255);
        }
      }
    }
  }

  return encodeRgbaPng(size, size, out);
}

function renderSplash(width, height) {
  const out = Buffer.alloc(width * height * 4, 255); // latar putih bersih (#FFFFFF)
  const minDim = Math.min(width, height);
  const logoW = Math.max(1, Math.round(minDim * 0.28));
  const logoH = Math.max(1, Math.round((logoW * CROP_H) / CROP_W));
  const logoRgba = sampleTrimmedLogo(logoW, logoH);

  const offsetX = Math.round((width - logoW) / 2);
  const offsetY = Math.round((height - logoH) / 2);

  for (let ly = 0; ly < logoH; ly++) {
    const dy = offsetY + ly;
    if (dy < 0 || dy >= height) continue;
    for (let lx = 0; lx < logoW; lx++) {
      const dx = offsetX + lx;
      if (dx < 0 || dx >= width) continue;
      const sIdx = (ly * logoW + lx) * 4;
      const sA = logoRgba[sIdx + 3] / 255;
      if (sA <= 0) continue;

      const dIdx = (dy * width + dx) * 4;
      out[dIdx] = Math.round(logoRgba[sIdx] * sA + 255 * (1 - sA));
      out[dIdx + 1] = Math.round(logoRgba[sIdx + 1] * sA + 255 * (1 - sA));
      out[dIdx + 2] = Math.round(logoRgba[sIdx + 2] * sA + 255 * (1 - sA));
      out[dIdx + 3] = 255;
    }
  }

  return encodeRgbaPng(width, height, out);
}

function writePng(targetPath, buf) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, buf);
}

// ─── 1. Android Adaptive, Legacy, Round, Notification Small Icon, & Splash ──
const ANDROID_DENSITIES = [
  { name: "mdpi", launcher: 48, fg: 108, notif: 24, splashPort: [320, 480], splashLand: [480, 320] },
  { name: "hdpi", launcher: 72, fg: 162, notif: 36, splashPort: [480, 800], splashLand: [800, 480] },
  { name: "xhdpi", launcher: 96, fg: 216, notif: 48, splashPort: [720, 1280], splashLand: [1280, 720] },
  { name: "xxhdpi", launcher: 144, fg: 324, notif: 72, splashPort: [960, 1600], splashLand: [1600, 960] },
  { name: "xxxhdpi", launcher: 192, fg: 432, notif: 96, splashPort: [1280, 1920], splashLand: [1920, 1280] },
];

for (const d of ANDROID_DENSITIES) {
  // Adaptive foreground (108dp canvas, 48% width + 2% y-offset agar 100% aman di dalam 66dp circle mask)
  writePng(
    path.join(overlayResDir, `mipmap-${d.name}`, "ic_launcher_foreground.png"),
    renderIcon({
      size: d.fg,
      bgShape: "none",
      logoWidthRatio: 0.48,
      yOffsetRatio: 0.02,
    }),
  );

  // Legacy rounded-square launcher icon
  writePng(
    path.join(overlayResDir, `mipmap-${d.name}`, "ic_launcher.png"),
    renderIcon({
      size: d.launcher,
      bgShape: "rounded",
      logoWidthRatio: 0.68,
      yOffsetRatio: 0.02,
    }),
  );

  // Legacy round launcher icon & notification largeIcon
  writePng(
    path.join(overlayResDir, `mipmap-${d.name}`, "ic_launcher_round.png"),
    renderIcon({
      size: d.launcher,
      bgShape: "circle",
      logoWidthRatio: 0.62,
      yOffsetRatio: 0.03,
    }),
  );

  // Android Status Bar & Notification Small Icon (monokrom putih + alpha transparan sesuai standar Android)
  writePng(
    path.join(overlayResDir, `drawable-${d.name}`, "ic_stat_vulkas.png"),
    renderIcon({
      size: d.notif,
      bgShape: "none",
      logoWidthRatio: 0.88,
      yOffsetRatio: 0.01,
      monochromeWhite: true,
    }),
  );

  // Splash portrait & landscape
  writePng(
    path.join(overlayResDir, `drawable-port-${d.name}`, "splash.png"),
    renderSplash(d.splashPort[0], d.splashPort[1]),
  );
  writePng(
    path.join(overlayResDir, `drawable-land-${d.name}`, "splash.png"),
    renderSplash(d.splashLand[0], d.splashLand[1]),
  );
}

// Default drawable/splash.png
writePng(
  path.join(overlayResDir, "drawable", "splash.png"),
  renderSplash(480, 480),
);

// Adaptive icon XMLs & warna aksen notifikasi
fs.mkdirSync(path.join(overlayResDir, "mipmap-anydpi-v26"), { recursive: true });
const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`;
fs.writeFileSync(
  path.join(overlayResDir, "mipmap-anydpi-v26", "ic_launcher.xml"),
  adaptiveXml,
  "utf8",
);
fs.writeFileSync(
  path.join(overlayResDir, "mipmap-anydpi-v26", "ic_launcher_round.xml"),
  adaptiveXml,
  "utf8",
);

fs.mkdirSync(path.join(overlayResDir, "values"), { recursive: true });
fs.writeFileSync(
  path.join(overlayResDir, "values", "ic_launcher_background.xml"),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#FFFFFF</color>
    <color name="vulkas_notification_accent">#E8551E</color>
</resources>
`,
  "utf8",
);

// ─── 2. Web App, PWA Manifest, Apple Touch Icon, & Web Push Badge ───────────
writePng(
  path.join(webIconsDir, "vulkas-192.png"),
  renderIcon({
    size: 192,
    bgShape: "rounded",
    logoWidthRatio: 0.70,
    yOffsetRatio: 0.02,
  }),
);

writePng(
  path.join(webIconsDir, "vulkas-512.png"),
  renderIcon({
    size: 512,
    bgShape: "rounded",
    logoWidthRatio: 0.70,
    yOffsetRatio: 0.02,
  }),
);

writePng(
  path.join(webIconsDir, "vulkas-maskable-512.png"),
  renderIcon({
    size: 512,
    bgShape: "full",
    logoWidthRatio: 0.60,
    yOffsetRatio: 0.02,
  }),
);

// Web Push Notification monochrome status-bar badge (96x96 putih transparan)
writePng(
  path.join(webIconsDir, "vulkas-badge-96.png"),
  renderIcon({
    size: 96,
    bgShape: "none",
    logoWidthRatio: 0.88,
    yOffsetRatio: 0.01,
    monochromeWhite: true,
  }),
);

console.log("[generate-icons] Seluruh ikon aplikasi & notifikasi VULKAS berhasil dibuat.");
