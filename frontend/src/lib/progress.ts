import type { ApplicationEventDto, ProgressBoardItem, ProgressStage } from "./api";

export const BOARD_PAGE_SIZE = 8;

export function itemsForStage(items: ProgressBoardItem[], stageId: string) {
  return items
    .filter((item) => item.stageId === stageId)
    .sort((left, right) => left.position - right.position);
}

export function filterBoardItems(items: ProgressBoardItem[], query: string) {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return items;
  return items.filter((item) => {
    const searchable = [
      item.event.companyName,
      item.event.jobTitle,
      item.event.resumeFilename,
    ].filter(Boolean).join(" ").toLocaleLowerCase();
    return terms.every((term) => searchable.includes(term));
  });
}

export function isVisibleProgressStage(stage: ProgressStage) {
  return stage.status !== "APPLIED";
}

export function orderedStages(stages: ProgressStage[]) {
  return stages
    .filter(isVisibleProgressStage)
    .sort((left, right) => left.position - right.position);
}

export function upcomingEvents(events: ApplicationEventDto[], now = new Date()) {
  return events
    .filter((event) => new Date(event.startAt).getTime() >= now.getTime())
    .sort((left, right) => new Date(left.startAt).getTime() - new Date(right.startAt).getTime());
}

export function progressEvents(events: ApplicationEventDto[], now = new Date()) {
  return events
    .filter((event) => new Date(event.endAt ?? event.startAt).getTime() >= now.getTime())
    .sort((left, right) => new Date(left.startAt).getTime() - new Date(right.startAt).getTime());
}

export function destinationPosition(items: ProgressBoardItem[], stageId: string) {
  const positions = items.filter((item) => item.stageId === stageId).map((item) => item.position);
  return positions.length ? Math.max(...positions) + 1 : 0;
}
