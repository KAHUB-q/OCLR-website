import { and, desc, eq, inArray, lte, sql } from "drizzle-orm";
import type { db } from "@/db";
import {
  discordMappoolDeliveries as deliveries,
  discordResultSettings as settings,
  editionRevisions,
  mappoolEvents,
  type DiscordMappoolSlotChange,
  type mappoolEntries,
  type mappools,
} from "@/db/schema";
import { compareMappoolSlots, slotLabel } from "./mappool-model";

type Writer = Pick<ReturnType<typeof db>, "select" | "insert" | "update">;
type Pool = Pick<
  typeof mappools.$inferSelect,
  "id" | "editionSlug" | "version" | "publishedAt"
>;
type Entry = Pick<
  typeof mappoolEntries.$inferSelect,
  "category" | "position" | "beatmapId"
>;

function changedSlots(
  before: Entry[],
  after: Entry[],
): DiscordMappoolSlotChange[] {
  const slots = new Map<
    string,
    { entry: Entry; before: number | null; after: number | null }
  >();
  for (const entry of before) {
    slots.set(slotLabel(entry.category, entry.position), {
      entry,
      before: entry.beatmapId,
      after: null,
    });
  }
  for (const entry of after) {
    const slot = slotLabel(entry.category, entry.position);
    const previous = slots.get(slot);
    slots.set(slot, {
      entry,
      before: previous?.before ?? null,
      after: entry.beatmapId,
    });
  }
  return [...slots.entries()]
    .filter(([, value]) => value.before !== value.after)
    .sort(([, a], [, b]) => compareMappoolSlots(a.entry, b.entry))
    .map(([slot, { before, after }]) => ({ slot, before, after }));
}

function previousRelease(tx: Writer, poolId: string) {
  // Pool publication has always recorded both slot lists. Use the released side of the
  // most recent public transition, never an intermediate draft. Older audits need the
  // edition revision at that time to establish that the maps were visible.
  const historicalVisibility = tx
    .select({
      published: sql<boolean>`${editionRevisions.configuration}->>'published' = 'true'`,
    })
    .from(editionRevisions)
    .where(
      and(
        eq(editionRevisions.editionSlug, mappoolEvents.editionSlug),
        lte(editionRevisions.createdAt, mappoolEvents.createdAt),
      ),
    )
    .orderBy(desc(editionRevisions.version))
    .limit(1);
  const releases = tx
    .select({
      version:
        sql<number>`(${mappoolEvents.after} #>> '{pool,version}')::integer`.as(
          "version",
        ),
      entries:
        sql`CASE WHEN ${mappoolEvents.before} #>> '{pool,publishedAt}' IS NOT NULL
        THEN ${mappoolEvents.before}->'entries' ELSE ${mappoolEvents.after}->'entries' END`.as(
          "entries",
        ),
      editionPublished: sql<
        boolean | null
      >`COALESCE((${mappoolEvents.before}->>'editionPublished')::boolean, ${historicalVisibility})`.as(
        "edition_published",
      ),
    })
    .from(mappoolEvents)
    .where(
      and(
        eq(mappoolEvents.poolId, poolId),
        eq(mappoolEvents.action, "pool_publish"),
        sql`(${mappoolEvents.after} #>> '{pool,publishedAt}' IS NOT NULL OR ${mappoolEvents.before} #>> '{pool,publishedAt}' IS NOT NULL)`,
      ),
    )
    .as("releases");
  return (
    tx
      .select({
        entries: sql<Entry[] | null>`(SELECT jsonb_agg(to_jsonb(slot))
        FROM jsonb_to_recordset(${releases.entries}) AS slot(category text, position integer, "beatmapId" bigint))`,
        editionPublished: releases.editionPublished,
      })
      .from(releases)
      // A private publication cannot be a baseline. An unknown legacy visibility
      // suppresses a first-publication announcement only if there is no verified release.
      .where(sql`${releases.editionPublished} IS DISTINCT FROM FALSE`)
      .orderBy(
        sql`${releases.editionPublished} DESC NULLS LAST`,
        desc(releases.version),
      )
      .limit(1)
  );
}

// Called under the edition and pool locks, before this write's audit event is inserted.
export async function queueMappoolNotice(
  tx: Writer,
  before: Pool,
  after: Pool,
  previousEntries: Entry[],
  currentEntries: Entry[],
  editionPublished: boolean,
) {
  if (!after.publishedAt) {
    if (before.publishedAt) {
      await tx
        .update(deliveries)
        .set({
          status: sql`CASE WHEN ${deliveries.status} = 'sending' THEN 'attention' ELSE 'cancelled' END`,
          failure: sql`CASE WHEN ${deliveries.status} = 'sending' THEN 'uncertain' ELSE NULL END`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(deliveries.poolId, after.id),
            inArray(deliveries.status, ["pending", "sending"]),
          ),
        );
    }
    return;
  }
  if (!editionPublished) return;
  let kind: typeof deliveries.$inferInsert.kind = before.publishedAt
    ? "changed"
    : "published";
  let changes =
    kind === "changed" ? changedSlots(previousEntries, currentEntries) : [];
  if (kind === "changed" && changes.length === 0) return;
  const [target] = await tx
    .select({ id: settings.proposalDestinationId })
    .from(settings)
    .where(
      and(
        eq(settings.editionSlug, after.editionSlug),
        eq(settings.proposalsEnabled, true),
      ),
    );
  if (!target?.id) return;
  if (kind === "published") {
    const [last] = await previousRelease(tx, after.id);
    if (last) {
      if (!last.editionPublished || !last.entries) return;
      changes = changedSlots(last.entries, currentEntries);
      if (!changes.length) return;
      kind = "changed";
    }
  }
  await tx
    .insert(deliveries)
    .values({
      poolId: after.id,
      version: after.version,
      destinationId: target.id,
      kind,
      changes,
    })
    .onConflictDoNothing();
}
