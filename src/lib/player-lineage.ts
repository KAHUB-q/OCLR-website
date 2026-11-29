import { cache } from "react";
import { getPublicEdition } from "./content";
import { frontendPlayers, frontendTournaments } from "./frontend-data";
import type { HistoricalArchive } from "./historical-archive";
import {
  buildPlayerLineage,
  type LineageEdition,
  type LineageMember,
  type LineageTeam,
  type PlayerLineageData,
} from "./player-lineage-model";
import { publishedTeams } from "./team-reads";

function archiveTeams(archive: HistoricalArchive): LineageTeam[] {
  const teams = new Map(
    archive.teams.map((team) => [
      team.id,
      {
        id: team.id,
        name: team.name,
        members: new Map<number, LineageMember>(),
      },
    ]),
  );
  // Public listing order is evidence for the model's missing-Tier fallback.
  for (const player of archive.players) {
    if (
      player.teamId === null ||
      (player.role !== "captain" && player.role !== "player")
    )
      continue;
    teams.get(player.teamId)?.members.set(player.osuId, {
      osuId: player.osuId,
      username: player.username,
      captain: player.role === "captain",
      tier: player.role === "captain" ? 0 : player.tier,
    });
  }
  // Replacements establish season participation, without claiming that every
  // occupant of the slot played simultaneously. Preserve the main roster facts.
  for (const replacement of archive.rosterReplacements ?? []) {
    const team = teams.get(replacement.teamId);
    if (!team) continue;
    for (const person of replacement.people) {
      if (person.osuId === null || team.members.has(person.osuId)) continue;
      team.members.set(person.osuId, {
        osuId: person.osuId,
        username: person.username,
        captain: false,
        tier: replacement.tier,
      });
    }
  }
  return [...teams.values()].map((team) => ({
    id: team.id,
    name: team.name,
    members: [...team.members.values()],
  }));
}

async function nativeTeams(slug: string): Promise<LineageTeam[]> {
  const released = (await publishedTeams(slug)).filter(
    (team) => team.finalized && team.members !== null,
  );
  if (!released.length) return [];
  const directory = await frontendPlayers(slug);
  const tiers = new Map(
    directory.rows.map((player) => [player.osuId, player.tier]),
  );
  return released.map((team) => {
    const members = new Map<number, LineageMember>();
    // Preserve published order for missing-Tier fallback; never sort identities.
    // Directory acceptance cannot release a roster. Only the separately
    // published playing membership supplies edges; coaches are never injected.
    for (const person of team.members ?? []) {
      const tier = tiers.get(person.osuId);
      members.set(person.osuId, {
        osuId: person.osuId,
        username: person.username,
        captain: false,
        tier: tier != null && tier > 0 ? tier : null,
      });
    }
    members.set(team.captainId, {
      osuId: team.captainId,
      username: team.captainName,
      captain: true,
      tier: 0,
    });
    return { id: team.id, name: team.name, members: [...members.values()] };
  });
}

/** Request-local only: never persist public roster visibility across requests. */
const publicLineageHistory = cache(async (): Promise<LineageEdition[]> => {
  const editions: LineageEdition[] = [];
  // Nested saved reads may share one transaction connection; keep all reads serial.
  for (const summary of await frontendTournaments()) {
    const base: LineageEdition = {
      slug: summary.slug,
      name: summary.name,
      season: summary.season,
      teams: [],
      unavailable: false,
    };
    if (summary.source.kind === "preview") {
      editions.push(base);
      continue;
    }
    try {
      const edition = await getPublicEdition(summary.slug);
      if (!edition) {
        editions.push({ ...base, unavailable: true });
        continue;
      }
      editions.push({
        ...base,
        teams: edition.archive
          ? archiveTeams(edition.archive)
          : await nativeTeams(summary.slug),
      });
    } catch {
      // Do not retain partial identities or edges after a public read fails.
      editions.push({ ...base, unavailable: true });
    }
  }
  return editions;
});

/** Read all public teams once, sending only compact computed summaries to clients. */
export async function playerLineage(
  osuId: number,
  editionSlugs: readonly string[],
): Promise<PlayerLineageData> {
  let history: LineageEdition[];
  let catalogUnavailable = false;
  try {
    history = [...(await publicLineageHistory())];
  } catch {
    history = [];
    catalogUnavailable = true;
  }
  const requested = [...new Set(editionSlugs)];
  const listed = new Set(history.map((edition) => edition.slug));
  for (const slug of requested) {
    if (listed.has(slug)) continue;
    history.push({
      slug,
      name: slug,
      season: null,
      teams: [],
      unavailable: true,
    });
  }
  const career = buildPlayerLineage(osuId, history);
  return {
    career: catalogUnavailable ? { ...career, unavailable: true } : career,
    byEdition: Object.fromEntries(
      requested.map((slug) => [slug, buildPlayerLineage(osuId, history, slug)]),
    ),
  };
}
