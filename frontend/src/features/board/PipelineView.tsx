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
import { useWorkspace } from "@/app/workspaceState";
import { EventDialog } from "@/features/calendar/EventDialog";
import { api, type ProgressBoardItem, type ProgressBoardResponse, type ProgressStage } from "@/lib/api";
import { companyOf, profileLabel, titleOf } from "@/lib/format";
import { BOARD_PAGE_SIZE, destinationPosition, itemsForStage, orderedStages, progressEvents } from "@/lib/progress";
import { EmptyState, MessageBar, PageHeader, Spinner } from "@/ui/common";
import { ConfirmDialog, Dialog } from "@/ui/Dialog";
import { Icon } from "@/ui/Icon";
import { Menu } from "@/ui/Popover";
import { StatusBadge, statusTone } from "@/ui/Status";

type BoardEvent = ProgressBoardItem["events"][number];

export function PipelineView() {
  const workspace = useWorkspace();
  const profileIds = workspace.profileIds;
  const [board, setBoard] = useState<ProgressBoardResponse>({ stages: [], items: [], pagination: {}, readOnly: true, boardMode: "profile" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeItem, setActiveItem] = useState<ProgressBoardItem | null>(null);
  const [eventStage, setEventStage] = useState<ProgressStage | null>(null);
  const [editingEvent, setEditingEvent] = useState<{ item: ProgressBoardItem; applicationEvent: BoardEvent } | null>(null);
  const [renaming, setRenaming] = useState<ProgressStage | null>(null);
  const [deleting, setDeleting] = useState<ProgressStage | null>(null);
  const [addingStep, setAddingStep] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const loadBoard = useCallback(async () => {
    setError("");
    try {
      setBoard(await api.progressBoard({ profileIds }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load the pipeline.");
    } finally {
      setLoading(false);
    }
  }, [profileIds]);

  useEffect(() => {
    void loadBoard();
  }, [loadBoard, workspace.boardRefreshToken]);

  async function onDragEnd(event: DragEndEvent) {
    if (board.readOnly) return;
    const item = activeItem;
    setActiveItem(null);
    if (!item || !event.over) return;
    const stageId = String(event.over.id);
    if (stageId === item.stageId) return;
    const previous = board;
    if (stageId.startsWith("status:")) {
      const status = stageId.slice("status:".length) as ApplicationStatus;
      setBoard((current) => ({
        ...current,
        items: current.items.map((entry) => entry.id === item.id ? { ...entry, stageId, event: { ...entry.event, status } } : entry),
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

  const stages = orderedStages(board.stages);
  const canAddStep = !board.readOnly && board.boardMode !== "status";
  const description = board.boardMode === "status"
    ? board.readOnly
      ? "Viewing selected profiles by status. Choose a single profile to make changes."
      : "All selected profiles, grouped by status. Drag a card to change its status, or pick one profile to edit custom steps."
    : "Drag applications between steps as they move from tailored resume to offer.";

  return (
    <div className="page page-wide pipeline">
      <PageHeader
        title="Pipeline"
        icon="board"
        description={description}
        actions={
          <>
            {canAddStep ? (
              <button className="btn" type="button" onClick={() => setAddingStep(true)}>
                <Icon name="add" size={18} /> Add step
              </button>
            ) : null}
            <button className="btn btn-subtle" type="button" onClick={() => void loadBoard()}>
              <Icon name="refresh" size={18} /> Refresh
            </button>
          </>
        }
      />
      {error ? (
        <MessageBar tone="error" onDismiss={() => setError("")} action={<button className="btn btn-sm" type="button" onClick={() => void loadBoard()}>Try again</button>}>
          {error}
        </MessageBar>
      ) : null}
      {loading ? (
        <div className="pane-center"><Spinner label="Loading pipeline…" /></div>
      ) : !stages.length ? (
        <EmptyState icon="board" title="No steps yet">Add a custom step to start organizing applications.</EmptyState>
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
          <div className="lanes" aria-label="Application pipeline">
            {stages.map((stage) => (
              <Lane
                key={stage.id}
                stage={stage}
                items={itemsForStage(board.items, stage.id)}
                initialPagination={board.pagination[stage.id]}
                profileIds={profileIds}
                readOnly={board.readOnly}
                onOpen={(eventId) => void workspace.openApplication(eventId)}
                onEditEvent={(item, applicationEvent) => setEditingEvent({ item, applicationEvent })}
                onRename={setRenaming}
                onDelete={setDeleting}
                onAddEvent={() => setEventStage(stage)}
              />
            ))}
            {canAddStep ? (
              <button className="lane lane-add" type="button" onClick={() => setAddingStep(true)}>
                <Icon name="add" size={24} />
                <strong>Add step</strong>
                <span>Create the next stage in your process</span>
              </button>
            ) : null}
          </div>
          <DragOverlay>{activeItem ? <PipelineCards item={activeItem} overlay /> : null}</DragOverlay>
        </DndContext>
      )}

      {eventStage && !board.readOnly ? (
        <EventDialog
          initialRoundType={roundTypeForStage(eventStage)}
          targetStageId={eventStage.id.startsWith("status:") ? undefined : eventStage.id}
          profileIds={profileIds}
          onClose={() => setEventStage(null)}
          onSaved={() => void loadBoard()}
        />
      ) : null}
      {editingEvent && !board.readOnly ? (
        <EventDialog
          initialEvent={editingEvent.applicationEvent}
          initialApplicationId={editingEvent.item.eventId}
          fixedApplicationLabel={`${companyOf(editingEvent.item.event)} — ${titleOf(editingEvent.item.event)}`}
          profileIds={profileIds}
          onClose={() => setEditingEvent(null)}
          onSaved={() => void loadBoard()}
        />
      ) : null}
      {addingStep ? (
        <StepNameDialog
          title="Add step"
          confirmLabel="Create step"
          onClose={() => setAddingStep(false)}
          onSubmit={async (name) => {
            await api.createProgressStage({ name, afterStageId: stages.at(-1)?.id });
            setAddingStep(false);
            await loadBoard();
          }}
        />
      ) : null}
      {renaming ? (
        <StepNameDialog
          title="Rename step"
          confirmLabel="Rename"
          initialName={renaming.name}
          onClose={() => setRenaming(null)}
          onSubmit={async (name) => {
            if (name !== renaming.name) await api.updateProgressStage(renaming.id, { name });
            setRenaming(null);
            await loadBoard();
          }}
        />
      ) : null}
      {deleting ? (
        <ConfirmDialog
          title={`Delete “${deleting.name}”?`}
          message="Applications in this step are moved by the server. This can't be undone."
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            await api.deleteProgressStage(deleting.id);
            setDeleting(null);
            await loadBoard();
          }}
        />
      ) : null}
    </div>
  );
}

function StepNameDialog({
  title,
  confirmLabel,
  initialName = "",
  onClose,
  onSubmit,
}: {
  title: string;
  confirmLabel: string;
  initialName?: string;
  onClose: () => void;
  onSubmit: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(initialName);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setSaving(true);
    setError("");
    try {
      await onSubmit(trimmed);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the step.");
      setSaving(false);
    }
  }

  return (
    <Dialog
      title={title}
      size="small"
      onClose={onClose}
      footer={
        <>
          <button className="btn" type="button" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="btn btn-primary" type="submit" form="step-name-form" disabled={saving || !name.trim()}>{saving ? "Saving…" : confirmLabel}</button>
        </>
      }
    >
      <form id="step-name-form" onSubmit={(event) => void submit(event)}>
        <label className="field">
          <span className="field-label">Step name</span>
          <input className="input" autoFocus required maxLength={120} placeholder="e.g. Reference check" value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        {error ? <p className="field-error" role="alert">{error}</p> : null}
      </form>
    </Dialog>
  );
}

function Lane({
  stage,
  items,
  initialPagination,
  onOpen,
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
  onOpen: (eventId: string) => void;
  onEditEvent: (item: ProgressBoardItem, applicationEvent: BoardEvent) => void;
  onRename: (stage: ProgressStage) => void;
  onDelete: (stage: ProgressStage) => void;
  onAddEvent: () => void;
  profileIds: string;
  readOnly: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id, disabled: readOnly });
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [pagedItems, setPagedItems] = useState(items);
  const [pagination, setPagination] = useState(initialPagination);
  const [loadingPage, setLoadingPage] = useState(false);
  const normalizedQuery = query.trim();
  const remaining = Math.max(0, (pagination?.total ?? pagedItems.length) - pagedItems.length);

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
        const result = await api.progressBoard({ stageId: stage.id, q: normalizedQuery, page: 1, pageSize: BOARD_PAGE_SIZE, profileIds });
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
    if (!remaining || loadingPage || !pagination || pagination.page >= pagination.totalPages) return;
    const list = event.currentTarget;
    if (list.scrollHeight - list.scrollTop - list.clientHeight > 72) return;
    setLoadingPage(true);
    try {
      const result = await api.progressBoard({
        stageId: stage.id,
        q: normalizedQuery,
        page: pagination.page + 1,
        pageSize: pagination.pageSize,
        profileIds,
      });
      setPagedItems((current) => [...current, ...result.items.filter((item) => !current.some((existing) => existing.id === item.id))]);
      setPagination(result.pagination[stage.id]);
    } finally {
      setLoadingPage(false);
    }
  }

  const tone = stage.status ? statusTone(stage.status) : "tone-custom";

  return (
    <section ref={setNodeRef} className={`lane ${tone}${isOver ? " is-over" : ""}`} aria-label={stage.name}>
      <header className="lane-header">
        <span className="lane-accent" aria-hidden="true" />
        <strong className="truncate">{stage.name}</strong>
        <span className="count-pill">{pagination?.total ?? pagedItems.length}</span>
        <span className="lane-tools">
          <button
            className={`btn btn-subtle btn-icon btn-sm${searchOpen ? " is-pressed" : ""}`}
            type="button"
            aria-label={`Search ${stage.name}`}
            title="Search this step"
            onClick={() => {
              setSearchOpen((current) => !current);
              if (searchOpen) setQuery("");
            }}
          >
            <Icon name="search" size={16} />
          </button>
          {!readOnly && !stage.isSystem ? (
            <Menu
              align="end"
              label={`${stage.name} options`}
              items={[
                { label: "Rename", icon: "edit", onSelect: () => onRename(stage) },
                { label: "Delete step", icon: "delete", danger: true, onSelect: () => onDelete(stage) },
              ]}
              trigger={(props) => (
                <button {...props} className="btn btn-subtle btn-icon btn-sm" type="button" aria-label={`${stage.name} options`}>
                  <Icon name="more" size={16} />
                </button>
              )}
            />
          ) : null}
        </span>
      </header>
      {searchOpen ? (
        <label className="search-box lane-search">
          <Icon name="search" size={14} />
          <input
            type="search"
            autoFocus
            aria-label={`Search ${stage.name}`}
            placeholder={`Search ${stage.name.toLowerCase()}`}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      ) : null}
      <div className="lane-body" onScroll={(event) => void loadNextPage(event)}>
        {pagedItems.map((item) => (
          <DraggableCard key={item.id} item={item} readOnly={readOnly} onOpen={onOpen} onEditEvent={onEditEvent} />
        ))}
        {!pagedItems.length && !loadingPage ? (
          <div className="lane-empty">{query ? "No matches" : readOnly ? "Nothing here" : "Drop applications here"}</div>
        ) : null}
        {remaining || loadingPage ? (
          <div className="lane-more" aria-live="polite">
            {loadingPage ? <Spinner size="small" /> : `Scroll for ${Math.min(BOARD_PAGE_SIZE, remaining)} more`}
          </div>
        ) : null}
      </div>
      {!readOnly ? (
        <button className="lane-footer" type="button" onClick={onAddEvent}>
          <Icon name="add" size={16} /> Add event
        </button>
      ) : null}
    </section>
  );
}

function DraggableCard({
  item,
  readOnly,
  onOpen,
  onEditEvent,
}: {
  item: ProgressBoardItem;
  readOnly: boolean;
  onOpen: (eventId: string) => void;
  onEditEvent: (item: ProgressBoardItem, applicationEvent: BoardEvent) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: item.id, disabled: readOnly });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined }}
      className={isDragging ? "card-drag dragging" : "card-drag"}
    >
      <PipelineCards
        item={item}
        onOpen={() => onOpen(item.eventId)}
        onEditEvent={readOnly ? undefined : (applicationEvent) => onEditEvent(item, applicationEvent)}
        dragProps={readOnly ? undefined : { ...listeners, ...attributes }}
      />
    </div>
  );
}

function PipelineCards({
  item,
  onOpen,
  onEditEvent,
  dragProps,
  overlay = false,
}: {
  item: ProgressBoardItem;
  onOpen?: () => void;
  onEditEvent?: (applicationEvent: BoardEvent) => void;
  dragProps?: Record<string, unknown>;
  overlay?: boolean;
}) {
  const upcoming = progressEvents(item.events);
  if (!upcoming.length) return <PipelineCard item={item} onOpen={onOpen} dragProps={dragProps} overlay={overlay} />;
  return (
    <>
      {upcoming.map((applicationEvent) => (
        <PipelineCard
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

function PipelineCard({
  item,
  applicationEvent,
  onOpen,
  onEditEvent,
  dragProps,
  overlay = false,
}: {
  item: ProgressBoardItem;
  applicationEvent?: BoardEvent;
  onOpen?: () => void;
  onEditEvent?: (applicationEvent: BoardEvent) => void;
  dragProps?: Record<string, unknown>;
  overlay?: boolean;
}) {
  return (
    <article className={`pipe-card${overlay ? " overlay" : ""}`}>
      <div className="pipe-card-top">
        <button className="pipe-card-main" type="button" onClick={onOpen} title="Open application">
          <strong className="truncate">{companyOf(item.event)}</strong>
          <span className="truncate">{titleOf(item.event)}</span>
        </button>
        {!overlay && dragProps ? (
          <button className="pipe-card-grip" type="button" aria-label="Drag application" {...dragProps}>
            <Icon name="grip" size={16} />
          </button>
        ) : null}
      </div>
      <div className="pipe-card-foot">
        <StatusBadge status={item.event.status ?? "APPLIED"} />
        <span className="muted-text truncate">{item.event.owner ? profileLabel(item.event.owner) : ""}</span>
      </div>
      {applicationEvent ? (
        <button
          className="pipe-card-event"
          type="button"
          disabled={!onEditEvent}
          onClick={() => onEditEvent?.(applicationEvent)}
          aria-label={`Edit ${applicationEvent.title}`}
        >
          <Icon name="clock" size={14} />
          <span className="truncate">
            <strong>{new Date(applicationEvent.startAt).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</strong>
            {" · "}{applicationEvent.title}
          </span>
        </button>
      ) : null}
    </article>
  );
}

function roundTypeForStage(stage: ProgressStage): InterviewRoundType {
  if (stage.status === "SCREENING") return "SCREENING";
  if (stage.status === "HR_CALL") return "HR";
  if (stage.status === "TECHNICAL") return "TECHNICAL";
  if (stage.status === "FINAL") return "FINAL";
  return "OTHER";
}
