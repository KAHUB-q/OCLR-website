import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import { fetch as discordFetch } from "undici";
import { db } from "@/db";
import {
  captainDiscordBindings as bindings,
  discordMatchReminders as reminders,
  discordResultSettings as settings,
  fixtures,
  refereeEvents,
  matchResults,
  teams,
} from "@/db/schema";
import { editionOperationState } from "./archive-guard";
import { remoteMode } from "./data-source";
import { discordMatchReminder } from "./discord-result-message";
import {
  discordResultRuntime,
  readDiscordWebhook,
} from "./discord-result-secret";
import {
  deliverDiscordWebhook,
  type WebhookFetch,
} from "./discord-webhook-delivery";
import { publicCompetition } from "./public-competition";

const leadMs = 15 * 60_000;
const readyToRetry = (now: Date) =>
  and(eq(reminders.status, "pending"), lte(reminders.nextAttemptAt, now));
const inWindow = (now: Date) =>
  and(
    isNotNull(fixtures.publishedAt),
    eq(fixtures.status, "scheduled"),
    gt(fixtures.scheduledAt, now),
    lte(fixtures.scheduledAt, new Date(now.getTime() + leadMs)),
  );

export function fixtureHasNotStarted(
  reader: Pick<ReturnType<typeof db>, "select">,
) {
  return and(
    notExists(
      reader
        .select({ id: matchResults.fixtureId })
        .from(matchResults)
        .where(eq(matchResults.fixtureId, fixtures.id)),
    ),
    notExists(
      reader
        .select({ id: refereeEvents.id })
        .from(refereeEvents)
        .where(
          and(
            eq(refereeEvents.fixtureId, fixtures.id),
            sql`${refereeEvents.payload}->>'type' IN ('attempt_started','attempt_resolved')`,
          ),
        ),
    ),
  );
}

async function claimReminder(
  fixtureId: string,
  runtime: NonNullable<ReturnType<typeof discordResultRuntime>>,
) {
  return db().transaction(async (tx) => {
    const now = new Date();
    // Hold the schedule and webhook setting stable while verifying publication and reserving this start.
    const [target] = await tx
      .select({
        slug: fixtures.editionSlug,
        scheduledAt: fixtures.scheduledAt,
        locale: settings.locale,
        destination: settings.proposalDestinationId,
        sealed: settings.proposalSealedUrl,
      })
      .from(fixtures)
      .innerJoin(settings, eq(settings.editionSlug, fixtures.editionSlug))
      .where(
        and(
          eq(fixtures.id, fixtureId),
          inWindow(now),
          eq(settings.proposalsEnabled, true),
          fixtureHasNotStarted(tx),
        ),
      )
      .for("share");
    if (!target?.scheduledAt || !target.destination || !target.sealed) return;
    const edition = await editionOperationState(target.slug, tx);
    if (
      !edition?.configuration?.published ||
      edition.hasArchive ||
      edition.configuration.status === "completed"
    )
      return;
    const competition = await publicCompetition(target.slug, tx);
    const match = competition?.fixtures.find((f) => f.id === fixtureId);
    if (
      !match?.confirmed ||
      !match.home.team ||
      !match.away.team ||
      match.result ||
      match.status !== "scheduled" ||
      match.scheduledAt !== target.scheduledAt.toISOString()
    )
      return;
    const recipients = await tx
      .select({ uid: bindings.discordUserId })
      .from(teams)
      .innerJoin(
        bindings,
        and(
          eq(bindings.editionSlug, teams.editionSlug),
          eq(bindings.captainId, teams.captainId),
        ),
      )
      .where(
        and(
          eq(teams.editionSlug, target.slug),
          inArray(teams.id, [match.home.team.id, match.away.team.id]),
        ),
      )
      .orderBy(asc(bindings.captainId));
    const key = { fixtureId, scheduledAt: target.scheduledAt };
    const claim = { status: "sending" as const, failure: null, updatedAt: now };
    const [claimed] = await tx
      .insert(reminders)
      .values({ ...key, ...claim })
      .onConflictDoUpdate({
        target: [reminders.fixtureId, reminders.scheduledAt],
        set: claim,
        setWhere: readyToRetry(now),
      })
      .returning({ id: reminders.fixtureId });
    if (!claimed) return;
    return {
      ...key,
      claimedAt: now,
      url: readDiscordWebhook(
        target.sealed,
        runtime.key,
        `${target.slug}/proposals/${target.destination}`,
      ),
      message: discordMatchReminder({
        ...key,
        origin: runtime.origin,
        locale: target.locale,
        slug: target.slug,
        roundName: match.roundName,
        label: match.label,
        home: match.home.team.name,
        away: match.away.team.name,
        recipientUids: recipients.map((r) => r.uid),
      }),
    };
  });
}

export async function drainMatchReminders(send: WebhookFetch = discordFetch) {
  const runtime = discordResultRuntime();
  if (!runtime || remoteMode() || !process.env.DATABASE_URL) return;
  const now = new Date();
  // An interrupted POST might have reached Discord. Never automatically repeat it.
  await db()
    .update(reminders)
    .set({ status: "attention", failure: "uncertain", updatedAt: now })
    .where(
      and(
        eq(reminders.status, "sending"),
        lte(reminders.updatedAt, new Date(now.getTime() - 120_000)),
      ),
    );
  await db()
    .update(reminders)
    .set({ status: "cancelled", updatedAt: now })
    .where(
      and(eq(reminders.status, "pending"), lte(reminders.scheduledAt, now)),
    );
  const due = await db()
    .select({ id: fixtures.id })
    .from(fixtures)
    .innerJoin(settings, eq(settings.editionSlug, fixtures.editionSlug))
    .leftJoin(
      reminders,
      and(
        eq(reminders.fixtureId, fixtures.id),
        eq(reminders.scheduledAt, fixtures.scheduledAt),
      ),
    )
    .where(
      and(
        inWindow(now),
        eq(settings.proposalsEnabled, true),
        or(isNull(reminders.fixtureId), readyToRetry(now)),
      ),
    )
    .orderBy(asc(fixtures.scheduledAt));
  for (const { id } of due) {
    const job = await claimReminder(id, runtime);
    if (!job) continue;
    const outcome =
      Date.now() >= job.scheduledAt.getTime()
        ? { status: "cancelled" as const, failure: null }
        : job.url
          ? await deliverDiscordWebhook(job.url, job.message, null, send)
          : { status: "attention" as const, failure: "credential" as const };
    const finished = new Date();
    const nextAttemptAt =
      outcome.status === "retry"
        ? new Date(finished.getTime() + outcome.delay)
        : finished;
    const status =
      outcome.status === "retry"
        ? nextAttemptAt < job.scheduledAt
          ? "pending"
          : "cancelled"
        : outcome.status;
    await db()
      .update(reminders)
      .set({
        status,
        failure: outcome.status === "sent" ? null : outcome.failure,
        nextAttemptAt,
        updatedAt: finished,
      })
      .where(
        and(
          eq(reminders.fixtureId, id),
          eq(reminders.scheduledAt, job.scheduledAt),
          eq(reminders.status, "sending"),
          eq(reminders.updatedAt, job.claimedAt),
        ),
      );
  }
}
