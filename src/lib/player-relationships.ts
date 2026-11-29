import { db } from "@/db";
import { remoteMode } from "./data-source";
import { frontendPlayers } from "./frontend-data";
import { cachedDirectoryStatistics } from "./osu-profiles";
import { readDerivedPlayerPp } from "./player-best-scores";
import { publicSeasonMapPlays } from "./player-map-performance";
import {
  mapPlayerRelationships,
  type PlayerRelationshipEdition,
  type PlayerRelationshipIdentity,
} from "./player-relationships-model";
import type { PublishedPlayer } from "./players";

export * from "./player-relationships-model";

/**
 * Load each season's complete pair counts, ready for client-side season selection.
 * Only the edition-public directory and reviewed public map plays supply identity
 * and participation. Never fetch an external API or walk individual profiles.
 */
export async function playerRelationships(
  participation: readonly PublishedPlayer[],
): Promise<PlayerRelationshipEdition[]> {
  const osuId = participation[0]?.osuId;
  if (osuId === undefined) return [];
  const groups = new Map<string, string>();
  for (const player of participation)
    if (player.osuId === osuId)
      groups.set(player.editionSlug, player.editionName);

  // Saved reads can share a transaction connection: keep nested reads serial.
  const editions: PlayerRelationshipEdition[] = [];
  for (const [slug, name] of groups) {
    const base: PlayerRelationshipEdition = {
      editionSlug: slug,
      editionName: name,
      teammates: [],
      opponents: [],
      unavailable: false,
    };
    try {
      const plays = await publicSeasonMapPlays(slug);
      if (plays === null) {
        editions.push({ ...base, unavailable: true });
        continue;
      }
      if (!plays.length) {
        editions.push(base);
        continue;
      }
      const directory = await frontendPlayers(slug);
      const identities: PlayerRelationshipIdentity[] = directory.rows.map(
        (player) => ({
          osuId: player.osuId,
          username: player.username,
          pp: validPp(player.statistics.pp),
          ppEstimated: false,
        }),
      );
      editions.push({
        ...base,
        ...mapPlayerRelationships(plays, osuId, identities),
      });
    } catch {
      // A withdrawn edition or unavailable projection cannot leak partial rows.
      editions.push({ ...base, unavailable: true });
    }
  }

  // Remote directories already provide all permitted pp. Saved BP estimates
  // have no public remote bulk resource, so never fall back to a local database.
  if (remoteMode() || !process.env.DATABASE_URL) return editions;
  const rows = editions.flatMap((edition) => [
    ...edition.teammates,
    ...edition.opponents,
  ]);
  const ids = [...new Set(rows.map((row) => row.osuId))];
  if (!ids.length) return editions;

  // Historical directories intentionally omit current pp. Read the same saved
  // directory cache once for already-public related UIDs, plus one BP batch.
  // Savepoints isolate optional cache failures from an enclosing read snapshot.
  const saved = await db()
    .transaction(() => cachedDirectoryStatistics(ids))
    .then((result) => result.statistics)
    .catch(() => new Map<number, { pp: number | null }>());
  const officialById = new Map<number, number | null>();
  for (const row of rows) {
    const current = validPp(saved.get(row.osuId)?.pp);
    const published = validPp(row.pp);
    const previous = officialById.get(row.osuId);
    officialById.set(
      row.osuId,
      (current ?? 0) > 0
        ? current
        : (published ?? 0) > 0
          ? published
          : (previous ?? current ?? published),
    );
  }
  const missingPpIds = ids.filter((id) => (officialById.get(id) ?? 0) <= 0);
  const derived = missingPpIds.length
    ? await db()
        .transaction(() => readDerivedPlayerPp(missingPpIds))
        .catch(() => new Map<number, number | null>())
    : new Map<number, number | null>();
  for (const row of rows) {
    const official = officialById.get(row.osuId) ?? null;
    const estimate = validPp(derived.get(row.osuId));
    const estimated = (official ?? 0) <= 0 && (estimate ?? 0) > 0;
    row.pp = estimated ? estimate : official;
    row.ppEstimated = estimated;
  }
  return editions;
}

function validPp(value: number | null | undefined): number | null {
  return value != null && Number.isFinite(value) && value >= 0 ? value : null;
}
