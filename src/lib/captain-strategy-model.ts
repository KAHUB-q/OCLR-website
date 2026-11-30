import { z } from "zod";
import type { MappoolCategory } from "./mappool-model";

export const captainStrategyNoteLimit = 2000;
export const captainStrategyMapNoteLimit = 500;
const id = z.uuid().toLowerCase();
const playerIds = z
  .array(z.number().int().positive())
  .refine(
    (ids) => new Set(ids).size === ids.length,
    "Select each player only once per map.",
  );
const mapPlan = z.strictObject({
  entryId: id,
  action: z.enum(["ban", "pick", "neutral"]),
  note: z.string().max(captainStrategyMapNoteLimit),
  ex: z.boolean().optional(),
  playerIds: playerIds.optional(),
});

export const captainStrategySelectionSchema = z.strictObject({
  fixtureId: id.optional(),
  poolId: id.optional(),
});

export const captainStrategyCommandSchema = z
  .strictObject({
    fixtureId: id,
    poolId: id,
    opponentId: id,
    poolVersion: z.number().int().nonnegative(),
    expectedVersion: z.number().int().nonnegative(),
    requestKey: id,
    includesLineups: z.literal(true).optional(),
    notes: z.string().max(captainStrategyNoteLimit),
    maps: z
      .array(mapPlan)
      .refine(
        (maps) => new Set(maps.map((map) => map.entryId)).size === maps.length,
        "Each mappool entry can appear only once.",
      ),
  })
  .refine(
    ({ includesLineups, maps }) =>
      maps.every((map) =>
        includesLineups
          ? map.ex !== undefined && map.playerIds !== undefined
          : map.ex === undefined && map.playerIds === undefined,
      ),
    "Include both EX and player selections for every map when saving lineups.",
  );

export type CaptainStrategyCommand = z.infer<
  typeof captainStrategyCommandSchema
>;
export type CaptainStrategyMember = {
  osuId: number;
  username: string;
  tier: number | null;
  isCaptain: boolean;
};

export function canPlayStrategyEx(
  member: Pick<CaptainStrategyMember, "isCaptain" | "tier">,
) {
  return !member.isCaptain && member.tier !== 0 && member.tier !== 1;
}

export type CaptainStrategyWorkspace = {
  team: { id: string; name: string };
  roster: CaptainStrategyMember[];
  fixtures: {
    id: string;
    label: string;
    opponentId: string;
    opponentName: string;
    scheduledAt: string | null;
    mappoolId: string | null;
    roundName: string;
  }[];
  pools: { id: string; name: string; roundName: string; roundId: string }[];
  fixtureId: string | null;
  poolId: string | null;
  poolVersion: number;
  entries: {
    id: string;
    beatmapId: number;
    category: MappoolCategory;
    position: number;
    title: string;
    artist: string;
    difficulty: string;
    mapper: string;
  }[];
  plan: {
    version: number;
    notes: string;
    maps: Required<CaptainStrategyCommand["maps"][number]>[];
  };
  readOnly: boolean;
};
