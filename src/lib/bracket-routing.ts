import type { BracketDisplay, ResolvedBracket } from "./bracket-model";

type Group = ResolvedBracket["groups"][number];
export type BracketEdge = {
  id: string;
  sourceId: string;
  targetId: string;
  sourceSlot: number | null;
  targetSlot: number;
  kind: "winner" | "loser" | "appearance";
};

/** Split a saved tournament round into display columns when it contains multiple
 * linked knockout rounds. Schedule, scoring rules and mappool IDs stay intact. */
export function progressionColumns(
  rounds: BracketDisplay["groups"][number]["rounds"],
) {
  const entries = new Map(
    rounds.flatMap((round, column) =>
      round.matches.map(
        (match) => [match.id, { match, round, column }] as const,
      ),
    ),
  );
  const sources = (id: string) =>
    entries
      .get(id)!
      .match.slots.flatMap((slot) =>
        slot.sourceMatchId &&
        (slot.kind === "winner" || slot.kind === "loser") &&
        entries.has(slot.sourceMatchId)
          ? [slot.sourceMatchId]
          : [],
      );
  if (
    ![...entries].some(([id, entry]) =>
      sources(id).some((source) => entries.get(source)!.column >= entry.column),
    )
  )
    return rounds;
  const placed = new Map<string, number>();
  const remaining = new Set(entries.keys());
  const columns = new Map<number, (typeof rounds)[number]>();
  while (remaining.size) {
    const ready = [...remaining].filter((id) =>
      sources(id).every((source) => placed.has(source)),
    );
    if (!ready.length) return rounds;
    for (const id of ready) {
      const { round, column, match } = entries.get(id)!;
      const index = Math.max(
        column,
        ...sources(id).map((source) => placed.get(source)! + 1),
      );
      const next = columns.get(index) ?? {
        id: `progression-${index}`,
        label: round.label,
        matches: [],
      };
      next.matches.push(match);
      columns.set(index, next);
      placed.set(id, index);
      remaining.delete(id);
    }
  }
  return [...columns].sort(([a], [b]) => a - b).map(([, column]) => column);
}

/** Only explicit outcomes are advancement edges. Archives use the existing
 * kind=team wire format for appearance references; keep these behind an opt-in. */
export function bracketRouting(group: Group, showAppearances = false) {
  const matches = new Map(
    group.rounds.flatMap((r, column) =>
      r.matches.map((match) => [match.id, { match, column }] as const),
    ),
  );
  const edges: BracketEdge[] = [];
  for (const { match: target, column: targetColumn } of matches.values()) {
    target.slots.forEach((slot, targetSlot) => {
      const source = slot.sourceMatchId
        ? matches.get(slot.sourceMatchId)
        : null;
      if (!source || source.column >= targetColumn) return;
      const kind =
        slot.kind === "winner" || slot.kind === "loser"
          ? slot.kind
          : "appearance";
      if (kind === "appearance" && !showAppearances) return;
      let sourceSlot: number | null = null;
      if (kind === "appearance") {
        const position = source.match.slots.findIndex(
          (s) => slot.teamId && s.teamId === slot.teamId,
        );
        if (position < 0) return;
        sourceSlot = position;
      } else if (
        source.match.status === "completed" &&
        source.match.winnerSlot !== null
      ) {
        sourceSlot =
          kind === "winner"
            ? source.match.winnerSlot
            : 1 - source.match.winnerSlot;
        const team = source.match.slots[sourceSlot].teamId;
        if (team && slot.teamId && team !== slot.teamId) return;
      }
      edges.push({
        id: `${target.id}:${targetSlot}`,
        sourceId: source.match.id,
        targetId: target.id,
        sourceSlot,
        targetSlot,
        kind,
      });
    });
  }
  return { edges };
}
