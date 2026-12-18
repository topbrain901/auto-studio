import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { API_URL } from "@/lib/api";
import "@fontsource/jersey-10/latin-400.css";
import "@fontsource-variable/space-grotesk";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./styles.css";
import "./moon.css";

const DashboardClient = lazy(() =>
  import("@/components/DashboardClient").then(({ DashboardClient }) => ({ default: DashboardClient })),
);
const HomePage = lazy(() =>
  import("@/pages/HomePage").then(({ HomePage }) => ({ default: HomePage })),
);
const LoginPage = lazy(() =>
  import("@/pages/LoginPage").then(({ LoginPage }) => ({ default: LoginPage })),
);
const RegisterPage = lazy(() =>
  import("@/pages/RegisterPage").then(({ RegisterPage }) => ({ default: RegisterPage })),
);
const AdminPage = lazy(() =>
  import("@/pages/AdminPage").then(({ AdminPage }) => ({ default: AdminPage })),
);

const KEEP_ALIVE_INTERVAL_MS = 5 * 60 * 1000;

function pingBackend() {
  void fetch(`${API_URL}/health`, {
    cache: "no-store",
    credentials: "omit",
  }).catch(() => undefined);
}

pingBackend();
const keepAliveInterval = window.setInterval(pingBackend, KEEP_ALIVE_INTERVAL_MS);

if (import.meta.hot) {
  import.meta.hot.dispose(() => window.clearInterval(keepAliveInterval));
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <Suspense fallback={<main className="main"><p className="muted">Loading Paul…</p></main>}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/dashboard/*" element={<DashboardClient />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  </React.StrictMode>,
);
