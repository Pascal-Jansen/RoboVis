import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  // Relative asset paths, so a build runs at any URL, for example on GitHub Pages.
  base: "./",
  plugins: [react()],
  resolve: { alias: { "@": resolve(import.meta.dirname, "src") } },
  server: { port: 5173 },
  build: { chunkSizeWarningLimit: 1600 },
});
