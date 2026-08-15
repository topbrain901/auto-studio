import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const workspaceRoot = path.resolve(currentDir, "..");

export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, workspaceRoot, "");
  if (mode === "production") {
    const rawApiUrl = environment.VITE_API_URL?.trim();
    if (!rawApiUrl) {
      throw new Error("VITE_API_URL is required for production frontend builds.");
    }

    let apiUrl: URL;
    try {
      apiUrl = new URL(rawApiUrl);
    } catch {
      throw new Error("VITE_API_URL must be a valid absolute URL.");
    }

    const hostname = apiUrl.hostname.toLowerCase();
    const isPrivateHost =
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "0.0.0.0" ||
      hostname === "::1" ||
      /^10\./.test(hostname) ||
      /^192\.168\./.test(hostname) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(hostname);
    if (apiUrl.protocol !== "https:" || isPrivateHost) {
      throw new Error("Production VITE_API_URL must use HTTPS and a public hostname.");
    }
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
