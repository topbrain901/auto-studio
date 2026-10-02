const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string) {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

function dateParts(date: Date, timeZone: string) {
  const values = Object.fromEntries(
    formatterFor(timeZone)
      .formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)]),
  );
  return {
    year: values.year!,
    month: values.month!,
    day: values.day!,
    hour: values.hour!,
    minute: values.minute!,
    second: values.second!,
  };
}

function parseDateKey(dateKey: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) throw new Error(`Invalid date key: ${dateKey}`);
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

function keyFromUtcCalendarDate(date: Date) {
  return [
    String(date.getUTCFullYear()).padStart(4, "0"),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

function offsetMilliseconds(date: Date, timeZone: string) {
  const parts = dateParts(date, timeZone);
  const representedAsUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return representedAsUtc - Math.floor(date.getTime() / 1000) * 1000;
}

export function dateKeyInTimeZone(date: Date, timeZone: string) {
  const { year, month, day } = dateParts(date, timeZone);
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function addDaysToDateKey(dateKey: string, days: number) {
  const { year, month, day } = parseDateKey(dateKey);
  return keyFromUtcCalendarDate(new Date(Date.UTC(year, month - 1, day + days)));
}

export function startOfWeekDateKey(dateKey: string) {
  const { year, month, day } = parseDateKey(dateKey);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  return addDaysToDateKey(dateKey, -calendarDate.getUTCDay());
}

export function startOfMonthDateKey(dateKey: string) {
  return `${dateKey.slice(0, 7)}-01`;
}

export function zonedStartOfDay(dateKey: string, timeZone: string) {
  const { year, month, day } = parseDateKey(dateKey);
  const wallClockMidnight = Date.UTC(year, month - 1, day);
  let instant = wallClockMidnight - offsetMilliseconds(new Date(wallClockMidnight), timeZone);
  instant = wallClockMidnight - offsetMilliseconds(new Date(instant), timeZone);
  return new Date(instant);
}
