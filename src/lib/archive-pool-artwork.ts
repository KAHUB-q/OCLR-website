import type { ArchiveDisplayPool } from "./archive-map-metadata";
import { archiveMatchPool } from "./archive-match-pool";
import { beatmapListCoverUrl } from "./beatmap-artwork";
import type { BracketDisplay } from "./bracket-model";
import type { HistoricalArchive } from "./historical-archive";
import { cachedImageUrl } from "./osu-image-urls";
import { parseMappoolName } from "./mappool-label";
import { isS5Source } from "./s5-bracket";

/** One list image per map, in pool order; repeated set artwork only plays once. */
export function archivePoolListArtwork(
  pool: ArchiveDisplayPool,
  setIds: Record<number, number | null>,
) {
  return [
    ...new Set(
      pool.maps.flatMap((map) => {
        const original = map.originalId ? setIds[map.originalId] : null;
        const setId =
          map.backgroundSetId ??
          map.beatmapSetId ??
          (map.preferOriginal ? original : null) ??
          (map.beatmapId ? setIds[map.beatmapId] : null) ??
          original;
        const url = map.coverPath ?? beatmapListCoverUrl(setId);
        return url ? [cachedImageUrl(url)] : [];
      }),
    ),
  ];
}

type Phase = "group" | "knockout";

/** Prefer recorded competition use where the pool's display name is ambiguous. */
export function archiveCompetitionArtwork(
  archive: HistoricalArchive,
  bracket: BracketDisplay | null,
  pools: ArchiveDisplayPool[],
  setIds: Record<number, number | null>,
) {
  const poolPhases = new Map<string, Set<Phase>>();
  const bracketPhases = new Map<string, Phase>();
  for (const group of bracket?.groups ?? []) {
    for (const round of group.rounds) {
      for (const match of round.matches) {
        bracketPhases.set(
          match.id,
          group.layout === "grid" ? "group" : "knockout",
        );
      }
    }
  }
  for (const match of archive.matches) {
    const round = match.round?.phase;
    if (round === "qualifier") continue;
    const phase = round
      ? round === "group" || round === "swiss"
        ? "group"
        : "knockout"
      : bracketPhases.get(match.id);
    if (!phase) continue;
    const pool = archiveMatchPool(archive, match);
    if (!pool) continue;
    const phases = poolPhases.get(pool.id) ?? new Set<Phase>();
    phases.add(phase);
    poolPhases.set(pool.id, phases);
  }
  const artwork: Record<Phase, Set<string>> = {
    group: new Set(),
    knockout: new Set(),
  };
  for (const pool of pools) {
    const kind = parseMappoolName(pool.name, pool.id)?.kind;
    if (kind === "captain" || kind === "coach") continue;
    // The first two S5 pools were named as elimination rounds in the source
    // sheet. The saved match audit links them to the 24 preliminary matches.
    const s5Preliminary =
      isS5Source(archive.sourceUrl) && ["pool-1", "pool-2"].includes(pool.id);
    const phases =
      poolPhases.get(pool.id) ??
      (kind
        ? ([kind === "group" || s5Preliminary ? "group" : "knockout"] as const)
        : []);
    for (const url of archivePoolListArtwork(pool, setIds)) {
      for (const phase of phases) artwork[phase].add(url);
    }
  }
  return {
    group: [...artwork.group],
    knockout: [...artwork.knockout],
  };
}
