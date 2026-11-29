import type { ArchiveDisplayPool } from "./archive-map-metadata";
import { beatmapListCoverUrl } from "./beatmap-artwork";
import { cachedImageUrl } from "./osu-image-urls";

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
