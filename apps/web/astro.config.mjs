import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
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
  integrations: [react()],
  server: {
    host: true,
    port: 4321,
  },
  vite: {
    plugins: [tailwindcss(), rewriteJoinInvitePlugin()],
    // Siapkan modul peta sebelum portal memuatnya lewat dynamic import.
    optimizeDeps: { include: ["maplibre-gl"] },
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
      allowedHosts: [".trycloudflare.com"],
      proxy: {
        "/api": {
          target: apiProxyTarget,
          changeOrigin: true,
        },
      },
    },
  },
});
