import { describe, expect, it } from "vitest";
import type { ApplicationEventDto, ProgressBoardItem, ProgressStage } from "./api";
import {
  destinationPosition,
  filterBoardItems,
  isVisibleProgressStage,
  itemsForStage,
  orderedStages,
  progressEvents,
  upcomingEvents,
} from "./progress";

const item = (id: string, stageId: string, position: number) =>
  ({ id, stageId, position } as ProgressBoardItem);

describe("progress board helpers", () => {
  it("orders stages and cards without mutating API arrays", () => {
    const stages = [
      { id: "later", position: 3, status: "HR_CALL" },
      { id: "applied", position: 1, status: "APPLIED" },
      { id: "tailored", position: 0, status: "TAILORED" },
      { id: "first", position: 2, status: "SCREENING" },
    ] as ProgressStage[];
    const items = [item("second", "first", 4), item("other", "later", 0), item("first", "first", 1)];

    expect(orderedStages(stages).map((stage) => stage.id)).toEqual(["tailored", "first", "later"]);
    expect(isVisibleProgressStage(stages[2]!)).toBe(true);
    expect(isVisibleProgressStage(stages[1]!)).toBe(false);
    expect(itemsForStage(items, "first").map((entry) => entry.id)).toEqual(["first", "second"]);
    expect(stages[0]?.id).toBe("later");
  });

  it("filters each board by company, role, and resume filename terms", () => {
    const items = [
      {
        id: "one",
        event: {
          companyName: "Acme Cloud",
          jobTitle: "Platform Engineer",
          resumeFilename: "acme-platform.docx",
        },
      },
      {
        id: "two",
        event: {
          companyName: "Northwind",
          jobTitle: "Data Analyst",
          resumeFilename: "northwind-data.docx",
        },
      },
    ] as ProgressBoardItem[];

    expect(filterBoardItems(items, "acme engineer").map((entry) => entry.id)).toEqual(["one"]);
    expect(filterBoardItems(items, "northwind-data").map((entry) => entry.id)).toEqual(["two"]);
    expect(filterBoardItems(items, "")).toBe(items);
  });

  it("places a moved card after the destination cards", () => {
    expect(destinationPosition([item("one", "stage", 0), item("two", "stage", 6)], "stage")).toBe(7);
    expect(destinationPosition([], "stage")).toBe(0);
  });

  it("returns future events in chronological order", () => {
    const events = [
      { id: "later", startAt: "2026-08-10T12:00:00.000Z" },
      { id: "past", startAt: "2026-08-01T12:00:00.000Z" },
      { id: "next", startAt: "2026-08-09T12:00:00.000Z" },
    ] as ApplicationEventDto[];

    expect(upcomingEvents(events, new Date("2026-08-07T00:00:00.000Z")).map((entry) => entry.id)).toEqual([
      "next",
      "later",
    ]);
  });

  it("keeps an interview visible until its end time", () => {
    const events = [
      {
        id: "finished",
        startAt: "2026-08-06T12:00:00.000Z",
        endAt: "2026-08-06T13:00:00.000Z",
      },
      {
        id: "ongoing",
        startAt: "2026-08-07T11:30:00.000Z",
        endAt: "2026-08-07T12:30:00.000Z",
      },
    ] as ApplicationEventDto[];

    expect(progressEvents(events, new Date("2026-08-07T12:00:00.000Z")).map((entry) => entry.id)).toEqual([
      "ongoing",
    ]);
  });
});
