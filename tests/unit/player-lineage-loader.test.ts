import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LineageEdition } from "../../src/lib/player-lineage-model";

const mocks = vi.hoisted(() => ({
  tournaments: vi.fn(),
  edition: vi.fn(),
  teams: vi.fn(),
  directory: vi.fn(),
  build: vi.fn(),
}));
vi.mock("../../src/lib/frontend-data", () => ({
  frontendTournaments: mocks.tournaments,
  frontendPlayers: mocks.directory,
}));
vi.mock("../../src/lib/content", () => ({
  getPublicEdition: mocks.edition,
}));
vi.mock("../../src/lib/team-reads", () => ({ publishedTeams: mocks.teams }));
vi.mock("../../src/lib/player-lineage-model", () => ({
  buildPlayerLineage: mocks.build,
}));

import { playerLineage } from "../../src/lib/player-lineage";

const summary = (slug: string, season = "1", kind = "database") => ({
  slug,
  name: `Edition ${slug}`,
  season,
  source: { kind },
});
const member = (osuId: number) => ({ osuId, username: `Player ${osuId}` });
const team = (id: string, captainId: number, ids: number[] | null) => ({
  id,
  name: `Team ${id}`,
  captainId,
  captainName: `Captain ${captainId}`,
  finalized: true,
  members: ids?.map(member) ?? null,
  coaches: [],
});
const archivePlayer = (
  osuId: number,
  role: "captain" | "player" | "coach" | "free_agent",
  tier: number | null,
  teamId: string | null = "a",
) => ({ ...member(osuId), role, tier, teamId });
const normalized = () => mocks.build.mock.calls[0][1] as LineageEdition[];

beforeEach(async () => {
  vi.resetAllMocks();
  const actual = await vi.importActual<
    typeof import("../../src/lib/player-lineage-model")
  >("../../src/lib/player-lineage-model");
  mocks.build.mockImplementation(actual.buildPlayerLineage);
  mocks.tournaments.mockResolvedValue([summary("one")]);
  mocks.edition.mockResolvedValue({ archive: null });
  mocks.teams.mockResolvedValue([]);
  mocks.directory.mockResolvedValue({ rows: [] });
});

describe("public player lineage loader", () => {
  it("loads all public seasons and candidate teams beyond subject participation, returning only requested summaries", async () => {
    mocks.tournaments.mockResolvedValue([
      summary("one", "1"),
      summary("two", "2"),
    ]);
    mocks.teams.mockImplementation(async (slug: string) =>
      slug === "one" ? [team("old", 1, [1, 2])] : [team("new", 3, [2, 3])],
    );
    mocks.directory.mockResolvedValue({ rows: [{ osuId: 2, tier: 1 }] });

    const result = await playerLineage(1, ["one", "one"]);

    expect(mocks.edition.mock.calls).toEqual([["one"], ["two"]]);
    expect(mocks.teams.mock.calls).toEqual([["one"], ["two"]]);
    expect(mocks.directory.mock.calls).toEqual([["one"], ["two"]]);
    expect(normalized().map((edition) => edition.slug)).toEqual(["one", "two"]);
    expect(result.career.teams).toContainEqual(
      expect.objectContaining({
        id: "new",
        editionSlug: "two",
        relatedPlayers: 1,
      }),
    );
    expect(Object.keys(result.byEdition)).toEqual(["one"]);
    expect(mocks.build).toHaveBeenCalledTimes(2);
    expect(Object.keys(result)).toEqual(["career", "byEdition"]);
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
  });

  it("preserves public archive Tiers and known replacements, excluding unresolved identities, staff and coaches", async () => {
    mocks.tournaments.mockResolvedValue([
      summary("one", "1", "historical_archive"),
    ]);
    mocks.edition.mockResolvedValue({
      archive: {
        teams: [{ id: "a", name: "Authored team" }],
        players: [
          { ...archivePlayer(3, "player", null), sourceRole: "VICE" },
          archivePlayer(1, "captain", 0),
          archivePlayer(2, "player", 1),
          archivePlayer(4, "coach", null),
          archivePlayer(5, "free_agent", null, null),
        ],
        unresolvedPlayers: [
          {
            id: "unresolved",
            username: "Player 2",
            teamId: "a",
            role: "player",
            tier: 2,
          },
        ],
        staff: [member(6)],
        rosterReplacements: [
          {
            teamId: "a",
            tier: 2,
            people: [member(7), { osuId: null, username: "Unknown" }],
          },
          { teamId: "a", tier: 1, people: [member(2), member(7)] },
        ],
      },
    });

    await playerLineage(1, ["one"]);

    expect(normalized()[0].teams).toEqual([
      {
        id: "a",
        name: "Authored team",
        members: [
          { ...member(3), captain: false, tier: null },
          { ...member(1), captain: true, tier: 0 },
          { ...member(2), captain: false, tier: 1 },
          { ...member(7), captain: false, tier: 2 },
        ],
      },
    ]);
    expect(mocks.teams).not.toHaveBeenCalled();
    expect(mocks.directory).not.toHaveBeenCalled();
  });

  it("uses finalized published members, deduplicates captains and joins only released Tiers", async () => {
    mocks.teams.mockResolvedValue([
      { ...team("released", 1, [3, 1, 2, 2]), coaches: [member(50)] },
      team("hidden", 4, null),
      { ...team("unfinished", 5, [5, 6]), finalized: false },
    ]);
    mocks.directory.mockResolvedValue({
      rows: [
        { ...member(1), tier: 7 },
        { ...member(2), tier: 1 },
        { ...member(4), tier: 0, team: { id: "hidden" } },
        { ...member(50), tier: null, role: "coach" },
        { ...member(90), tier: 2, team: { id: "released" } },
      ],
    });

    await playerLineage(1, ["one"]);

    expect(normalized()[0]).toMatchObject({
      unavailable: false,
      teams: [
        {
          id: "released",
          members: [
            { ...member(3), captain: false, tier: null },
            { osuId: 1, username: "Captain 1", captain: true, tier: 0 },
            { ...member(2), captain: false, tier: 1 },
          ],
        },
      ],
    });
    expect(mocks.directory).toHaveBeenCalledExactlyOnceWith("one");
  });

  it("does not infer membership from an accepted directory or team identity without a roster release", async () => {
    mocks.teams.mockResolvedValue([team("hidden", 1, null)]);
    const result = await playerLineage(1, ["one"]);
    expect(normalized()[0]).toMatchObject({ teams: [], unavailable: false });
    expect(result.career).toMatchObject({ ownTeams: 0, unavailable: false });
    expect(mocks.directory).not.toHaveBeenCalled();
  });

  it("isolates configuration, team and directory errors without retaining partial season rosters", async () => {
    const slugs = ["config-error", "team-error", "directory-error", "good"];
    mocks.tournaments.mockResolvedValue(slugs.map((slug) => summary(slug)));
    mocks.edition.mockImplementation(async (slug: string) => {
      if (slug === "config-error") throw new Error("configuration unavailable");
      return { archive: null };
    });
    mocks.teams.mockImplementation(async (slug: string) => {
      if (slug === "team-error") throw new Error("roster unavailable");
      return [team(slug, 1, [1, 2])];
    });
    mocks.directory.mockImplementation(async (slug: string) => {
      if (slug === "directory-error") throw new Error("directory unavailable");
      return { rows: [] };
    });

    const result = await playerLineage(1, slugs);

    expect(
      normalized().map(({ unavailable, teams }) => [unavailable, teams.length]),
    ).toEqual([
      [true, 0],
      [true, 0],
      [true, 0],
      [false, 1],
    ]);
    expect(result.career.unavailable).toBe(true);
    expect(result.byEdition["config-error"].unavailable).toBe(true);
  });

  it("marks requested missing or withdrawn editions unavailable and preserves catalog failure without participation", async () => {
    mocks.tournaments.mockRejectedValue(new Error("catalog unavailable"));
    const failed = await playerLineage(1, ["one", "two"]);
    expect(failed.career.unavailable).toBe(true);
    expect(
      Object.values(failed.byEdition).every((item) => item.unavailable),
    ).toBe(true);

    expect((await playerLineage(1, [])).career.unavailable).toBe(true);

    mocks.tournaments.mockResolvedValue([summary("one")]);
    mocks.edition.mockResolvedValue(undefined);
    const withdrawn = await playerLineage(1, ["one", "missing"]);
    expect(withdrawn.byEdition.one.unavailable).toBe(true);
    expect(withdrawn.byEdition.missing.unavailable).toBe(true);
    expect(mocks.teams).not.toHaveBeenCalled();
  });

  it("keeps every public adapter read serial for a shared saved-read connection", async () => {
    let active = 0;
    let maximum = 0;
    const read = async <T>(value: T): Promise<T> => {
      active++;
      maximum = Math.max(maximum, active);
      await Promise.resolve();
      active--;
      return value;
    };
    mocks.tournaments.mockImplementation(() =>
      read([summary("one"), summary("two", "2")]),
    );
    mocks.edition.mockImplementation(() => read({ archive: null }));
    mocks.teams.mockImplementation(() => read([team("a", 1, [1, 2])]));
    mocks.directory.mockImplementation(() => read({ rows: [] }));

    const result = await playerLineage(1, ["one"]);

    expect(maximum).toBe(1);
    expect(result.career.unavailable).toBe(false);
    expect(mocks.teams).toHaveBeenCalledTimes(2);
    expect(mocks.directory).toHaveBeenCalledTimes(2);
  });

  it("excludes synthetic preview rosters from competition lineage", async () => {
    mocks.tournaments.mockResolvedValue([summary("preview", "1", "preview")]);
    const result = await playerLineage(1, ["preview"]);
    expect(result.career.ownTeams).toBe(0);
    expect(normalized()[0].teams).toEqual([]);
    expect(mocks.edition).not.toHaveBeenCalled();
    expect(mocks.teams).not.toHaveBeenCalled();
    expect(mocks.directory).not.toHaveBeenCalled();
  });
});
