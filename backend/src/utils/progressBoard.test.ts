import type { ApplicationStatus, ProgressStage } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import {
  BUILT_IN_STAGE_NAMES,
  isVisibleProgressStage,
  orderStagesWithMissingBuiltIns,
  syncBoardItemToApplicationStatus,
} from "./progressBoard.js";

function stage(
  id: string,
  position: number,
  status: ApplicationStatus | null,
  isSystem = status != null,
): ProgressStage {
  const timestamp = new Date("2026-08-07T00:00:00.000Z");
  return {
    id,
    userId: "user-1",
    name: status ? BUILT_IN_STAGE_NAMES[status] : id,
    status,
    position,
    isSystem,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

describe("progress board stage helpers", () => {
  it("defines a protected label for every application status", () => {
    expect(Object.keys(BUILT_IN_STAGE_NAMES)).toEqual([
      "TAILORED",
      "APPLIED",
      "SCREENING",
      "HR_CALL",
      "TECHNICAL",
      "FINAL",
      "OFFER",
      "REJECTED",
      "GHOSTED",
      "WITHDRAWN",
    ]);
  });

  it("hides the Applied stage while keeping pipeline and custom stages", () => {
    expect(isVisibleProgressStage({ status: "TAILORED" })).toBe(true);
    expect(isVisibleProgressStage({ status: "APPLIED" })).toBe(false);
    expect(isVisibleProgressStage({ status: "HR_CALL" })).toBe(true);
    expect(isVisibleProgressStage({ status: null })).toBe(true);
  });

  it("restores built-in order while keeping custom stages after their prior built-in", () => {
    const ordered = orderStagesWithMissingBuiltIns([
      stage("screening", 0, "SCREENING"),
      stage("custom", 1, null, false),
      stage("applied", 2, "APPLIED"),
      stage("offer", 3, "OFFER"),
      stage("tailored", 4, "TAILORED"),
    ]);

    expect(ordered.map((value) => value.id)).toEqual([
      "tailored",
      "applied",
      "screening",
      "custom",
      "offer",
    ]);
  });

  it("creates a missing board item in the application status stage", async () => {
    const stages = Object.keys(BUILT_IN_STAGE_NAMES).map((status, position) =>
      stage(`stage-${status}`, position, status as ApplicationStatus),
    );
    const create = vi.fn().mockResolvedValue({ id: "item-1" });
    const db = {
      progressStage: {
        findMany: vi.fn().mockResolvedValue(stages),
        createMany: vi.fn(),
        update: vi.fn(),
        findUnique: vi.fn().mockResolvedValue({ id: "stage-HR_CALL" }),
      },
      progressBoardItem: {
        findFirst: vi.fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce(null),
        create,
      },
    };

    await expect(
      syncBoardItemToApplicationStatus("user-1", "application-1", "HR_CALL", db as never),
    ).resolves.toBe(true);
    expect(create).toHaveBeenCalledWith({
      data: {
        userId: "user-1",
        eventId: "application-1",
        stageId: "stage-HR_CALL",
        position: 0,
      },
    });
  });
});
