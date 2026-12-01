import { db } from "@/db";
import { captainDiscordBindings as bindings } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import type { User } from "./auth/sessions";
import { hasCapability } from "./auth/staff";
import { remoteMode } from "./data-source";
import { inReadChannel } from "./read-channel";
import { HttpError } from "./http-error";

export async function captainDiscordBindingsForAdmin(
  actor: User,
  slug: string,
) {
  if (
    remoteMode() ||
    inReadChannel() ||
    !(await hasCapability(actor, "manage_teams", slug))
  )
    return null;
  const rows = await db()
    .select({
      captainId: bindings.captainId,
      uid: bindings.discordUserId,
    })
    .from(bindings)
    .where(eq(bindings.editionSlug, slug));
  return Object.fromEntries(rows.map((row) => [row.captainId, row.uid]));
}

type Transaction = Parameters<
  Parameters<ReturnType<typeof db>["transaction"]>[0]
>[0];

// The caller holds the edition setup lock and has checked manage_teams.
export async function saveCaptainDiscordBinding(
  tx: Transaction,
  slug: string,
  captainId: number,
  uid: string | null,
) {
  const captain = and(
    eq(bindings.editionSlug, slug),
    eq(bindings.captainId, captainId),
  );
  const [previous] = await tx
    .select({ uid: bindings.discordUserId })
    .from(bindings)
    .where(captain);
  if ((previous?.uid ?? null) === uid) return;
  if (uid === null) {
    await tx.delete(bindings).where(captain);
  } else {
    const [assigned] = await tx
      .select({ captainId: bindings.captainId })
      .from(bindings)
      .where(
        and(eq(bindings.editionSlug, slug), eq(bindings.discordUserId, uid)),
      );
    if (assigned)
      throw new HttpError(
        409,
        "This Discord user ID is already linked to another captain in this tournament.",
      );
    await tx
      .insert(bindings)
      .values({ editionSlug: slug, captainId, discordUserId: uid })
      .onConflictDoUpdate({
        target: [bindings.editionSlug, bindings.captainId],
        set: { discordUserId: uid },
      });
  }
  return { previouslyLinked: Boolean(previous), linked: uid !== null };
}
