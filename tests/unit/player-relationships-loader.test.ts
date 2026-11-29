import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MapPlay } from "../../src/lib/player-map-performance-model";
import type { PublishedPlayer } from "../../src/lib/players";

const mocks = vi.hoisted(() => ({
  remote: vi.fn(),
  plays: vi.fn(),
  directory: vi.fn(),
  statistics: vi.fn(),
  derived: vi.fn(),
  db: vi.fn(),
}));
vi.mock("@/db", () => ({ db: mocks.db }));
vi.mock("../../src/lib/data-source", () => ({ remoteMode: mocks.remote }));
vi.mock("../../src/lib/frontend-data", () => ({
  frontendPlayers: mocks.directory,
}));
vi.mock("../../src/lib/player-map-performance", () => ({
  publicSeasonMapPlays: mocks.plays,
}));
vi.mock("../../src/lib/osu-profiles", () => ({
  cachedDirectoryStatistics: mocks.statistics,
}));
vi.mock("../../src/lib/player-best-scores", () => ({
  readDerivedPlayerPp: mocks.derived,
}));

import { playerRelationships } from "../../src/lib/player-relationships";

const participation = (editionSlug = "season"): PublishedPlayer =>
  ({
    osuId: 1,
    username: "Subject",
    editionSlug,
    editionName: editionSlug,
  }) as PublishedPlayer;
const person = (osuId: number, pp: number | null = null) => ({
  osuId,
  username: `Player ${osuId}`,
  statistics: { pp },
});
const plays: MapPlay[] = [1, 2, 3].map((osuId) => ({
  fixtureId: "fixture",
  gameId: 1,
  stage: "final",
  slot: "NM1",
  title: "Map",
  at: null,
  osuId,
  teamId: osuId === 1 ? "a" : "b",
  winnerTeamId: "a",
  score: 10000,
  accuracy: null,
}));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("DATABASE_URL", "postgres://unused-test-fixture");
  mocks.remote.mockReturnValue(false);
  mocks.plays.mockResolvedValue(plays);
  mocks.directory.mockResolvedValue({ rows: [person(1), person(2)] });
  mocks.statistics.mockResolvedValue({ statistics: new Map() });
  mocks.derived.mockResolvedValue(new Map());
  mocks.db.mockReturnValue({
    transaction: async (read: () => Promise<unknown>) => read(),
  });
});
afterEach(() => vi.unstubAllEnvs());

describe("public player relationship loader", () => {
  it("uses only the public directory and keeps remote reads entirely out of the local DB", async () => {
    mocks.remote.mockReturnValue(true);
    mocks.directory.mockResolvedValue({ rows: [person(1), person(2, 5000)] });
    const result = await playerRelationships([participation()]);
    expect(result[0].opponents).toEqual([
      {
        osuId: 2,
        username: "Player 2",
        pp: 5000,
        ppEstimated: false,
        times: 1,
        wins: 1,
        losses: 0,
      },
    ]);
    expect(mocks.db).not.toHaveBeenCalled();
    expect(mocks.statistics).not.toHaveBeenCalled();
    expect(mocks.derived).not.toHaveBeenCalled();
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
  });

  it("batches saved pp and BP estimates once across editions, after public identity filtering", async () => {
    mocks.statistics.mockResolvedValue({
      statistics: new Map([[2, { pp: 0 }]]),
    });
    mocks.derived.mockResolvedValue(new Map([[2, 4200]]));
    const result = await playerRelationships([
      participation("one"),
      participation("two"),
    ]);
    expect(mocks.statistics).toHaveBeenCalledExactlyOnceWith([2]);
    expect(mocks.derived).toHaveBeenCalledExactlyOnceWith([2]);
    expect(result.map((edition) => edition.opponents[0])).toEqual([
      expect.objectContaining({ osuId: 2, pp: 4200, ppEstimated: true }),
      expect.objectContaining({ osuId: 2, pp: 4200, ppEstimated: true }),
    ]);
  });

  it("preserves positive official pp and supports current cache pp for historical directory rows", async () => {
    mocks.statistics.mockResolvedValue({
      statistics: new Map([[2, { pp: 6100 }]]),
    });
    const result = await playerRelationships([participation()]);
    expect(result[0].opponents[0]).toMatchObject({
      pp: 6100,
      ppEstimated: false,
    });
    expect(mocks.derived).not.toHaveBeenCalled();
  });

  it("keeps missing remote map data unavailable and reviewed empty data available", async () => {
    mocks.plays.mockResolvedValueOnce(null).mockResolvedValueOnce([]);
    const result = await playerRelationships([
      participation("missing"),
      participation("empty"),
    ]);
    expect(result.map((edition) => edition.unavailable)).toEqual([true, false]);
    expect(mocks.directory).not.toHaveBeenCalled();
    expect(mocks.db).not.toHaveBeenCalled();
  });

  it("does not expose partial rows after a directory error or when the subject is no longer public", async () => {
    mocks.directory
      .mockRejectedValueOnce(new Error("withdrawn"))
      .mockResolvedValueOnce({ rows: [person(2)] });
    const result = await playerRelationships([
      participation("withdrawn"),
      participation("unlisted"),
    ]);
    expect(result[0]).toMatchObject({
      unavailable: true,
      teammates: [],
      opponents: [],
    });
    expect(result[1]).toMatchObject({ teammates: [], opponents: [] });
    expect(mocks.db).not.toHaveBeenCalled();
  });

  it("optional saved cache failures retain relationship counts with unknown pp", async () => {
    mocks.statistics.mockRejectedValue(new Error("cache unavailable"));
    mocks.derived.mockRejectedValue(new Error("BP unavailable"));
    const result = await playerRelationships([participation()]);
    expect(result[0]).toMatchObject({
      unavailable: false,
      opponents: [expect.objectContaining({ osuId: 2, times: 1, pp: null })],
    });
  });
});
