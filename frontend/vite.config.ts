import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const currentDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  envDir: path.resolve(currentDir, ".."),
  build: {
    outDir: path.resolve(currentDir, "../backend/public"),
    emptyOutDir: true,
  },
  optimizeDeps: {
    include: ["react", "react-dom"],
    exclude: [
      "@fullcalendar/core",
      "@fullcalendar/daygrid",
      "@fullcalendar/interaction",
      "@fullcalendar/react",
      "@fullcalendar/timegrid",
    ],
  },
  resolve: {
    alias: {
      "@": path.resolve(currentDir, "src"),
    },
  },
  server: {
    port: 3000,
    host: "0.0.0.0",
  },
  preview: {
    port: 3000,
    host: "0.0.0.0",
  },
});
