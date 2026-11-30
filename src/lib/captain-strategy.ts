import { createHash } from "node:crypto";
import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { db, readOnlyData } from "@/db";
import {
  captains,
  captainStrategyMaps,
  captainStrategyPlans,
  editionState,
  memberships,
  mappoolEntries,
  mappools,
  playerWorkspaceEvents,
  teams,
  tournamentRounds,
} from "@/db/schema";
import { editionOperationState } from "./archive-guard";
import type { User } from "./auth/sessions";
import { assertUserWriteChannel } from "./auth/staff";
import {
  captainStrategyCommandSchema,
  captainStrategySelectionSchema,
  type CaptainStrategyWorkspace,
} from "./captain-strategy-model";
import { isActiveFixtureStatus } from "./fixture-status";
import { HttpError } from "./http-error";
import { compareMappoolSlots } from "./mappool-model";
import { assertDirectPlayerWorkspace } from "./player-workspace";
import { publicCompetition } from "./public-competition";

type Reader = Pick<ReturnType<typeof db>, "select">;
type Selection = { fixtureId?: string; poolId?: string };

async function strategyContext(
  reader: Reader,
  actor: User,
  slug: string,
  selection: Selection,
) {
  const state = await editionOperationState(slug, reader);
  if (!state?.configuration?.published || state.hasArchive)
    throw new HttpError(
      404,
      "Player workspace is unavailable for this tournament.",
    );

  const [team] = await reader
    .select({ id: teams.id, name: teams.name })
    .from(teams)
    .innerJoin(
      captains,
      and(
        eq(captains.editionSlug, teams.editionSlug),
        eq(captains.userId, teams.captainId),
        eq(captains.published, true),
      ),
    )
    .innerJoin(
      memberships,
      and(
        eq(memberships.teamId, teams.id),
        eq(memberships.userId, teams.captainId),
        isNull(memberships.leftAt),
      ),
    )
    .where(
      and(
        eq(teams.editionSlug, slug),
        eq(teams.captainId, actor.osuId),
        isNull(teams.archivedAt),
      ),
    );
  if (!team)
    throw new HttpError(403, "Captain access for this edition is required.");

  // Progression slots can have stored team IDs before the source result is public.
  // Only the schedule projection can identify confirmed, released opponents.
  const schedule = await publicCompetition(slug, reader);
  const fixtures = (schedule?.fixtures ?? []).flatMap((f) => {
    const opponent =
      f.home.team?.id === team.id
        ? f.away.team
        : f.away.team?.id === team.id
          ? f.home.team
          : null;
    if (!f.confirmed || !opponent || f.status === "cancelled") return [];
    return [
      {
        id: f.id,
        label: f.label,
        opponentId: opponent.id,
        opponentName: opponent.name,
        scheduledAt: f.scheduledAt,
        mappoolId: f.pool?.id ?? null,
        roundName: f.roundName,
        roundId: f.roundId,
        active: isActiveFixtureStatus(f.status),
      },
    ];
  });
  const fixture = selection.fixtureId
    ? fixtures.find((f) => f.id === selection.fixtureId)
    : (fixtures.find((f) => f.active) ?? fixtures[0]);
  if (selection.fixtureId && !fixture)
    throw new HttpError(404, "Fixture not found.");

  const pools = await reader
    .select({
      id: mappools.id,
      name: mappools.name,
      roundId: mappools.roundId,
      roundName: tournamentRounds.name,
      version: mappools.version,
    })
    .from(mappools)
    .innerJoin(tournamentRounds, eq(tournamentRounds.id, mappools.roundId))
    .where(and(eq(mappools.editionSlug, slug), isNotNull(mappools.publishedAt)))
    .orderBy(desc(mappools.publishedAt), mappools.name, mappools.id);
  const pool = selection.poolId
    ? pools.find((p) => p.id === selection.poolId)
    : fixture &&
      (pools.find((p) => p.id === fixture.mappoolId) ??
        pools.find((p) => p.roundId === fixture.roundId) ??
        pools[0]);
  if (selection.poolId && !pool)
    throw new HttpError(404, "Published mappool not found.");
  return {
    team,
    fixtures,
    fixture,
    pools,
    pool,
    readOnly: state.configuration.status === "completed",
  };
}

type PlanKey = Pick<
  typeof captainStrategyPlans.$inferInsert,
  "editionSlug" | "teamId" | "fixtureId" | "opponentId" | "poolId"
>;
async function readPlan(reader: Reader, key: PlanKey) {
  const [plan] = await reader
    .select()
    .from(captainStrategyPlans)
    .where(
      and(
        eq(captainStrategyPlans.editionSlug, key.editionSlug),
        eq(captainStrategyPlans.teamId, key.teamId),
        eq(captainStrategyPlans.fixtureId, key.fixtureId),
        eq(captainStrategyPlans.opponentId, key.opponentId),
        eq(captainStrategyPlans.poolId, key.poolId),
      ),
    );
  return plan;
}

export async function captainStrategyWorkspace(
  actor: User,
  slug: string,
  selection: Selection = {},
): Promise<CaptainStrategyWorkspace> {
  assertDirectPlayerWorkspace();
  const parsed = captainStrategySelectionSchema.safeParse(selection);
  if (!parsed.success) throw new HttpError(400, "Invalid request.");
  return readOnlyData(async () => {
    const reader = db();
    const { team, fixtures, fixture, pools, pool, readOnly } =
      await strategyContext(reader, actor, slug, parsed.data);
    const entries = pool
      ? (
          await reader
            .select({
              id: mappoolEntries.id,
              beatmapId: mappoolEntries.beatmapId,
              category: mappoolEntries.category,
              position: mappoolEntries.position,
              metadata: mappoolEntries.metadata,
            })
            .from(mappoolEntries)
            .where(eq(mappoolEntries.poolId, pool.id))
        )
          .sort(compareMappoolSlots)
          .map(({ metadata, ...entry }) => ({
            ...entry,
            title: metadata.title,
            artist: metadata.artist,
            difficulty: metadata.difficulty,
            mapper: metadata.mapper,
          }))
      : [];
    const saved =
      fixture && pool
        ? await readPlan(reader, {
            editionSlug: slug,
            teamId: team.id,
            fixtureId: fixture.id,
            opponentId: fixture.opponentId,
            poolId: pool.id,
          })
        : undefined;
    // Stable slots survive reordering. A replaced chart or mod must start with a clean strategy.
    const maps = saved
      ? await reader
          .select({
            entryId: captainStrategyMaps.entryId,
            action: captainStrategyMaps.action,
            note: captainStrategyMaps.note,
          })
          .from(captainStrategyMaps)
          .innerJoin(
            mappoolEntries,
            and(
              eq(mappoolEntries.id, captainStrategyMaps.entryId),
              eq(mappoolEntries.poolId, saved.poolId),
              eq(mappoolEntries.beatmapId, captainStrategyMaps.beatmapId),
              eq(mappoolEntries.category, captainStrategyMaps.category),
            ),
          )
          .where(eq(captainStrategyMaps.planId, saved.id))
          .orderBy(captainStrategyMaps.entryId)
      : [];
    return {
      team,
      readOnly,
      fixtures: fixtures.map(
        ({
          id,
          label,
          opponentId,
          opponentName,
          scheduledAt,
          mappoolId,
          roundName,
        }) => ({
          id,
          label,
          opponentId,
          opponentName,
          scheduledAt,
          mappoolId,
          roundName,
        }),
      ),
      pools: pools.map(({ id, name, roundId, roundName }) => ({
        id,
        name,
        roundId,
        roundName,
      })),
      fixtureId: fixture?.id ?? null,
      poolId: pool?.id ?? null,
      poolVersion: pool?.version ?? 0,
      entries,
      plan: { version: saved?.version ?? 0, notes: saved?.notes ?? "", maps },
    };
  });
}

export async function saveCaptainStrategy(
  actor: User,
  slug: string,
  input: unknown,
) {
  assertDirectPlayerWorkspace();
  assertUserWriteChannel();
  const parsed = captainStrategyCommandSchema.safeParse(input);
  if (!parsed.success) throw new HttpError(400, "Invalid request.");
  const command = parsed.data;
  return db().transaction(async (tx) => {
    // Fixture, pool, archive and captain changes share this lock.
    await tx
      .select({ slug: editionState.slug })
      .from(editionState)
      .where(eq(editionState.slug, slug))
      .for("update");
    const { team, fixture, pool, readOnly } = await strategyContext(
      tx,
      actor,
      slug,
      command,
    );
    if (!fixture || !pool || fixture.opponentId !== command.opponentId)
      throw new HttpError(409, "Fixture changed. Refresh before continuing.");
    const payloadHash = createHash("sha256")
      .update(JSON.stringify([team.id, command]))
      .digest("hex");
    const [receipt] = await tx
      .select({
        hash: playerWorkspaceEvents.payloadHash,
        after: playerWorkspaceEvents.after,
      })
      .from(playerWorkspaceEvents)
      .where(
        and(
          eq(playerWorkspaceEvents.editionSlug, slug),
          eq(playerWorkspaceEvents.actorId, actor.osuId),
          eq(playerWorkspaceEvents.requestKey, command.requestKey),
        ),
      );
    if (receipt) {
      if (receipt.hash !== payloadHash)
        throw new HttpError(
          409,
          "This request key was already used for another change.",
        );
      return { saved: true as const, version: receipt.after.version };
    }
    if (readOnly)
      throw new HttpError(409, "This player workspace is read-only.");
    if (pool.version !== command.poolVersion)
      throw new HttpError(409, "This pool changed. Refresh before confirming.");

    const key = {
      editionSlug: slug,
      teamId: team.id,
      fixtureId: fixture.id,
      opponentId: fixture.opponentId,
      poolId: pool.id,
    };
    const before = await readPlan(tx, key);
    if ((before?.version ?? 0) !== command.expectedVersion)
      throw new HttpError(409, "The strategy changed. Reload before saving.");
    const entries = await tx
      .select({
        id: mappoolEntries.id,
        beatmapId: mappoolEntries.beatmapId,
        category: mappoolEntries.category,
      })
      .from(mappoolEntries)
      .where(eq(mappoolEntries.poolId, pool.id));
    const entryById = new Map(entries.map((entry) => [entry.id, entry]));
    const maps = command.maps.flatMap((map) => {
      const entry = entryById.get(map.entryId);
      if (!entry)
        throw new HttpError(404, "Published mappool entry not found.");
      if (map.action === "neutral" && !map.note) return [];
      return [{ ...map, beatmapId: entry.beatmapId, category: entry.category }];
    });
    const values = {
      notes: command.notes,
      version: command.expectedVersion + 1,
    };
    const [plan] = before
      ? await tx
          .update(captainStrategyPlans)
          .set(values)
          .where(eq(captainStrategyPlans.id, before.id))
          .returning()
      : await tx
          .insert(captainStrategyPlans)
          .values({ ...key, ...values })
          .returning();
    if (before)
      await tx
        .delete(captainStrategyMaps)
        .where(eq(captainStrategyMaps.planId, plan.id));
    if (maps.length)
      await tx
        .insert(captainStrategyMaps)
        .values(maps.map((m) => ({ ...m, planId: plan.id })));
    await tx.insert(playerWorkspaceEvents).values({
      editionSlug: slug,
      actorId: actor.osuId,
      resource: "captain_strategy",
      entityId: plan.id,
      requestKey: command.requestKey,
      payloadHash,
      before: before ? { version: before.version } : null,
      after: { version: plan.version },
    });
    return { saved: true as const, version: plan.version };
  });
}
