import { z } from "zod";
import type { MappoolCategory } from "./mappool-model";

export const captainStrategyNoteLimit = 2000;
export const captainStrategyMapNoteLimit = 500;
const id = z.uuid().toLowerCase();
const mapPlan = z.strictObject({
  entryId: id,
  action: z.enum(["ban", "pick", "neutral"]),
  note: z.string().max(captainStrategyMapNoteLimit),
});

export const captainStrategySelectionSchema = z.strictObject({
  fixtureId: id.optional(),
  poolId: id.optional(),
});

export const captainStrategyCommandSchema = z.strictObject({
  fixtureId: id,
  poolId: id,
  opponentId: id,
  poolVersion: z.number().int().nonnegative(),
  expectedVersion: z.number().int().nonnegative(),
  requestKey: id,
  notes: z.string().max(captainStrategyNoteLimit),
  maps: z
    .array(mapPlan)
    .refine(
      (maps) => new Set(maps.map((map) => map.entryId)).size === maps.length,
      "Each mappool entry can appear only once.",
    ),
});

export type CaptainStrategyCommand = z.infer<
  typeof captainStrategyCommandSchema
>;
export type CaptainStrategyWorkspace = {
  team: { id: string; name: string };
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
  plan: Pick<CaptainStrategyCommand, "notes" | "maps"> & { version: number };
  readOnly: boolean;
};
