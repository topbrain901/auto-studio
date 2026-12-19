import { lazy, Suspense, useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { HistoryView } from "@/features/history/HistoryView";
import { ApplicationDetails } from "@/features/history/ApplicationDetails";
import { ApplicationFormDialog } from "@/features/history/ApplicationFormDialog";
import { HomeView } from "@/features/home/HomeView";
import { ExtensionView } from "@/features/extension/ExtensionView";
import { SettingsView } from "@/features/settings/SettingsView";
import { EventDialog } from "@/features/calendar/EventDialog";
import { companyOf, titleOf } from "@/lib/format";
import { Logo, MessageBar, Spinner } from "@/ui/common";
import { ConfirmDialog } from "@/ui/Dialog";
import { Icon } from "@/ui/Icon";
import { AppShell } from "./AppShell";
import { ProfileSelector } from "./ProfileSelector";
import { useWorkspace, WorkspaceProvider } from "./workspaceState";

const PipelineView = lazy(() => import("@/features/board/PipelineView").then((module) => ({ default: module.PipelineView })));
const CalendarView = lazy(() => import("@/features/calendar/CalendarView").then((module) => ({ default: module.CalendarView })));

export function Workspace() {
  return (
    <WorkspaceProvider>
      <WorkspaceScreen />
    </WorkspaceProvider>
  );
}

function ViewFallback() {
  return <div className="pane-center"><Spinner label="Loading…" /></div>;
}

function WorkspaceScreen() {
  const workspace = useWorkspace();
  const { pathname } = useLocation();
  const onHistory = pathname.startsWith("/dashboard/history");

  useEffect(() => {
    if (!workspace.notice) return;
    const timer = window.setTimeout(() => workspace.setNotice(""), 3200);
    return () => window.clearTimeout(timer);
  }, [workspace, workspace.notice]);

  useEffect(() => {
    // The side panel belongs to the view that opened it.
    if (!pathname.startsWith("/dashboard/history")) workspace.closeApplication();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  if (workspace.loading) {
    return (
      <div className="boot-screen">
        <Logo />
        <Spinner size="large" label="Opening your workspace…" />
      </div>
    );
  }

  const { user, managedProfiles, isAdmin } = workspace;
  const accountName = user?.displayName || user?.email.split("@")[0] || "Your account";
  const ownerChoices = isAdmin && managedProfiles.length > 1 ? managedProfiles : [];
  const defaultOwnerId = isAdmin && managedProfiles.length === 1 ? managedProfiles[0]?.id : undefined;
  const drawerEvent = !onHistory ? workspace.selectedEvent : null;

  return (
    <AppShell
      user={user ? { name: accountName, email: user.email, role: user.role } : null}
      isAdmin={isAdmin}
      onSignOut={() => void workspace.signOut()}
      onSearch={(query) => void workspace.searchHistory(query)}
      headerExtra={isAdmin ? (
        <ProfileSelector
          profiles={workspace.profiles}
          selectedIds={workspace.selectedProfileIds}
          currentUserId={user?.id}
          onChange={(ids) => void workspace.changeProfileSelection(ids)}
        />
      ) : null}
    >
      {workspace.error ? (
        <div className="content-messages">
          <MessageBar tone="error" onDismiss={() => workspace.setError("")}>{workspace.error}</MessageBar>
        </div>
      ) : null}

      <Routes>
        <Route index element={<Navigate to="overview" replace />} />
        <Route path="overview" element={<HomeView />} />
        <Route path="history" element={<HistoryView />} />
        <Route path="progress" element={<Suspense fallback={<ViewFallback />}><PipelineView /></Suspense>} />
        <Route path="calendar" element={<Suspense fallback={<ViewFallback />}><CalendarView /></Suspense>} />
        <Route path="extension" element={<ExtensionView />} />
        <Route path="settings" element={<SettingsView />} />
        <Route path="*" element={<Navigate to="overview" replace />} />
      </Routes>

      {drawerEvent || (!onHistory && workspace.loadingDetailId) ? (
        <div className="drawer-layer" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) workspace.closeApplication();
        }}>
          <aside className="drawer" aria-label="Application details">
            {drawerEvent ? (
              <ApplicationDetails event={drawerEvent} onClose={workspace.closeApplication} />
            ) : (
              <div className="pane-center"><Spinner label="Opening application…" /></div>
            )}
          </aside>
        </div>
      ) : null}

      {workspace.manualEditor ? (
        <ApplicationFormDialog
          mode={workspace.manualEditor.mode}
          event={workspace.manualEditor.mode === "edit" ? workspace.manualEditor.event : null}
          ownerChoices={ownerChoices}
          defaultOwnerId={defaultOwnerId}
          onClose={workspace.closeManualEditor}
          onCreate={workspace.createManualHistory}
          onUpdate={workspace.updateManualHistory}
        />
      ) : null}

      {workspace.deleteCandidate ? (
        <ConfirmDialog
          title="Delete this application?"
          message={
            <p>
              <strong>{companyOf(workspace.deleteCandidate)}</strong> — {titleOf(workspace.deleteCandidate)} will be permanently deleted,
              including its interviews and events.
            </p>
          }
          onCancel={workspace.cancelDelete}
          onConfirm={workspace.confirmDelete}
        />
      ) : null}

      {workspace.eventEditor ? (
        <EventDialog
          initialEvent={workspace.eventEditor.applicationEvent}
          initialApplicationId={workspace.eventEditor.application.id}
          fixedApplicationLabel={`${companyOf(workspace.eventEditor.application)} — ${titleOf(workspace.eventEditor.application)}`}
          onClose={workspace.closeEventEditor}
          onSaved={() => {
            const applicationId = workspace.eventEditor?.application.id;
            if (applicationId) void workspace.openApplication(applicationId, workspace.selectedEvent ?? undefined);
            workspace.refreshBoard();
          }}
        />
      ) : null}

      {workspace.notice ? (
        <div className="toast" role="status">
          <Icon name="checkCircle" size={18} />
          <span>{workspace.notice}</span>
          <button className="btn btn-subtle btn-icon btn-sm" type="button" aria-label="Dismiss" onClick={() => workspace.setNotice("")}>
            <Icon name="dismiss" size={14} />
          </button>
        </div>
      ) : null}
    </AppShell>
  );
}
