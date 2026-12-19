import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { API_URL } from "@/lib/api";
import { ThemeProvider } from "@/theme/theme";
import { Spinner } from "@/ui/common";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/controls.css";
import "./styles/shell.css";
import "./styles/views.css";
import "./styles/calendar.css";
import "./styles/public.css";

const Workspace = lazy(() => import("@/app/WorkspaceApp").then((module) => ({ default: module.Workspace })));
const LandingPage = lazy(() => import("@/pages/LandingPage").then((module) => ({ default: module.LandingPage })));
const LoginPage = lazy(() => import("@/pages/LoginPage").then((module) => ({ default: module.LoginPage })));
const RegisterPage = lazy(() => import("@/pages/RegisterPage").then((module) => ({ default: module.RegisterPage })));
const AdminPage = lazy(() => import("@/features/admin/AdminPage").then((module) => ({ default: module.AdminPage })));

const KEEP_ALIVE_INTERVAL_MS = 5 * 60 * 1000;

function pingBackend() {
  void fetch(`${API_URL}/health`, { cache: "no-store", credentials: "omit" }).catch(() => undefined);
}

pingBackend();
const keepAliveInterval = window.setInterval(pingBackend, KEEP_ALIVE_INTERVAL_MS);

if (import.meta.hot) {
  import.meta.hot.dispose(() => window.clearInterval(keepAliveInterval));
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ThemeProvider>
      <BrowserRouter>
        <Suspense fallback={<div className="boot-screen"><Spinner size="large" /></div>}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/dashboard/*" element={<Workspace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ThemeProvider>
  </React.StrictMode>,
);
