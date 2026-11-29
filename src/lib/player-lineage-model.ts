import { compareTournamentSeasons } from "./tournament-order";

export type LineageMember = {
  osuId: number;
  username: string;
  captain: boolean;
  tier: number | null;
};
export type LineageTeam = {
  id: string;
  name: string;
  members: LineageMember[];
};
export type LineageEdition = {
  slug: string;
  name: string;
  season: string | null;
  teams: LineageTeam[];
  unavailable: boolean;
};
type Person = Pick<LineageMember, "osuId" | "username">;
export type LineagePartner = Person & { score: number; sharedTeams: number };
export type LineageGroup = {
  members: [Person, Person];
  score: number;
  sharedTeams: number;
};
export type LineageTeamMatch = {
  id: string;
  name: string;
  editionSlug: string;
  editionName: string;
  season: string | null;
  score: number;
  relatedPlayers: number;
  recurringGroups: number;
  core: Person[];
};
export type PlayerLineageSummary = {
  teams: LineageTeamMatch[];
  partners: LineagePartner[];
  /** The viewed player is the third member of each group. */
  groups: LineageGroup[];
  seasons: number;
  ownTeams: number;
  unavailable: boolean;
  undated: boolean;
};
export type PlayerLineageData = {
  career: PlayerLineageSummary;
  byEdition: Record<string, PlayerLineageSummary>;
};

/** Tuning constants describe affinity, not a biological ancestry or probability. */
export const lineageRules = {
  seasonDecay: 0.85,
  captainWeight: 1,
  topTierWeight: 0.9,
  bottomTierWeight: 0.4,
  repeatedPairBonus: 0.5,
  repeatedGroupBonus: 0.5,
} as const;

const seasonNumber = (season: string | null) =>
  season && /^\d+$/.test(season) ? BigInt(season) : null;
const validTier = (tier: number | null) =>
  tier !== null && Number.isSafeInteger(tier) && tier > 0 ? tier : null;
const groupKey = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);
const repetition = (count: number) => 1 - 1 / count;

/** Tiers have already been completed from the published roster order below. */
function roleWeight(member: LineageMember, maximumTier: number) {
  if (member.captain) return lineageRules.captainWeight;
  const tier = validTier(member.tier);
  if (tier === null) return lineageRules.bottomTierWeight;
  return (
    lineageRules.topTierWeight -
    ((tier - 1) / Math.max(1, maximumTier - 1)) *
      (lineageRules.topTierWeight - lineageRules.bottomTierWeight)
  );
}

/**
 * All published teams are candidates, including teams the subject never joined.
 * Only the subject's own rosters are needed to compute their incident graph edges;
 * this is equivalent to building the complete player graph without its O(P²) cost.
 * A selected edition uses its teams as candidates and history through that season.
 */
export function buildPlayerLineage(
  osuId: number,
  editions: readonly LineageEdition[],
  selected: string | null = null,
): PlayerLineageSummary {
  const ordered = [...editions].sort(compareTournamentSeasons);
  const target = selected
    ? ordered.find((edition) => edition.slug === selected)
    : undefined;
  const reference = selected
    ? seasonNumber(target?.season ?? null)
    : (ordered
        .map((edition) => seasonNumber(edition.season))
        .find((s) => s !== null) ?? null);
  const history = ordered.filter((edition) => {
    if (!selected) return true;
    if (!target) return false;
    const season = seasonNumber(edition.season);
    return reference !== null && season !== null
      ? season <= reference
      : edition.slug === selected;
  });
  const summary: PlayerLineageSummary = {
    teams: [],
    partners: [],
    groups: [],
    seasons: 0,
    ownTeams: 0,
    unavailable: history.some((edition) => edition.unavailable),
    undated: false,
  };
  const pairs = new Map<number, LineagePartner>();
  const groups = new Map<string, LineageGroup>();
  const teams: {
    edition: LineageEdition;
    team: LineageTeam;
    weights: Map<number, number>;
  }[] = [];
  const ownSeasons = new Set<string>();
  const seenTeams = new Set<string>();

  for (const edition of history) {
    if (edition.unavailable) continue;
    // Normalize the same deduplicated evidence used below; discarded duplicate
    // metadata must not change every legitimate member's season Tier weight.
    const cleanTeams = edition.teams.flatMap((source) => {
      const key = JSON.stringify([edition.slug, source.id]);
      if (seenTeams.has(key)) return [];
      seenTeams.add(key);
      let position = 0;
      const members = [
        ...new Map(source.members.map((m) => [m.osuId, m])).values(),
      ].map((member) => {
        if (member.captain) return member;
        position++;
        // Explicit roster-order fallback: skip the captain, keep authoritative
        // ranks, and use T1, T2, … for otherwise undefined playing members.
        return { ...member, tier: validTier(member.tier) ?? position };
      });
      return [{ ...source, members }];
    });
    let maximumTier = 1;
    for (const team of cleanTeams)
      for (const member of team.members)
        if (!member.captain)
          maximumTier = Math.max(maximumTier, validTier(member.tier) ?? 1);
    const season = seasonNumber(edition.season);
    const age = reference !== null && season !== null ? reference - season : 0n;
    const decay = lineageRules.seasonDecay ** Number(age > 1024n ? 1024n : age);
    for (const team of cleanTeams) {
      const weights = new Map(
        team.members.map((member) => [
          member.osuId,
          roleWeight(member, maximumTier),
        ]),
      );
      teams.push({ edition, team, weights });
      const ownWeight = weights.get(osuId);
      if (ownWeight === undefined) continue;
      ownSeasons.add(edition.slug);
      summary.ownTeams++;
      if (season === null) summary.undated = true;
      const others = team.members.filter((member) => member.osuId !== osuId);
      for (const other of others) {
        const previous = pairs.get(other.osuId);
        pairs.set(other.osuId, {
          osuId: other.osuId,
          // Ordered newest first; retain the latest published identity.
          username: previous?.username ?? other.username,
          score:
            (previous?.score ?? 0) +
            decay * ownWeight * weights.get(other.osuId)!,
          sharedTeams: (previous?.sharedTeams ?? 0) + 1,
        });
      }
      for (let i = 0; i < others.length; i++) {
        for (let j = i + 1; j < others.length; j++) {
          const members = [others[i], others[j]].sort(
            (a, b) => a.osuId - b.osuId,
          );
          const key = groupKey(members[0].osuId, members[1].osuId);
          const previous = groups.get(key);
          groups.set(key, {
            members: previous?.members ?? [
              { osuId: members[0].osuId, username: members[0].username },
              { osuId: members[1].osuId, username: members[1].username },
            ],
            sharedTeams: (previous?.sharedTeams ?? 0) + 1,
            score:
              (previous?.score ?? 0) +
              decay *
                ownWeight *
                weights.get(members[0].osuId)! *
                weights.get(members[1].osuId)!,
          });
        }
      }
    }
  }
  summary.seasons = ownSeasons.size;
  for (const pair of pairs.values()) {
    pair.score *=
      1 + lineageRules.repeatedPairBonus * repetition(pair.sharedTeams);
  }
  const recurring = [...groups.values()].filter(
    (group) => group.sharedTeams >= 2,
  );
  for (const { edition, team, weights } of teams) {
    if (selected && edition.slug !== selected) continue;
    const others = team.members.filter((member) => member.osuId !== osuId);
    const weight = others.reduce(
      (sum, member) => sum + weights.get(member.osuId)!,
      0,
    );
    if (!weight) continue;
    const related = others.flatMap((member) => {
      const pair = pairs.get(member.osuId);
      return pair
        ? [{ ...pair, contribution: pair.score * weights.get(member.osuId)! }]
        : [];
    });
    if (!related.length) continue;
    // Weighted means prevent large rosters / many possible triples winning by size alone.
    const pairScore =
      related.reduce((sum, member) => sum + member.contribution, 0) / weight;
    const coreGroups = recurring.filter((group) =>
      group.members.every((member) => weights.has(member.osuId)),
    );
    let groupWeight = 0;
    for (let i = 0; i < others.length; i++)
      for (let j = i + 1; j < others.length; j++)
        groupWeight +=
          weights.get(others[i].osuId)! * weights.get(others[j].osuId)!;
    const groupScore = groupWeight
      ? coreGroups.reduce(
          (sum, group) =>
            sum +
            group.score *
              repetition(group.sharedTeams) *
              weights.get(group.members[0].osuId)! *
              weights.get(group.members[1].osuId)!,
          0,
        ) / groupWeight
      : 0;
    summary.teams.push({
      id: team.id,
      name: team.name,
      editionSlug: edition.slug,
      editionName: edition.name,
      season: edition.season,
      score: pairScore + lineageRules.repeatedGroupBonus * groupScore,
      relatedPlayers: related.length,
      recurringGroups: coreGroups.length,
      core: related
        .sort((a, b) => b.contribution - a.contribution || a.osuId - b.osuId)
        .slice(0, 3)
        .map(({ osuId, username }) => ({ osuId, username })),
    });
  }
  summary.teams = summary.teams
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.editionSlug.localeCompare(b.editionSlug, "en") ||
        a.id.localeCompare(b.id, "en"),
    )
    .slice(0, 5);
  summary.partners = [...pairs.values()]
    .sort(
      (a, b) =>
        b.score - a.score || b.sharedTeams - a.sharedTeams || a.osuId - b.osuId,
    )
    .slice(0, 5);
  summary.groups = recurring
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.sharedTeams - a.sharedTeams ||
        a.members[0].osuId - b.members[0].osuId ||
        a.members[1].osuId - b.members[1].osuId,
    )
    .slice(0, 3);
  return summary;
}
