import type { MatchSource } from "./match-model";
import { previewConfigurations } from "./difficulty-display";
import {
  difficultyMods,
  type BeatmapMetadata,
  type DifficultyConfiguration,
  type MappoolCategory,
} from "./mappool-model";
import {
  defaultFmMods,
  fmPracticeMods,
  type FmPracticeMod,
  type PracticeVariant,
} from "./player-workspace-model";

type PracticeSlot = {
  ownVersion: number;
  records: readonly {
    userId: number;
    score: number | null;
    mods?: FmPracticeMod;
    stale: boolean;
  }[];
};

export type PracticeMatchEntry = PracticeSlot & {
  id: string;
  beatmapId: number;
  category: MappoolCategory;
  context: string;
  metadata: {
    mode?: BeatmapMetadata["mode"];
    attributes?: { configuration: DifficultyConfiguration };
  };
  fmVariants?: readonly (PracticeSlot & { variant: PracticeVariant })[];
};

export type PracticeMatchCandidate = {
  entryId: string;
  expectedContext: string;
  expectedVersion: number;
  variant: PracticeVariant;
  mods: FmPracticeMod | null;
  score: number;
};

const modKey = (mods: readonly string[]) => [...new Set(mods)].sort().join("+");
const fmByKey = new Map(
  fmPracticeMods.map((mod) => [
    mod === "NM" ? "" : modKey(mod.split("+")),
    mod,
  ]),
);

function matchesSlot(entry: PracticeMatchEntry, key: string) {
  if (entry.category === "FM") return fmByKey.has(key);
  // TB has one score field. Without an explicit configuration only NM is unambiguous.
  const configured =
    previewConfigurations(
      entry.category,
      entry.metadata.attributes?.configuration,
    )[0] ?? "NM";
  return modKey(difficultyMods[configured]) === key;
}

function bestScoresByEntry(
  source: Pick<MatchSource, "games">,
  actorId: number,
  entries: readonly PracticeMatchEntry[],
) {
  const byBid = Map.groupBy(entries, (entry) => entry.beatmapId);
  const best = new Map<PracticeMatchEntry, Map<FmPracticeMod | null, number>>();
  for (const game of source.games) {
    if (!game.beatmapId || !game.endTime || game.problems.length) continue;
    const poolSlots = byBid.get(game.beatmapId);
    if (!poolSlots) continue;
    const plays = game.scores.filter((play) => play.osuId === actorId);
    if (plays.length !== 1) continue;
    const [play] = plays;
    if (play.total === null || play.problems.length) continue;
    // Tournament rooms may enforce NF or ScoreV2. NC has DT's standard clock rate.
    const key = modKey(
      [...game.mods, ...play.mods]
        .filter((mod) => mod !== "NF" && mod !== "V2")
        .map((mod) => (mod === "NC" ? "DT" : mod)),
    );
    const matches = poolSlots.filter(
      (entry) =>
        (entry.metadata.mode ?? "osu") === game.mode && matchesSlot(entry, key),
    );
    if (matches.length !== 1) continue;
    const [entry] = matches;
    const mods = entry.category === "FM" ? fmByKey.get(key)! : null;
    const scores = best.get(entry) ?? new Map<FmPracticeMod | null, number>();
    scores.set(mods, Math.max(scores.get(mods) ?? 0, play.total));
    best.set(entry, scores);
  }
  return best;
}

export function matchPracticeScores(
  source: Pick<MatchSource, "games">,
  actorId: number,
  entries: readonly PracticeMatchEntry[],
): PracticeMatchCandidate[] {
  const candidates: PracticeMatchCandidate[] = [];
  for (const [entry, scores] of bestScoresByEntry(source, actorId, entries)) {
    const slots = [
      {
        variant: 1 as const,
        records: entry.records,
        ownVersion: entry.ownVersion,
      },
      ...(entry.fmVariants ?? []),
    ].map((slot) => ({
      variant: slot.variant,
      version: slot.ownVersion,
      own: slot.records.find((record) => record.userId === actorId),
    }));
    const available = new Set(slots.filter((slot) => !slot.own));
    function add(
      slot: (typeof slots)[number],
      mods: FmPracticeMod | null,
      score: number,
    ) {
      available.delete(slot);
      if (slot.own?.stale || (slot.own?.score ?? -1) >= score) return;
      candidates.push({
        entryId: entry.id,
        expectedContext: entry.context,
        expectedVersion: slot.version,
        variant: slot.variant,
        mods,
        score,
      });
    }
    if (entry.category !== "FM") {
      add(slots[0], null, scores.get(null)!);
      continue;
    }
    const unassigned: FmPracticeMod[] = [];
    for (const mods of fmPracticeMods) {
      const score = scores.get(mods);
      if (score === undefined) continue;
      const assigned = slots.filter((slot) => slot.own?.mods === mods);
      if (assigned.length > 1) continue;
      const slot =
        assigned[0] ??
        slots.find((slot) => !slot.own && defaultFmMods[slot.variant] === mods);
      if (slot) add(slot, mods, score);
      else unassigned.push(mods);
    }
    // Allocate extra combinations only after honoring all saved and default choices.
    for (const mods of unassigned) {
      const slot = available.values().next().value;
      if (!slot) break;
      add(slot, mods, scores.get(mods)!);
    }
  }
  return candidates;
}
