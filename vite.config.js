import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  server: { port: 3000, open: true, host: true, allowedHosts: ["localhost", "euler.local"] },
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
