import type { ArchiveDisplayPool } from "./archive-map-metadata";
import { beatmapListCoverUrl } from "./beatmap-artwork";
import { cachedImageUrl } from "./osu-image-urls";
import { parseMappoolName } from "./mappool-label";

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
        const url = beatmapListCoverUrl(setId);
        return url ? [cachedImageUrl(url)] : [];
      }),
    ),
  ];
}

/** Competition cards share pool artwork, without changing match/pool associations. */
export function archiveCompetitionArtwork(
  pools: ArchiveDisplayPool[],
  setIds: Record<number, number | null>,
) {
  const artwork: { group: string[]; knockout: string[] } = {
    group: [],
    knockout: [],
  };
  for (const pool of pools) {
    const phase =
      parseMappoolName(pool.name, pool.id)?.kind === "group"
        ? "group"
        : "knockout";
    artwork[phase].push(...archivePoolListArtwork(pool, setIds));
  }
  return {
    group: [...new Set(artwork.group)],
    knockout: [...new Set(artwork.knockout)],
  };
}
