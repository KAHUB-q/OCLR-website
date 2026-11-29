import { describe, expect, it } from "vitest";
import type { MapPlay } from "../../src/lib/player-map-performance-model";
import {
  mapPlayerRelationships,
  summarizePlayerRelationships,
  type PlayerRelationshipEdition,
  type PlayerRelationshipIdentity,
  type PlayerRelationshipRow,
} from "../../src/lib/player-relationships-model";

const identity = (
  osuId: number,
  pp: number | null = null,
): PlayerRelationshipIdentity => ({
  osuId,
  username: `Player ${osuId}`,
  pp,
  ppEstimated: false,
});
const directory = [1, 2, 3, 4, 5].map((id) => identity(id));

function play(
  gameId: number,
  osuId: number,
  teamId: string,
  score = 10000,
): MapPlay {
  return {
    fixtureId: "fixture",
    gameId,
    stage: "final",
    title: "Map",
    slot: "NM1",
    at: null,
    osuId,
    teamId,
    score,
    accuracy: null,
  };
}

function row(
  osuId: number,
  wins: number,
  losses: number,
  times = wins + losses,
  pp: number | null = null,
): PlayerRelationshipRow {
  return { ...identity(osuId, pp), wins, losses, times };
}

function edition(
  opponents: PlayerRelationshipRow[],
  teammates: PlayerRelationshipRow[] = [],
): PlayerRelationshipEdition {
  return {
    editionSlug: "season",
    editionName: "Season",
    opponents,
    teammates,
    unavailable: false,
  };
}

describe("player relationships from reviewed map plays", () => {
  it("counts actual shared maps and team wins rather than roster membership or personal score", () => {
    const plays = [
      play(1, 1, "a", 3000),
      play(1, 2, "a", 30000),
      play(1, 3, "b", 15000),
      play(1, 4, "b", 10000),
      play(2, 1, "a"),
      play(2, 5, "a"),
      play(2, 3, "b", 30000),
      // The target's team played a third map while the target sat out.
      play(3, 2, "a"),
      play(3, 3, "b"),
    ];
    const result = mapPlayerRelationships(plays, 1, directory);
    expect(result.teammates).toEqual([row(2, 1, 0), row(5, 0, 1)]);
    expect(result.opponents).toEqual([row(3, 1, 1), row(4, 1, 0)]);
  });

  it("uses the raw threshold, counts repeated rows once and separates fixtures", () => {
    const own = {
      ...play(1, 1, "a", 999999),
      rawScore: 2000,
      winnerTeamId: "a",
    };
    const bench = { ...play(1, 2, "a", 999999), rawScore: 1999 };
    const otherFixture = [play(1, 1, "a"), play(1, 3, "b")].map((p) => ({
      ...p,
      fixtureId: "other",
    }));
    const result = mapPlayerRelationships(
      [own, own, bench, play(1, 3, "b"), play(1, 3, "b"), ...otherFixture],
      1,
      directory,
    );
    expect(result.teammates).toEqual([]);
    expect(result.opponents).toEqual([row(3, 1, 0, 2)]);
  });

  it("keeps out-of-directory scores for the team result but never exposes their identities", () => {
    const result = mapPlayerRelationships(
      [play(1, 1, "a", 2000), play(1, 99, "a", 100000), play(1, 3, "b", 30000)],
      1,
      directory,
    );
    expect(result.teammates).toEqual([]);
    expect(result.opponents).toEqual([row(3, 1, 0)]);
    expect(
      mapPlayerRelationships(
        [play(1, 99, "a"), play(1, 3, "b")],
        99,
        directory,
      ),
    ).toEqual({ teammates: [], opponents: [] });
  });

  it("can put a transferred player in both groups; ties and unknown results add only times", () => {
    const result = mapPlayerRelationships(
      [
        play(1, 1, "a"),
        play(1, 2, "a"),
        play(1, 3, "b", 20000),
        play(2, 1, "a"),
        play(2, 2, "b"),
        play(3, 1, "a"),
        play(3, 2, "a"),
      ],
      1,
      directory,
    );
    expect(result.teammates).toEqual([row(2, 0, 0, 2)]);
    expect(result.opponents).toEqual([row(2, 0, 0, 1), row(3, 0, 0, 1)]);
  });
});

describe("selected-season relationship summaries", () => {
  it("aggregates by UID before thresholds and top five, excluding 0–0", () => {
    const first = edition([row(2, 2, 0), row(3, 0, 0, 30)], [row(2, 0, 0, 1)]);
    const second = edition([row(2, 0, 2)], [row(2, 0, 0, 2)]);
    expect(
      summarizePlayerRelationships([first]).dominate.map((p) => p.osuId),
    ).toEqual([2]);
    const summary = summarizePlayerRelationships([first, second]);
    expect(summary.dominate).toEqual([]);
    expect(summary.dominatedBy).toEqual([]);
    expect(summary.opponents).toEqual([row(3, 0, 0, 30), row(2, 2, 2)]);
    expect(summary.teammates).toEqual([row(2, 0, 0, 3)]);
    expect(first.opponents[0].wins).toBe(2);
  });

  it("sorts both rivalry directions by margin, wins, pp and stable UID", () => {
    const summary = summarizePlayerRelationships([
      edition([
        row(2, 4, 1, 5, 10000),
        row(3, 5, 2, 7, 100),
        row(4, 2, 0, 2, 99999),
        row(10, 1, 4, 5, 10000),
        row(11, 2, 5, 7, 100),
        row(12, 0, 2, 2, 99999),
        row(14, 2, 5, 7, 200),
        row(13, 2, 5, 7, 200),
        row(15, 3, 5), // Below the 2:1 threshold.
      ]),
    ]);
    expect(summary.dominate.map((p) => p.osuId)).toEqual([3, 2, 4]);
    expect(summary.dominatedBy.map((p) => p.osuId)).toEqual([
      13, 14, 11, 10, 12,
    ]);
  });

  it("keeps all edition candidates until aggregation, then sorts frequent lists by times, pp and UID", () => {
    const first = edition(
      [],
      Array.from({ length: 6 }, (_, i) => row(i + 2, 0, 0, 10, i)),
    );
    const second = edition([], [row(2, 0, 0, 1)]);
    const summary = summarizePlayerRelationships([first, second]);
    expect(summary.teammates.map((p) => p.osuId)).toEqual([2, 7, 6, 5, 4]);
    const tied = summarizePlayerRelationships([
      edition([
        row(4, 1, 0, 1, 10),
        row(3, 1, 0, 1, 10),
        row(2, 1, 0, 1, null),
      ]),
    ]);
    expect(tied.opponents.map((p) => p.osuId)).toEqual([3, 4, 2]);
  });

  it("prefers official metadata over estimates, ignores unavailable inputs and is input-order independent", () => {
    const estimate = {
      ...row(2, 1, 0, 1, 9000),
      username: "Estimate",
      ppEstimated: true,
    };
    const official = { ...row(2, 1, 0, 1, 8000), username: "Official" };
    const a = edition([estimate]);
    const b = edition([official]);
    const unavailable = { ...edition([row(3, 10, 0)]), unavailable: true };
    expect(summarizePlayerRelationships([a, b, unavailable])).toEqual(
      summarizePlayerRelationships([b, a]),
    );
    expect(summarizePlayerRelationships([a, b]).dominate[0]).toEqual({
      ...official,
      times: 2,
      wins: 2,
    });
  });
});
