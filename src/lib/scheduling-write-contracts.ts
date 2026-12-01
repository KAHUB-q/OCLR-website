import { z } from "zod";
import { defaultJsonBodyLimit } from "./request-body-limits";
import { matchVodUrl } from "./match-vod";
import { availabilitySchema, maxScheduleProposalTimes } from "./schedule-model";
import type { WriteApiOperation } from "./write-api-contract";

const browserPost = {
  access: "browser",
  method: "POST",
  maxBodyBytes: defaultJsonBodyLimit,
} as const;
const commonErrors = {
  401: "An active browser session is required.",
  404: "The edition or accessible fixture was not found.",
  500: "Unexpected failure.",
  503: "Site origin configuration is unavailable or invalid.",
};
const fixtureRevision = {
  fixtureId: z.uuid(),
  expectedFixtureVersion: z.number().int().nonnegative(),
  requestKey: z.uuid(),
};
const proposal = {
  ...fixtureRevision,
  action: z.literal("propose"),
  requestId: z.uuid().nullable(),
  expectedVersion: z.number().int().nonnegative(),
};
const decision = {
  ...fixtureRevision,
  requestId: z.uuid(),
  expectedVersion: z.number().int().positive(),
};
const scheduleTime = z.iso.datetime({ offset: true });

export const scheduleRequestWrite = {
  ...browserPost,
  id: "changeScheduleRequest",
  path: "/api/tournaments/{edition}/schedule/requests",
  request: z.union([
    z.strictObject({
      ...fixtureRevision,
      action: z.literal("availability"),
      expectedVersion: z.number().int().nonnegative(),
      intervals: availabilitySchema,
    }),
    z.strictObject({
      ...proposal,
      proposedAt: scheduleTime,
      confirmed: z.literal(true),
    }),
    z.strictObject({
      ...proposal,
      proposedTimes: z.array(scheduleTime).min(1).max(maxScheduleProposalTimes),
      confirmed: z.literal(true),
    }),
    z.strictObject({
      ...decision,
      action: z.literal("notify_discord"),
      confirmed: z.literal(true),
    }),
    z.strictObject({
      ...decision,
      action: z.literal("accept"),
      confirmed: z.literal(true),
      decisionNote: z.string().trim().max(1000).optional(),
      proposedAt: scheduleTime.optional(),
    }),
    z.strictObject({
      ...decision,
      action: z.enum(["withdraw", "reject", "approve"]),
      confirmed: z.literal(true),
      decisionNote: z.string().trim().max(1000).optional(),
    }),
  ]),
  summary: "Save availability or negotiate a fixture schedule request",
  description:
    "Current players can replace their own availability with up to 40 intervals whose end follows their start. Captains can propose up to five distinct future times. The opposing captain selects one of the proposed times before staff review. Staff with manage_fixtures can also queue a waiting proposal for the edition’s saved captains’ Discord webhook. Single-time proposals and acceptances remain supported. Only independent staff with manage_fixtures can approve the agreed time. Fixture and request or availability versions are checked. Repeating the same request key and payload for the same edition and actor returns the original success shape without a second write.",
  successStatus: 200,
  successDescription: "The command was saved or replayed.",
  response: z.object({ saved: z.literal(true) }),
  errors: {
    ...commonErrors,
    400: "Invalid command, interval, proposed time, or missing staff rejection note.",
    429: "A recent Discord delivery or retry delay prevents an immediate resend.",
    403: "Origin, authentication channel, or fixture participation or capability rejected.",
    409: "Stale revision, ineligible fixture, conflicting request state, or reuse of a request key with a different payload.",
  },
  consumers: ["src/components/schedule-manager.tsx"],
} as const satisfies WriteApiOperation;

const userId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const streamingRevision = {
  requestKey: z.uuid(),
  expectedRevision: z.number().int().nonnegative(),
  expectedFixtureVersion: z.number().int().nonnegative(),
  confirmed: z.literal(true),
};
export const streamingTaskWrite = {
  ...browserPost,
  id: "changeStreamingTask",
  path: "/api/admin/tournaments/{edition}/streaming/{fixtureId}",
  parameters: { fixtureId: z.uuid() },
  request: z.union([
    z.strictObject({
      action: z.enum(["select", "assign", "cancel", "reconfirm"]),
      task: z.literal("commentary").optional(),
      userId: userId.optional(),
      userIds: z
        .array(userId)
        .min(1)
        .max(100)
        .refine((ids) => new Set(ids).size === ids.length)
        .meta({ uniqueItems: true })
        .optional(),
      ...streamingRevision,
    }),
    z.strictObject({
      action: z.literal("set_vod"),
      vodUrl: matchVodUrl.nullable(),
      ...streamingRevision,
    }),
  ]),
  summary: "Change a broadcast assignment or match recording",
  description:
    "Omitting task selects the streaming slot. Staff assignment requires a target user or, for commentary only, a list of distinct target users. Commentary cancellation and reconfirmation can target an individual. The assigned Streamer or streaming manager can save or clear an HTTPS recording link. The server checks roles, ownership and revisions, and replays identical request keys without another write.",
  successStatus: 200,
  successDescription:
    "The streaming command was saved, with its replay indicator.",
  response: z.object({ saved: z.literal(true), replayed: z.boolean() }),
  errors: {
    ...commonErrors,
    400: "Invalid fixture ID, command, or target selection.",
    403: "Origin, authentication channel, edition capability, task ownership, or target eligibility rejected.",
    409: "Stale revision, unavailable task or fixture, conflicting assignment, or reuse of a request key with a different payload.",
  },
  consumers: ["src/components/streaming-manager.tsx"],
} as const satisfies WriteApiOperation;

export type ScheduleRequestReceipt = z.output<
  typeof scheduleRequestWrite.response
>;
export type StreamingTaskReceipt = z.output<typeof streamingTaskWrite.response>;
