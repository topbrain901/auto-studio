import { describe, expect, it } from "vitest";
import {
  addDaysToDateKey,
  dateKeyInTimeZone,
  startOfWeekDateKey,
  zonedStartOfDay,
} from "./timeZone.js";

const EASTERN_TIME = "America/New_York";

describe("Eastern dashboard dates", () => {
  it("keeps late-evening EDT activity on the local calendar day", () => {
    const lateEvening = new Date("2026-10-02T02:30:00.000Z");

    expect(dateKeyInTimeZone(lateEvening, EASTERN_TIME)).toBe("2026-10-01");
  });

  it("uses the correct UTC instant for midnight in EDT and EST", () => {
    expect(zonedStartOfDay("2026-10-01", EASTERN_TIME).toISOString()).toBe("2026-10-01T04:00:00.000Z");
    expect(zonedStartOfDay("2026-12-01", EASTERN_TIME).toISOString()).toBe("2026-12-01T05:00:00.000Z");
  });

  it("performs calendar arithmetic across month and DST boundaries", () => {
    expect(addDaysToDateKey("2026-03-08", 1)).toBe("2026-03-09");
    expect(addDaysToDateKey("2026-10-01", -1)).toBe("2026-09-30");
    expect(startOfWeekDateKey("2026-10-01")).toBe("2026-09-27");
  });
});
