import { describe, expect, it } from "vitest";
import { toCalendarInputValue } from "./CalendarEventModal";

describe("calendar event form helpers", () => {
  it("formats timed values for datetime-local inputs", () => {
    expect(toCalendarInputValue("2026-08-07T16:30:00.000Z")).toMatch(
      /^2026-08-07T\d{2}:30$/,
    );
  });

  it("formats all-day values without a time", () => {
    expect(toCalendarInputValue("2026-08-07T12:00:00.000Z", true)).toBe("2026-08-07");
    expect(toCalendarInputValue(null, true)).toBe("");
  });
});
