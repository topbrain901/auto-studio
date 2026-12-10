import { describe, expect, it } from "vitest";
import { googleEventInterval } from "./googleCalendar.js";
import { decryptSecret, encryptSecret } from "../utils/secretBox.js";

describe("Google Calendar event times", () => {
  it("keeps timed events on their absolute timestamp", () => {
    const interval = googleEventInterval(
      { dateTime: "2026-12-10T14:30:00.000Z", timeZone: "America/New_York" },
      { dateTime: "2026-12-10T15:00:00.000Z", timeZone: "America/New_York" },
    );
    expect(interval).toMatchObject({
      isAllDay: false,
      timeZone: "America/New_York",
      startAt: new Date("2026-12-10T14:30:00.000Z"),
      endAt: new Date("2026-12-10T15:00:00.000Z"),
    });
  });

  it("treats Google all-day dates as an exclusive end", () => {
    const interval = googleEventInterval(
      { date: "2026-12-10" },
      { date: "2026-12-12" },
    );
    expect(interval).toMatchObject({
      isAllDay: true,
      startAt: new Date("2026-12-10T00:00:00.000Z"),
      endAt: new Date("2026-12-12T00:00:00.000Z"),
    });
  });
});

describe("secret box", () => {
  it("round-trips a Google refresh token", () => {
    const secret = "local-development-access-secret";
    const encrypted = encryptSecret("refresh-token", secret);
    expect(encrypted).not.toContain("refresh-token");
    expect(decryptSecret(encrypted, secret)).toBe("refresh-token");
  });
});
