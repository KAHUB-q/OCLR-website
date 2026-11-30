import {
  localDateTime,
  normalizeUtcOffset,
  zonedInstants,
} from "./edition-time";
import {
  normalizeSeasonAvailability,
  type AvailabilityState,
  type SeasonAvailabilityInterval,
} from "./player-workspace-model";

export type CellState = AvailabilityState | "unfilled" | "mixed";
export const slotMilliseconds = 30 * 60 * 1000;
export function shiftDate(date: string, days: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
export function weekStart(instant: string, timeZone: string) {
  const date = selectableTimetableDate(
    localDateTime(instant, timeZone).slice(0, 10),
  );
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  return shiftDate(date, -((weekday + 2) % 7));
}

/** Friday through the following Monday; midweek navigation locates the next Friday. */
export function selectableTimetableDate(date: string) {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  return weekday >= 2 && weekday <= 4 ? shiftDate(date, 5 - weekday) : date;
}

const dayCache = new Map<string, ReturnType<typeof makeDaySlots>>();
function makeDaySlots(date: string, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "shortOffset",
  });
  function wallClock(instant: number) {
    const parts = formatter.formatToParts(instant);
    const part = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((p) => p.type === type)!.value;
    return {
      date: `${part("year")}-${part("month")}-${part("day")}`,
      time: `${part("hour")}:${part("minute")}`,
      offset: normalizeUtcOffset(part("timeZoneName")),
    };
  }
  const noon = Date.parse(`${date}T12:00:00Z`);
  const slots: {
    start: string;
    end: string;
    time: string;
    offset: string;
    timeRange: string;
  }[] = [];
  // Enumerate real instants, retaining both repeated hours and skipping missing
  // hours. Quarter-hour offsets (e.g. Kathmandu) retain :00/:30 wall times.
  for (
    let instant = noon - 30 * 3600000;
    instant < noon + 30 * 3600000;
    instant += 15 * 60000
  ) {
    const start = wallClock(instant);
    if (start.date !== date || !["00", "30"].includes(start.time.slice(3)))
      continue;
    const endInstant = instant + slotMilliseconds;
    const end = wallClock(endInstant);
    const endTime =
      end.date !== date && end.time === "00:00" ? "24:00" : end.time;
    const startLabel =
      start.offset === end.offset
        ? start.time
        : `${start.time} ${start.offset}`;
    slots.push({
      start: new Date(instant).toISOString(),
      end: new Date(endInstant).toISOString(),
      time: start.time,
      offset: start.offset,
      timeRange: `${startLabel}–${endTime} ${end.offset}`,
    });
  }
  return slots;
}
export function daySlots(date: string, timeZone: string) {
  const key = `${date}|${timeZone}`;
  if (!dayCache.has(key)) {
    if (dayCache.size >= 128) dayCache.delete(dayCache.keys().next().value!);
    dayCache.set(key, makeDaySlots(date, timeZone));
  }
  return dayCache.get(key)!;
}

export function timetableScrollInstant(
  anchor: string,
  date: string,
  timeZone: string,
) {
  const local = localDateTime(anchor, timeZone);
  // Both occurrences of a repeated hour share the same wall time.
  if (local.slice(0, 10) === date) return anchor;
  const time = local.slice(11);
  const [instant] = zonedInstants(`${date}T${time}`, timeZone);
  if (instant) return instant;
  // A clock change can skip the requested time on the displayed date.
  const slots = daySlots(date, timeZone);
  return (
    slots.find((slot) => slot.time >= time)?.start ??
    slots.at(-1)?.start ??
    anchor
  );
}

/** Partial old ranges remain intact until the user deliberately paints them. */
export function cellState(
  intervals: SeasonAvailabilityInterval[],
  start: string,
  end: string,
): CellState {
  const a = Date.parse(start),
    b = Date.parse(end);
  const ranges = intervals
    .filter((i) => Date.parse(i.start) < b && Date.parse(i.end) > a)
    .sort((x, y) => Date.parse(x.start) - Date.parse(y.start));
  if (!ranges.length) return "unfilled";
  const states = new Set(ranges.map((i) => i.status ?? "available"));
  let covered = a;
  for (const range of ranges) {
    if (Date.parse(range.start) > covered) return "mixed";
    covered = Math.max(covered, Date.parse(range.end));
  }
  return states.size === 1 && covered >= b ? [...states][0] : "mixed";
}
export function nextCellState(state: CellState): Exclude<CellState, "mixed"> {
  return state === "available"
    ? "unsure"
    : state === "unsure"
      ? "unavailable"
      : state === "unavailable"
        ? "unfilled"
        : "available";
}
export function paintAvailability(
  intervals: SeasonAvailabilityInterval[],
  start: string,
  end: string,
  status: Exclude<CellState, "mixed">,
) {
  const a = Date.parse(start),
    b = Date.parse(end);
  const remaining = intervals.flatMap((interval) => {
    const x = Date.parse(interval.start),
      y = Date.parse(interval.end);
    if (y <= a || x >= b) return [interval];
    return [
      ...(x < a ? [{ ...interval, end: start }] : []),
      ...(y > b ? [{ ...interval, start: end }] : []),
    ];
  });
  if (status !== "unfilled")
    remaining.push({
      start,
      end,
      ...(status !== "available" ? { status } : {}),
    });
  return normalizeSeasonAvailability(remaining).reduce<
    SeasonAvailabilityInterval[]
  >((all, interval) => {
    const previous = all.at(-1);
    if (
      previous &&
      (previous.status ?? "available") === (interval.status ?? "available") &&
      Date.parse(interval.start) <= Date.parse(previous.end)
    ) {
      if (Date.parse(interval.end) > Date.parse(previous.end))
        previous.end = interval.end;
    } else all.push({ ...interval });
    return all;
  }, []);
}
