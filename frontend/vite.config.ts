import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const workspaceRoot = path.resolve(currentDir, "..");

export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, workspaceRoot, "");
  if (mode === "production" && !environment.VITE_API_URL) {
    throw new Error("VITE_API_URL is required for production frontend builds.");
  }

  return {
    plugins: [react()],
    envDir: workspaceRoot,
    build: {
      outDir: "dist",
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
  };
});
