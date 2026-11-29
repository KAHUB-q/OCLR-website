import { describe, expect, it } from "vitest";
import {
  buildPlayerLineage,
  type LineageEdition,
  type LineageMember,
  type LineageTeam,
} from "../../src/lib/player-lineage-model";

const member = (
  osuId: number,
  tier: number | null = 1,
  captain = false,
): LineageMember => ({ osuId, username: `Player ${osuId}`, captain, tier });
const subject = () => member(1, null, true);
const team = (id: string, ...members: LineageMember[]): LineageTeam => ({
  id,
  name: `Team ${id}`,
  members,
});
const edition = (
  slug: string,
  season: string | null,
  teams: LineageTeam[],
  unavailable = false,
): LineageEdition => ({
  slug,
  name: `Edition ${slug}`,
  season,
  teams,
  unavailable,
});

// These fixtures contain published roster membership only: no maps, scores or DB.
describe("player lineage from historical rosters", () => {
  it("counts co-membership without requiring a shared map or a match appearance", () => {
    const result = buildPlayerLineage(1, [
      edition("one", "1", [
        team("own", subject(), member(2), member(3)),
        team("unrelated", member(4), member(5)),
      ]),
    ]);

    expect(result.ownTeams).toBe(1);
    expect(result.seasons).toBe(1);
    expect(result.partners.map((p) => p.osuId)).toEqual([2, 3]);
    expect(result.partners.every((p) => p.sharedTeams === 1)).toBe(true);
    expect(result.partners[0].score).toBeCloseTo(0.9);
    expect(result.teams.map((t) => t.id)).toEqual(["own"]);
    expect(result.groups).toEqual([]);
  });

  it("requires two distinct teams for a subject-plus-two-teammate trio", () => {
    const first = team("first", subject(), member(2), member(3));
    const once = buildPlayerLineage(1, [edition("one", "1", [first, first])]);
    expect(once.groups).toEqual([]);
    expect(once.partners[0].sharedTeams).toBe(1);

    const repeated = buildPlayerLineage(1, [
      edition("one", "1", [
        first,
        team("second", member(3), subject(), member(2)),
      ]),
    ]);
    expect(repeated.groups).toHaveLength(1);
    expect(repeated.groups[0].members.map((p) => p.osuId)).toEqual([2, 3]);
    expect(repeated.groups[0].sharedTeams).toBe(2);
    expect(repeated.groups[0].score).toBeCloseTo(2 * 0.9 * 0.9);
    expect(repeated.partners[0].score).toBeCloseTo(2 * 0.9 * 1.25);
    expect(repeated.teams[0].recurringGroups).toBe(1);
    expect(repeated.teams[0].score).toBeCloseTo(2.25 + 0.5 * 1.62 * 0.5);
  });

  it("keeps repeated-pair reinforcement below its 1.5 multiplier ceiling", () => {
    const count = 6;
    const result = buildPlayerLineage(1, [
      edition(
        "one",
        "1",
        Array.from({ length: count }, (_, index) =>
          team(`roster-${index}`, subject(), member(2)),
        ),
      ),
    ]);
    const partner = result.partners[0];
    const base = count * 0.9;
    expect(partner.sharedTeams).toBe(count);
    expect(partner.score).toBeCloseTo(base * (1 + 0.5 * (1 - 1 / count)));
    expect(partner.score).toBeGreaterThan(base);
    expect(partner.score).toBeLessThan(base * 1.5);
  });

  it("gives captains and Tier 1 more weight and normalizes ranks within each edition", () => {
    const ranks = buildPlayerLineage(1, [
      edition("five-tiers", "1", [
        team(
          "own",
          subject(),
          member(2, 0, true),
          member(3, 1),
          member(4, 3),
          member(5, 5),
        ),
      ]),
    ]);
    expect(ranks.partners.map((p) => p.osuId)).toEqual([2, 3, 4, 5]);
    for (const [id, weight] of [
      [2, 1],
      [3, 0.9],
      [4, 0.65],
      [5, 0.4],
    ] as const) {
      expect(ranks.partners.find((p) => p.osuId === id)?.score).toBeCloseTo(
        weight,
      );
    }

    const nineTiers = buildPlayerLineage(1, [
      edition("nine-tiers", "1", [
        team("own", subject(), member(5, 5)),
        team("other", member(9, 9)),
      ]),
    ]);
    expect(nineTiers.partners[0].score).toBeCloseTo(0.65);
    const ordinarySubject = buildPlayerLineage(1, [
      edition("one", "1", [team("own", member(1), member(2))]),
    ]);
    expect(ordinarySubject.partners[0].score).toBeCloseTo(0.9 * 0.9);
  });

  it("assigns missing or invalid tiers by noncaptain roster order", () => {
    const result = buildPlayerLineage(1, [
      edition("one", "1", [
        team(
          "own",
          subject(),
          member(2, null),
          member(3, 0),
          member(4, -1),
          member(5, 1.5),
        ),
      ]),
    ]);
    expect(result.partners.map((p) => p.osuId)).toEqual([2, 3, 4, 5]);
    for (const [index, partner] of result.partners.entries()) {
      expect(partner.score).toBeCloseTo(0.9 - (index / 3) * 0.5);
    }
  });

  it("skips a captain in the middle and preserves authoritative tiers when filling gaps", () => {
    const result = buildPlayerLineage(1, [
      edition("one", "1", [
        team(
          "own",
          member(2, null),
          subject(),
          member(3, 4),
          member(4, null),
          member(5, null),
        ),
      ]),
    ]);
    // Noncaptain positions are T1, T2, T3, T4; the known T4 overrides T2.
    const score = (id: number) =>
      result.partners.find((p) => p.osuId === id)!.score;
    expect(score(2)).toBeCloseTo(0.9);
    expect(score(3)).toBeCloseTo(0.4);
    expect(score(4)).toBeCloseTo(0.9 - (2 / 3) * 0.5);
    expect(score(5)).toBeCloseTo(0.4);
    expect(result.partners.some((p) => p.osuId === 1)).toBe(false);
  });

  it("decays by the numeric stored season gap, not input order or edition count", () => {
    const result = buildPlayerLineage(
      1,
      [
        edition("old-title-s999", "2", [team("own", subject(), member(2))]),
        edition("new-title-s1", "10", []),
      ],
      "new-title-s1",
    );
    expect(result.partners[0].score).toBeCloseTo(0.9 * 0.85 ** 8);
    expect(result.ownTeams).toBe(1);
    expect(result.undated).toBe(false);
  });

  it("uses history through the selected numeric season and only that edition's candidates", () => {
    const result = buildPlayerLineage(
      1,
      [
        edition("future", "3", [team("future", subject(), member(99))]),
        edition("future-unavailable", "4", [], true),
        edition("old", "1", [team("old", subject(), member(2))]),
        edition("selected", "2", [team("destination", member(2))]),
        edition("same-season", "2", [team("same", subject(), member(3))]),
        edition("s999", null, [team("undated", subject(), member(88))], true),
      ],
      "selected",
    );

    expect(result.partners.map((p) => p.osuId)).toEqual([3, 2]);
    expect(result.partners.find((p) => p.osuId === 2)?.score).toBeCloseTo(
      0.9 * 0.85,
    );
    expect(result.teams.map((t) => [t.editionSlug, t.id])).toEqual([
      ["selected", "destination"],
    ]);
    expect(result.ownTeams).toBe(2);
    expect(result.seasons).toBe(2);
    expect(result.unavailable).toBe(false);
    expect(result.undated).toBe(false);
  });

  it("restricts an unknown selected season to its exact edition without parsing its title", () => {
    const result = buildPlayerLineage(
      1,
      [
        edition("numeric", "10", [team("numeric", subject(), member(3))]),
        edition("s999", null, [team("selected", subject(), member(2))]),
        edition("other-undated", "unknown", [
          team("other", subject(), member(4)),
        ]),
      ],
      "s999",
    );

    expect(result.partners.map((p) => p.osuId)).toEqual([2]);
    expect(result.partners[0].score).toBeCloseTo(0.9);
    expect(result.teams.map((t) => t.id)).toEqual(["selected"]);
    expect(result.ownTeams).toBe(1);
    expect(result.undated).toBe(true);
  });

  it("recommends a team the subject never joined through former teammates and their recurring trio", () => {
    const result = buildPlayerLineage(
      1,
      [
        edition("one", "1", [team("old", subject(), member(2), member(3))]),
        edition("two", "2", [team("later", subject(), member(2), member(3))]),
        edition("three", "3", [
          team("destination", member(2), member(3)),
          team("strangers", member(8), member(9)),
          team("subject-alone", subject()),
        ]),
      ],
      "three",
    );

    expect(result.teams).toHaveLength(1);
    expect(result.teams[0]).toMatchObject({
      id: "destination",
      relatedPlayers: 2,
      recurringGroups: 1,
    });
    expect(result.teams[0].score).toBeGreaterThan(0);
    expect(result.teams[0].core.map((p) => p.osuId)).toEqual([2, 3]);
    expect(result.groups[0].sharedTeams).toBe(2);
    expect(result.partners.some((p) => p.osuId === 1)).toBe(false);
  });

  it("never uses the subject alone as evidence of affinity", () => {
    const result = buildPlayerLineage(1, [
      edition("one", "1", [
        team("solo", subject()),
        team("strangers", member(2)),
      ]),
    ]);
    expect(result.ownTeams).toBe(1);
    expect(result.teams).toEqual([]);
    expect(result.partners).toEqual([]);
    expect(result.groups).toEqual([]);
  });

  it("uses a weighted candidate mean so a larger roster does not win by size alone", () => {
    const result = buildPlayerLineage(
      1,
      [
        edition("one", "1", [team("history", subject(), member(2), member(3))]),
        edition("two", "2", [
          team("small", member(2)),
          team("balanced", member(2), member(3)),
          team("diluted", member(2), member(3), member(8), member(9)),
        ]),
      ],
      "two",
    );
    const score = (id: string) => result.teams.find((t) => t.id === id)!.score;
    expect(score("balanced")).toBeCloseTo(score("small"));
    expect(score("diluted")).toBeCloseTo(score("small") / 2);
    expect(result.teams.every((t) => t.recurringGroups === 0)).toBe(true);
  });

  it("returns deterministic top five teams/partners and top three recurring trios", () => {
    const roster = [subject(), ...[7, 6, 5, 4, 3, 2].map((id) => member(id))];
    const history = edition("one", "1", [
      team("first", ...roster),
      team("second", ...roster),
    ]);
    const candidates = edition(
      "two",
      "2",
      ["f", "e", "d", "c", "b", "a"].map((id) => team(id, member(2))),
    );
    const result = buildPlayerLineage(1, [candidates, history], "two");

    expect(result.teams.map((t) => t.id)).toEqual(["a", "b", "c", "d", "e"]);
    expect(result.partners.map((p) => p.osuId)).toEqual([2, 3, 4, 5, 6]);
    expect(result.groups.map((g) => g.members.map((p) => p.osuId))).toEqual([
      [2, 3],
      [2, 4],
      [2, 5],
    ]);
    expect(
      buildPlayerLineage(
        1,
        [history, { ...candidates, teams: [...candidates.teams].reverse() }],
        "two",
      ),
    ).toEqual(result);
  });

  it("deduplicates teams and members without manufacturing recurrence", () => {
    const clean = edition("one", "1", [
      team("own", subject(), member(2), member(3)),
    ]);
    const duplicatedTeam = team(
      "own",
      subject(),
      member(2),
      member(2),
      member(3),
    );
    const duplicated = edition("one", "1", [duplicatedTeam, duplicatedTeam]);
    expect(buildPlayerLineage(1, [duplicated, duplicated])).toEqual(
      buildPlayerLineage(1, [clean]),
    );
  });

  it("does not let discarded duplicate metadata change the edition's tier range", () => {
    const clean = edition("one", "1", [
      team("own", subject(), member(2, 3), member(3, 5)),
    ]);
    const duplicateMember = edition("one", "1", [
      team("own", subject(), member(2, 3), member(3, 99), member(3, 5)),
    ]);
    const duplicateTeam = edition("one", "1", [
      ...clean.teams,
      team("own", subject(), member(2, 99)),
    ]);
    const expected = buildPlayerLineage(1, [clean]);
    expect(buildPlayerLineage(1, [duplicateMember])).toEqual(expected);
    expect(buildPlayerLineage(1, [duplicateTeam])).toEqual(expected);
  });

  it("marks unavailable history, skips its rosters and handles missing selections", () => {
    const history = [
      edition("one", "1", [team("own", subject(), member(2))]),
      edition("two", "2", [team("hidden", subject(), member(99))], true),
    ];
    const career = buildPlayerLineage(1, history);
    expect(career.unavailable).toBe(true);
    expect(career.ownTeams).toBe(1);
    expect(career.partners.map((p) => p.osuId)).toEqual([2]);
    const selected = buildPlayerLineage(1, history, "two");
    expect(selected.unavailable).toBe(true);
    expect(selected.teams).toEqual([]);
    const empty = {
      teams: [],
      partners: [],
      groups: [],
      seasons: 0,
      ownTeams: 0,
      unavailable: false,
      undated: false,
    };
    expect(buildPlayerLineage(1, [])).toEqual(empty);
    expect(buildPlayerLineage(1, history, "missing")).toEqual(empty);
  });
});
