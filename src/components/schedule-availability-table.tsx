"use client";

import { useMemo, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { formatTimeZoneLabel, localDateTime } from "@/lib/edition-time";
import { cellState, daySlots } from "@/lib/player-timetable-model";
import type { ScheduleWorkspace } from "@/lib/schedule-reads";

type Members = NonNullable<ScheduleWorkspace["timetable"]>;

function closestReportedDate(members: Members, date: string, timeZone: string) {
  const anchor = Date.parse(date);
  let closest = date;
  let distance = Infinity;
  for (const { intervals } of members) {
    for (const { start, end } of intervals) {
      const first = localDateTime(start, timeZone).slice(0, 10);
      // The end is exclusive, including when an interval ends at midnight.
      const last = localDateTime(
        new Date(Date.parse(end) - 1).toISOString(),
        timeZone,
      ).slice(0, 10);
      if (first <= date && date <= last) return date;
      const candidate = date < first ? first : last;
      const difference = Math.abs(Date.parse(candidate) - anchor);
      if (
        difference < distance ||
        (difference === distance && candidate < closest)
      ) {
        closest = candidate;
        distance = difference;
      }
    }
  }
  return closest;
}

export function ScheduleAvailabilityTable({
  members,
  actorId,
  timeZone,
  scheduledAt,
}: {
  members: Members;
  actorId: number;
  timeZone: string;
  scheduledAt: string | null;
}) {
  const tr = useAppTranslations();
  const [chosenDate, setChosenDate] = useState("");
  const reports = members.some(({ intervals }) => intervals.length > 0);
  const date = useMemo(() => {
    if (chosenDate) return chosenDate;
    const reference =
      scheduledAt ??
      members.find(({ intervals }) => intervals.length)?.intervals[0].start;
    if (!reference) return "";
    const anchor = localDateTime(reference, timeZone);
    return closestReportedDate(members, anchor.slice(0, 10), timeZone);
  }, [chosenDate, members, scheduledAt, timeZone]);
  const slots = reports ? daySlots(date, timeZone) : [];
  const rows = members.map((member) => ({
    ...member,
    states: slots.map(({ start, end }) =>
      cellState(member.intervals, start, end),
    ),
  }));
  const occupied = slots.flatMap((_, index) =>
    rows.some(({ states }) => states[index] !== "unfilled") ? [index] : [],
  );
  const first = occupied[0] ?? 0;
  const visible = occupied.length
    ? slots.slice(first, occupied.at(-1)! + 1)
    : [];
  const labels = {
    available: tr("Available"),
    unsure: tr("Unsure"),
    unavailable: tr("Unavailable"),
    unfilled: tr("Not filled in"),
    mixed: tr("Partly filled or mixed states"),
  };
  const symbols = { available: "✓", unsure: "?", unavailable: "×", mixed: "≋" };
  const usedStates = new Set(rows.flatMap(({ states }) => states));
  const legend = (
    ["available", "unsure", "unavailable", "mixed"] as const
  ).filter((status) => usedStates.has(status));
  const repeated = (slot: (typeof slots)[number]) =>
    slots.some((other) => other !== slot && other.time === slot.time);
  return (
    <>
      {reports && (
        <div className="schedule-availability-toolbar">
          <label>
            <span className="sr-only">{tr("Date")}</span>
            <input
              type="date"
              value={date}
              onChange={(event) => {
                const value = event.target.value;
                if (!value || /^\d{4}-\d{2}-\d{2}$/.test(value))
                  setChosenDate(value);
              }}
            />
          </label>
          <span className="muted small">
            {formatTimeZoneLabel(
              timeZone,
              visible[0]?.start ?? slots[0]?.start,
            )}
          </span>
        </div>
      )}
      <div
        className="schedule-availability-table-scroll"
        role="region"
        aria-label={tr("Calendar time slots")}
        tabIndex={0}
      >
        <table
          className="schedule-availability-table"
          style={{
            minWidth: `calc(var(--availability-name-width) + ${visible.length} * 2.5rem)`,
          }}
        >
          <thead>
            <tr>
              <th scope="col">{tr("Player")}</th>
              {visible.length ? (
                visible.map((slot) => (
                  <th key={slot.start} scope="col">
                    {slot.time}
                    {repeated(slot) && <small>{slot.offset}</small>}
                  </th>
                ))
              ) : (
                <th scope="col">{tr("Availability states")}</th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((member) => (
              <tr key={member.userId} data-own={member.userId === actorId}>
                <th scope="row">
                  <strong>{member.username}</strong>
                  {member.userId === actorId && <small>{tr("You")}</small>}
                </th>
                {!member.intervals.length || !visible.length ? (
                  <td
                    className="muted schedule-availability-empty"
                    colSpan={visible.length || 1}
                  >
                    {member.intervals.length
                      ? labels.unfilled
                      : tr("Not submitted")}
                  </td>
                ) : (
                  visible.map((slot, index) => {
                    const state = member.states[first + index];
                    const start = repeated(slot)
                      ? `${slot.time} ${slot.offset}`
                      : slot.time;
                    const label = `${start} · ${labels[state]}`;
                    return (
                      <td
                        key={slot.start}
                        data-state={state}
                        title={label}
                        aria-label={label}
                      >
                        {state !== "unfilled" && (
                          <span aria-hidden="true">{symbols[state]}</span>
                        )}
                      </td>
                    );
                  })
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {legend.length > 0 && (
        <ul
          className="schedule-availability-legend"
          aria-label={tr("Availability states")}
        >
          {legend.map((status) => (
            <li key={status}>
              <span data-state={status} aria-hidden="true">
                {symbols[status]}
              </span>
              {labels[status]}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
