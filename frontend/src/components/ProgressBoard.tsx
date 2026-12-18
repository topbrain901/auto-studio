import { PixelIcon } from "@/components/PixelIcon";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import type { ApplicationStatus, InterviewRoundType } from "@rorex/shared";
import { type FormEvent, type UIEvent, useCallback, useEffect, useState } from "react";
import { CalendarEventModal } from "@/components/CalendarEventModal";
import { api, type ProgressBoardItem, type ProgressBoardResponse, type ProgressStage } from "@/lib/api";
import {
  BOARD_PAGE_SIZE,
  destinationPosition,
  itemsForStage,
  orderedStages,
  progressEvents,
} from "@/lib/progress";

const STATUS_LABEL: Record<string, string> = {
  TAILORED: "Tailored",
  APPLIED: "Applied",
  SCREENING: "Screening",
  HR_CALL: "HR call",
  TECHNICAL: "Technical",
  FINAL: "Final",
  OFFER: "Offer",
  REJECTED: "Rejected",
  GHOSTED: "Ghosted",
  WITHDRAWN: "Withdrawn",
};

export function ProgressBoard({
  refreshToken,
  onOpenEvent,
  onBoardLoaded,
  profileIds,
}: {
  refreshToken: number;
  onOpenEvent: (eventId: string) => void;
  onBoardLoaded?: (board: ProgressBoardResponse) => void;
  profileIds: string;
}) {
  const [board, setBoard] = useState<ProgressBoardResponse>({ stages: [], items: [], pagination: {}, readOnly: true, boardMode: "profile" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeItem, setActiveItem] = useState<ProgressBoardItem | null>(null);
  const [eventStage, setEventStage] = useState<ProgressStage | null>(null);
  const [editingEvent, setEditingEvent] = useState<{
    item: ProgressBoardItem;
    applicationEvent: ProgressBoardItem["events"][number];
  } | null>(null);
  const [addingStep, setAddingStep] = useState(false);
  const [newStepName, setNewStepName] = useState("");
  const [savingStep, setSavingStep] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const loadBoard = useCallback(async () => {
    setError("");
    try {
      const result = await api.progressBoard({ profileIds });
      setBoard(result);
      onBoardLoaded?.(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load the progress board.");
    } finally {
      setLoading(false);
    }
  }, [onBoardLoaded, profileIds]);

  useEffect(() => {
    void loadBoard();
  }, [loadBoard, refreshToken]);

  async function onDragEnd(event: DragEndEvent) {
    if (board.readOnly) return;
    const item = activeItem;
    setActiveItem(null);
    if (!item || !event.over) return;
    const stageId = String(event.over.id);
    if (stageId === item.stageId) return;
    if (stageId.startsWith("status:")) {
      const status = stageId.slice("status:".length) as ApplicationStatus;
      const previous = board;
      setBoard((current) => ({
        ...current,
        items: current.items.map((entry) => entry.id === item.id
          ? { ...entry, stageId, event: { ...entry.event, status } }
          : entry),
      }));
      try {
        await api.updateEvent(item.eventId, { status });
        await loadBoard();
      } catch (caught) {
        setBoard(previous);
        setError(caught instanceof Error ? caught.message : "Could not move the application.");
      }
      return;
    }
    const previous = board;
    const position = board.pagination[stageId]?.total ?? destinationPosition(board.items, stageId);
    setBoard((current) => ({
      ...current,
      items: current.items.map((entry) => entry.id === item.id ? { ...entry, stageId, position } : entry),
    }));
    try {
      await api.moveProgressItem(item.id, { stageId, position });
      await loadBoard();
    } catch (caught) {
      setBoard(previous);
      setError(caught instanceof Error ? caught.message : "Could not move the application.");
    }
  }

  async function renameStage(stage: ProgressStage) {
    const name = window.prompt("Step name", stage.name)?.trim();
    if (!name || name === stage.name) return;
    try {
      await api.updateProgressStage(stage.id, { name });
      await loadBoard();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not rename the step.");
    }
  }

  async function deleteStage(stage: ProgressStage) {
    if (!window.confirm(`Delete the "${stage.name}" step? Applications must be moved by the server.`)) return;
    try {
      await api.deleteProgressStage(stage.id);
      await loadBoard();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete the step.");
    }
  }

  async function addLastStage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newStepName.trim();
    if (!name) return;
    setSavingStep(true);
    setError("");
    try {
      const lastStage = orderedStages(board.stages).at(-1);
      await api.createProgressStage({ name, afterStageId: lastStage?.id });
      setNewStepName("");
      setAddingStep(false);
      await loadBoard();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create the step.");
    } finally {
      setSavingStep(false);
    }
  }

  if (loading) return <ProgressState title="Loading progress board…" detail="Fetching your tailored and applied roles." />;

  return (
    <div className="progress-page">
      <div className="page-head">
        <div>
          <h1><PixelIcon name="flag" size={40} />Progress</h1>
          <p className="sub">
            {board.boardMode === "status"
              ? board.readOnly
                ? "Viewing selected profiles by application status. Select one profile to make changes."
                : "Every selected profile, grouped by status. Drag a role to change its status, or choose one profile to edit that profile's custom steps."
              : "Move tracked roles from tailored through each application step."}
          </p>
        </div>
        <button className="button secondary compact" type="button" onClick={() => void loadBoard()}>
          Refresh
        </button>
      </div>
      {error ? (
        <div className="progress-error" role="alert">
          <span>{error}</span>
          <button className="button ghost compact" type="button" onClick={() => void loadBoard()}>Try again</button>
        </div>
      ) : null}
      {!board.stages.length ? (
        <ProgressState title="No progress steps yet" detail="Use New → Add custom step, or ask the API to provision its system steps." />
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={(event: DragStartEvent) => {
            if (!board.readOnly) setActiveItem(board.items.find((item) => item.id === event.active.id) || null);
          }}
          onDragCancel={() => setActiveItem(null)}
          onDragEnd={(event) => void onDragEnd(event)}
        >
          <div className="progress-board" aria-label="Application progress board">
            {orderedStages(board.stages).map((stage) => (
              <BoardColumn
                key={stage.id}
                stage={stage}
                items={itemsForStage(board.items, stage.id)}
                initialPagination={board.pagination[stage.id]}
                profileIds={profileIds}
                readOnly={board.readOnly}
                onOpenEvent={onOpenEvent}
                onEditEvent={(item, applicationEvent) => setEditingEvent({ item, applicationEvent })}
                onRename={renameStage}
                onDelete={deleteStage}
                onAddEvent={() => setEventStage(stage)}
              />
            ))}
            {!board.readOnly && board.boardMode !== "status" ? (
              <AddStepColumn
                open={addingStep}
                name={newStepName}
                saving={savingStep}
                onOpen={() => setAddingStep(true)}
                onNameChange={setNewStepName}
                onCancel={() => {
                  setAddingStep(false);
                  setNewStepName("");
                }}
                onSubmit={addLastStage}
              />
            ) : null}
          </div>
          <DragOverlay>{activeItem ? <ApplicationCards item={activeItem} overlay /> : null}</DragOverlay>
        </DndContext>
      )}
      {eventStage && !board.readOnly ? (
        <CalendarEventModal
          initialRoundType={roundTypeForStage(eventStage)}
          targetStageId={eventStage.id.startsWith("status:") ? undefined : eventStage.id}
          profileIds={profileIds}
          onClose={() => setEventStage(null)}
          onSaved={() => void loadBoard()}
        />
      ) : null}
      {editingEvent && !board.readOnly ? (
        <CalendarEventModal
          initialEvent={editingEvent.applicationEvent}
          initialApplicationId={editingEvent.item.eventId}
          fixedApplicationLabel={`${companyName(editingEvent.item)} — ${editingEvent.item.event.jobTitle || "Unknown role"}`}
          profileIds={profileIds}
          onClose={() => setEditingEvent(null)}
          onSaved={() => void loadBoard()}
        />
      ) : null}
    </div>
  );
}

function BoardColumn({
  stage,
  items,
  initialPagination,
  onOpenEvent,
  onEditEvent,
  onRename,
  onDelete,
  onAddEvent,
  profileIds,
  readOnly,
}: {
  stage: ProgressStage;
  items: ProgressBoardItem[];
  initialPagination: ProgressBoardResponse["pagination"][string] | undefined;
  onOpenEvent: (eventId: string) => void;
  onEditEvent: (item: ProgressBoardItem, applicationEvent: ProgressBoardItem["events"][number]) => void;
  onRename: (stage: ProgressStage) => void;
  onDelete: (stage: ProgressStage) => void;
  onAddEvent: () => void;
  profileIds: string;
  readOnly: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id, disabled: readOnly });
  const [query, setQuery] = useState("");
  const [pagedItems, setPagedItems] = useState(items);
  const [pagination, setPagination] = useState(initialPagination);
  const [loadingPage, setLoadingPage] = useState(false);
  const normalizedQuery = query.trim();
  const remainingCount = Math.max(0, (pagination?.total ?? pagedItems.length) - pagedItems.length);

  useEffect(() => {
    if (!normalizedQuery) {
      setPagedItems(items);
      setPagination(initialPagination);
    }
  }, [initialPagination, items, normalizedQuery]);

  useEffect(() => {
    if (!normalizedQuery) return;
    let cancelled = false;
    const timeout = window.setTimeout(async () => {
      setLoadingPage(true);
      try {
        const result = await api.progressBoard({
          stageId: stage.id,
          q: normalizedQuery,
          page: 1,
          pageSize: BOARD_PAGE_SIZE,
          profileIds,
        });
        if (!cancelled) {
          setPagedItems(result.items);
          setPagination(result.pagination[stage.id]);
        }
      } catch {
        if (!cancelled) {
          setPagedItems([]);
          setPagination(undefined);
        }
      } finally {
        if (!cancelled) setLoadingPage(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [normalizedQuery, profileIds, stage.id]);

  async function loadNextPage(event: UIEvent<HTMLDivElement>) {
    if (!remainingCount || loadingPage || !pagination || pagination.page >= pagination.totalPages) return;
    const list = event.currentTarget;
    if (list.scrollHeight - list.scrollTop - list.clientHeight <= 72) {
      setLoadingPage(true);
      try {
        const result = await api.progressBoard({
          stageId: stage.id,
          q: normalizedQuery,
          page: pagination.page + 1,
          pageSize: pagination.pageSize,
          profileIds,
        });
        setPagedItems((current) => [
          ...current,
          ...result.items.filter((item) => !current.some((existing) => existing.id === item.id)),
        ]);
        setPagination(result.pagination[stage.id]);
      } finally {
        setLoadingPage(false);
      }
    }
  }

  return (
    <section ref={setNodeRef} className={`board-column${isOver ? " is-over" : ""}`}>
      <header className="board-column-head">
        <span>
          <strong>{stage.name}</strong>
          <span className="board-count">
            {pagination?.total ?? pagedItems.length}
          </span>
        </span>
        {!readOnly && !stage.isSystem ? (
          <span className="stage-actions">
            <button type="button" onClick={() => onRename(stage)} aria-label={`Rename ${stage.name}`}>✎</button>
            <button type="button" onClick={() => onDelete(stage)} aria-label={`Delete ${stage.name}`}>×</button>
          </span>
        ) : null}
      </header>
      <label className="board-column-search">
        <input
          type="search"
          aria-label={`Search ${stage.name}`}
          placeholder={`Search ${stage.name.toLowerCase()}…`}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div className="board-card-list" onScroll={(event) => void loadNextPage(event)}>
        {pagedItems.map((item) => (
          <DraggableCard key={item.id} item={item} readOnly={readOnly} onOpenEvent={onOpenEvent} onEditEvent={onEditEvent} />
        ))}
        {!pagedItems.length && !loadingPage ? (
          <div className="board-column-empty">
            {query ? "No matching tracked roles" : "Drop a tracked role here"}
          </div>
        ) : null}
        {remainingCount ? (
          <div className="board-scroll-more" aria-live="polite">
            {loadingPage ? "Loading…" : `Scroll to load ${Math.min(BOARD_PAGE_SIZE, remainingCount)} more`}
          </div>
        ) : null}
      </div>
      {!readOnly ? (
        <button
          className="board-add-schedule"
          type="button"
          title={`Add an event in ${stage.name}`}
          onClick={onAddEvent}
        >
          + Add event
        </button>
      ) : null}
    </section>
  );
}

function AddStepColumn({
  open,
  name,
  saving,
  onOpen,
  onNameChange,
  onCancel,
  onSubmit,
}: {
  open: boolean;
  name: string;
  saving: boolean;
  onOpen: () => void;
  onNameChange: (name: string) => void;
  onCancel: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  if (!open) {
    return (
      <button className="board-add-step" type="button" onClick={onOpen}>
        <span>+</span>
        <strong>Add step</strong>
        <small>Create the next workflow stage</small>
      </button>
    );
  }
  return (
    <section className="board-add-step open">
      <form onSubmit={onSubmit}>
        <strong>New step</strong>
        <label className="field">
          Step name
          <input
            className="input"
            autoFocus
            required
            maxLength={120}
            placeholder="Reference check"
            value={name}
            onChange={(event) => onNameChange(event.target.value)}
          />
        </label>
        <div>
          <button className="button compact" type="submit" disabled={saving || !name.trim()}>
            {saving ? "Creating…" : "Create step"}
          </button>
          <button className="button ghost compact" type="button" disabled={saving} onClick={onCancel}>Cancel</button>
        </div>
      </form>
    </section>
  );
}

function DraggableCard({
  item,
  readOnly,
  onOpenEvent,
  onEditEvent,
}: {
  item: ProgressBoardItem;
  readOnly: boolean;
  onOpenEvent: (eventId: string) => void;
  onEditEvent: (item: ProgressBoardItem, applicationEvent: ProgressBoardItem["events"][number]) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: item.id, disabled: readOnly });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined }}
      className={isDragging ? "board-card-shell dragging" : "board-card-shell"}
    >
      <ApplicationCards
        item={item}
        onOpen={() => onOpenEvent(item.eventId)}
        onEditEvent={readOnly ? undefined : (applicationEvent) => onEditEvent(item, applicationEvent)}
        dragProps={readOnly ? undefined : { ...listeners, ...attributes }}
      />
    </div>
  );
}

function ApplicationCards({
  item,
  onOpen,
  onEditEvent,
  dragProps,
  overlay = false,
}: {
  item: ProgressBoardItem;
  onOpen?: () => void;
  onEditEvent?: (applicationEvent: ProgressBoardItem["events"][number]) => void;
  dragProps?: Record<string, unknown>;
  overlay?: boolean;
}) {
  const events = progressEvents(item.events);
  if (!events.length) {
    return <ApplicationCard item={item} onOpen={onOpen} dragProps={dragProps} overlay={overlay} />;
  }
  return (
    <>
      {events.map((applicationEvent) => (
        <ApplicationCard
          key={applicationEvent.id}
          item={item}
          applicationEvent={applicationEvent}
          onOpen={onOpen}
          onEditEvent={onEditEvent}
          dragProps={dragProps}
          overlay={overlay}
        />
      ))}
    </>
  );
}

function ApplicationCard({
  item,
  applicationEvent,
  onOpen,
  onEditEvent,
  dragProps,
  overlay = false,
}: {
  item: ProgressBoardItem;
  applicationEvent?: ProgressBoardItem["events"][number];
  onOpen?: () => void;
  onEditEvent?: (applicationEvent: ProgressBoardItem["events"][number]) => void;
  dragProps?: Record<string, unknown>;
  overlay?: boolean;
}) {
  return (
    <article className={`board-card${overlay ? " overlay" : ""}`}>
      <div className="board-card-top">
        <button className="board-card-main" type="button" onClick={onOpen}>
          <strong>{companyName(item)}</strong>
          <span>{item.event.jobTitle || item.event.extractedJobTitle || "Unknown role"}</span>
          <small>{item.event.owner.displayName || item.event.owner.email}</small>
        </button>
        {!overlay ? <button className="drag-handle" type="button" aria-label="Drag application" {...dragProps}>⠿</button> : null}
      </div>
      <button
        className="board-card-detail"
        type="button"
        onClick={applicationEvent && onEditEvent ? () => onEditEvent(applicationEvent) : onOpen}
        aria-label={applicationEvent ? `Edit ${applicationEvent.title} event` : "Open resume history"}
      >
        <span className={`badge st-${item.event.status.toLowerCase().replace("_", "-")}`}>
          {STATUS_LABEL[item.event.status] || item.event.status}
        </span>
        {applicationEvent ? (
          <span className="board-schedule">
            <span>◷ {new Date(applicationEvent.startAt).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
            <strong>{applicationEvent.title}</strong>
          </span>
        ) : null}
      </button>
    </article>
  );
}

function companyName(item: ProgressBoardItem) {
  return item.event.companyName || item.event.extractedCompanyName || "Unknown company";
}

function roundTypeForStage(stage: ProgressStage): InterviewRoundType {
  if (stage.status === "SCREENING") return "SCREENING";
  if (stage.status === "HR_CALL") return "HR";
  if (stage.status === "TECHNICAL") return "TECHNICAL";
  if (stage.status === "FINAL") return "FINAL";
  return "OTHER";
}

function ProgressState({ title, detail }: { title: string; detail: string }) {
  return <div className="panel progress-state"><strong>{title}</strong><span>{detail}</span></div>;
}
