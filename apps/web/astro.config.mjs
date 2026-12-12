import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import AstroPWA from "@vite-pwa/astro";
import { defineConfig } from "astro/config";

const apiProxyTarget = process.env.API_PROXY_TARGET ?? "http://api:3000";

function rewriteJoinInvitePlugin() {
  return {
    name: "vulkas-rewrite-join-invite",
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url && /^\/j\/[^/?#]+/.test(req.url)) {
          const queryIndex = req.url.indexOf("?");
          const query = queryIndex >= 0 ? req.url.slice(queryIndex) : "";
          req.url = `/join${query}`;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  output: "static",
  integrations: [
    react(),
    AstroPWA({
      registerType: "autoUpdate",
      manifest: {
        name: "VULKAS — Tanggap Darurat Gunung Api",
        short_name: "VULKAS",
        description:
          "Ekosistem Tanggap Darurat & Visualisasi Topografi 3D Gunung Api Indonesia berbasis MAGMA Indonesia, PVMBG.",
        theme_color: "#0f0b2c",
        background_color: "#0f0b2c",
        display: "standalone",
        start_url: "/",
        lang: "id",
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,mjs,woff2}"],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: null,
        runtimeCaching: [
          {
            urlPattern: /\/api\/volcano3d\/dem\/.*/,
            handler: "CacheFirst",
            options: {
              cacheName: "vulkas-dem-tiles",
              expiration: {
                maxEntries: 1500,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern:
              /^https:\/\/(tile\.openstreetmap\.org|[abc]\.tile\.opentopomap\.org|tiles\.maps\.eox\.at|server\.arcgisonline\.com)\/.*/,
            handler: "CacheFirst",
            options: {
              cacheName: "vulkas-basemap-tiles",
              expiration: {
                maxEntries: 1500,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  server: {
    host: true,
    port: 4321,
  },
  vite: {
    plugins: [tailwindcss(), rewriteJoinInvitePlugin()],
    ssr: {
      // Mencegah Vite 6 SSR module-runner di Bun meng-inline file CJS React runtime
      external: [
        "react",
        "react-dom",
        "react-dom/server",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
      ],
    },
    server: {
      proxy: {
        "/api": {
          target: apiProxyTarget,
          changeOrigin: true,
        },
      },
    },
  },
});
