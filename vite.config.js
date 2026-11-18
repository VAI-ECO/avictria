import { defineConfig } from "vite";
export default defineConfig({
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": "http://127.0.0.1:4173",
      "/sitemap.xml": "http://127.0.0.1:4173",
      "/robots.txt": "http://127.0.0.1:4173",
    },
  },
  esbuild: { jsx: "automatic" },
  build: { outDir: "dist", target: "es2022" },
});
