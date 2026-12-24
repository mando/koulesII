import { defineConfig } from "vite";

// The high scores and online rooms, from `npm run scores`.
const proxy = { "/api": "http://127.0.0.1:8787" };

export default defineConfig({
  base: "./",
  server: { port: 3000, open: true, host: true, allowedHosts: ["localhost", "euler.local"], proxy },
  preview: { proxy },
  build: {
    target: "es2022",
    outDir: "dist",
    assetsDir: "assets",
    sourcemap: true,
    rollupOptions: { input: { main: "index.html", test: "test.html", sounds: "sounds.html" } },
  },
  optimizeDeps: { include: ["three"] },
  resolve: { alias: { "@": "/src" } },
});
