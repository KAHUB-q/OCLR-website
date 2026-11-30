import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { closeDb, db } from "../../src/db";
import {
  captains,
  captainStrategyPlans,
  fixtures,
  memberships,
  mappoolEntries,
  mappools,
  playerWorkspaceEvents,
  teams,
  tournamentRounds,
  tournamentStages,
  users,
} from "../../src/db/schema";
import {
  captainStrategyWorkspace,
  saveCaptainStrategy,
} from "../../src/lib/captain-strategy";
import { withReadChannel } from "../../src/lib/read-channel";
import { assertTestDatabase } from "../database";
import { edition } from "../fixtures/edition";
import { seedEditions } from "../fixtures/editions";

const url = process.env.TEST_DATABASE_URL;
const slug = edition.slug;
const [captain, rival, other, player] = [1, 2, 3, 4].map((n) => ({
  osuId: 1650000 + n,
  username: `Synthetic Strategy ${n}`,
}));
const metadata = {
  artist: "Artist",
  title: "Song",
  mapper: "Mapper",
  difficulty: "Expert",
  setId: 1,
  stars: 5,
  bpm: 180,
  duration: 120,
};

async function seedStrategy() {
  await db().execute(sql`TRUNCATE edition_state, users CASCADE`);
  await seedEditions([edition, { ...edition, slug: "second-test" }]);
  await db().insert(users).values([captain, rival, other, player]);
  const leaders = [captain, rival, other];
  await db()
    .insert(captains)
    .values(
      leaders.map((u, i) => ({
        editionSlug: slug,
        userId: u.osuId,
        position: i + 1,
        published: true,
      })),
    );
  const [own, opponent, third] = await db()
    .insert(teams)
    .values(
      leaders.map((u) => ({
        editionSlug: slug,
        captainId: u.osuId,
        name: u.username,
        identityPublished: true,
        rosterPublished: true,
        finalizedAt: new Date(),
      })),
    )
    .returning();
  await db()
    .insert(memberships)
    .values(
      [own, opponent, third]
        .map((t) => ({
          editionSlug: slug,
          teamId: t.id,
          userId: t.captainId,
          origin: "captain",
        }))
        .concat({
          editionSlug: slug,
          teamId: own.id,
          userId: player.osuId,
          origin: "draft",
        }),
    );
  const [stage] = await db()
    .insert(tournamentStages)
    .values({ editionSlug: slug, kind: "group" })
    .returning();
  const [round] = await db()
    .insert(tournamentRounds)
    .values({
      editionSlug: slug,
      stageId: stage.id,
      name: "Group stage",
      position: 1,
    })
    .returning();
  const editions = { editionSlug: slug, roundId: round.id };
  const [pool, alternative, hidden] = await db()
    .insert(mappools)
    .values([
      { ...editions, name: "Official", publishedAt: new Date("2026-11-01Z") },
      { ...editions, name: "Second", publishedAt: new Date("2026-11-02Z") },
      { ...editions, name: "Unpublished" },
    ])
    .returning();
  const [entry, otherEntry] = await db()
    .insert(mappoolEntries)
    .values([
      {
        poolId: pool.id,
        category: "HR",
        position: 1,
        beatmapId: 123,
        metadata,
      },
      {
        poolId: alternative.id,
        category: "FM",
        position: 1,
        beatmapId: 456,
        metadata,
      },
      {
        poolId: pool.id,
        category: "NM",
        position: 1,
        beatmapId: 789,
        metadata,
      },
    ])
    .returning();
  const match = {
    ...editions,
    homeTeamId: own.id,
    awayTeamId: opponent.id,
    publishedAt: new Date(),
    mappoolId: pool.id,
    timeZone: "Asia/Taipei",
  };
  const [fixture, rematch, unrelated, secret] = await db()
    .insert(fixtures)
    .values([
      { ...match, label: "First", position: 1, status: "ended" },
      { ...match, label: "Second", position: 2 },
      { ...match, label: "Other", position: 3, homeTeamId: third.id },
      { ...match, label: "Unpublished", position: 4, publishedAt: null },
    ])
    .returning();
  return {
    own,
    opponent,
    third,
    fixture,
    rematch,
    unrelated,
    secret,
    pool,
    hidden,
    alternative,
    entry,
    otherEntry,
  };
}

describe.skipIf(!url)("private captain Ban/Pick strategies", () => {
  let setup: Awaited<ReturnType<typeof seedStrategy>>;
  beforeAll(() => {
    assertTestDatabase(url);
    vi.stubEnv("DATABASE_URL", url!);
    vi.stubEnv("ADMIN_OSU_IDS", String(player.osuId));
  });
  beforeEach(async () => {
    setup = await seedStrategy();
  });
  afterAll(async () => {
    await closeDb();
    vi.unstubAllEnvs();
  });
  const input = () => ({
    fixtureId: setup.fixture.id,
    opponentId: setup.opponent.id,
    poolId: setup.pool.id,
    poolVersion: 0,
    expectedVersion: 0,
    requestKey: randomUUID(),
    notes: "Against this opponent",
    maps: [
      { entryId: setup.entry.id, action: "ban", note: "Their strongest HR" },
    ],
  });
  const open = () =>
    captainStrategyWorkspace(captain, slug, { fixtureId: setup.fixture.id });

  it("uses the confirmed schedule and linked published pool with captain-only access", async () => {
    const read = await captainStrategyWorkspace(captain, slug);
    expect(read.fixtureId).toBe(setup.rematch.id);
    expect(read.fixtures.map((f) => f.id)).toEqual([
      setup.fixture.id,
      setup.rematch.id,
    ]);
    expect(read.poolId).toBe(setup.pool.id);
    expect(read.pools.map((p) => p.id)).toEqual([
      setup.alternative.id,
      setup.pool.id,
    ]);
    expect(read.entries.map((e) => e.category)).toEqual(["NM", "HR"]);
    for (const selection of [
      { fixtureId: setup.unrelated.id },
      { fixtureId: setup.secret.id },
      { poolId: setup.hidden.id },
    ])
      await expect(
        captainStrategyWorkspace(captain, slug, selection),
      ).rejects.toMatchObject({ status: 404 });
    await expect(
      captainStrategyWorkspace(captain, "second-test"),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      saveCaptainStrategy(player, slug, input()),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      withReadChannel(() => captainStrategyWorkspace(captain, slug)),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      withReadChannel(() => saveCaptainStrategy(captain, slug, input())),
    ).rejects.toMatchObject({ status: 403 });
    await db()
      .update(teams)
      .set({ identityPublished: false })
      .where(eq(teams.id, setup.opponent.id));
    expect(
      (await captainStrategyWorkspace(captain, slug)).fixtures,
    ).toHaveLength(0);
    await db()
      .update(captains)
      .set({ published: false })
      .where(eq(captains.userId, captain.osuId));
    await expect(captainStrategyWorkspace(captain, slug)).rejects.toMatchObject(
      { status: 403 },
    );
  });

  it("isolates teams, rematches, selected pools and fixture reassignments", async () => {
    const command = input();
    await saveCaptainStrategy(captain, slug, command);
    expect((await open()).plan).toEqual({
      version: 1,
      notes: command.notes,
      maps: command.maps,
    });
    const vacant = { version: 0, notes: "", maps: [] };
    expect(
      (
        await captainStrategyWorkspace(rival, slug, {
          fixtureId: setup.fixture.id,
        })
      ).plan,
    ).toEqual(vacant);
    expect(
      (
        await captainStrategyWorkspace(captain, slug, {
          fixtureId: setup.rematch.id,
        })
      ).plan,
    ).toEqual(vacant);
    expect(
      (
        await captainStrategyWorkspace(captain, slug, {
          fixtureId: setup.fixture.id,
          poolId: setup.alternative.id,
        })
      ).plan,
    ).toEqual(vacant);
    await expect(
      saveCaptainStrategy(captain, slug, {
        ...input(),
        expectedVersion: 1,
        maps: [{ entryId: setup.otherEntry.id, note: "", action: "pick" }],
      }),
    ).rejects.toMatchObject({ status: 404 });
    await db()
      .update(fixtures)
      .set({ awayTeamId: setup.third.id })
      .where(eq(fixtures.id, setup.fixture.id));
    expect((await open()).plan).toEqual(vacant);
    await expect(
      saveCaptainStrategy(captain, slug, command),
    ).rejects.toMatchObject({ status: 409 });
    await saveCaptainStrategy(captain, slug, {
      ...input(),
      opponentId: setup.third.id,
      notes: "Different opponent",
    });
    await db()
      .update(fixtures)
      .set({ awayTeamId: setup.opponent.id })
      .where(eq(fixtures.id, setup.fixture.id));
    expect((await open()).plan.notes).toBe(command.notes);
    await db()
      .update(mappoolEntries)
      .set({ beatmapId: 444 })
      .where(eq(mappoolEntries.id, setup.entry.id));
    await db()
      .update(mappools)
      .set({ version: 1 })
      .where(eq(mappools.id, setup.pool.id));
    expect((await open()).plan.maps).toEqual([]);
    await expect(
      saveCaptainStrategy(captain, slug, { ...input(), expectedVersion: 1 }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("serializes concurrent edits, replays receipts, and clears choices atomically", async () => {
    const command = input();
    const competing = { ...input(), notes: "Other tab" };
    const saves = await Promise.allSettled(
      [command, competing].map((c) => saveCaptainStrategy(captain, slug, c)),
    );
    expect(saves.filter((s) => s.status === "fulfilled")).toHaveLength(1);
    expect(saves.filter((s) => s.status === "rejected")[0].reason.status).toBe(
      409,
    );
    const winner = saves[0].status === "fulfilled" ? command : competing;
    await expect(saveCaptainStrategy(captain, slug, winner)).resolves.toEqual({
      saved: true,
      version: 1,
    });
    await expect(
      saveCaptainStrategy(captain, slug, { ...winner, notes: "Repurpose key" }),
    ).rejects.toMatchObject({ status: 409 });
    expect(await db().select().from(playerWorkspaceEvents)).toHaveLength(1);
    expect(await db().select().from(captainStrategyPlans)).toHaveLength(1);
    const cleared = { ...input(), expectedVersion: 1, notes: "", maps: [] };
    await saveCaptainStrategy(captain, slug, cleared);
    expect(await saveCaptainStrategy(captain, slug, winner)).toEqual({
      saved: true,
      version: 1,
    });
    expect((await open()).plan).toEqual({ version: 2, notes: "", maps: [] });
    await seedEditions([{ ...edition, status: "completed" }]);
    expect((await open()).readOnly).toBe(true);
    await expect(
      saveCaptainStrategy(captain, slug, { ...input(), expectedVersion: 2 }),
    ).rejects.toMatchObject({ status: 409 });
    await seedEditions([{ ...edition, published: false }]);
    await expect(open()).rejects.toMatchObject({ status: 404 });
  });
});
