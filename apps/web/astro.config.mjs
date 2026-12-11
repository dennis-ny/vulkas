import { defineConfig } from "astro/config";

const apiProxyTarget = process.env.API_PROXY_TARGET ?? "http://api:3000";

export default defineConfig({
  output: "static",
  server: {
    host: true,
    port: 4321,
  },
  vite: {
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
