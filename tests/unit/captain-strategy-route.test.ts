import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/tournaments/[edition]/team/strategy/route";
import {
  captainStrategyWorkspace,
  saveCaptainStrategy,
} from "@/lib/captain-strategy";
import { captainStrategyCommandSchema } from "@/lib/captain-strategy-model";
import { remoteApiSupported, remotePageSupported } from "@/lib/data-source";
import { HttpError } from "@/lib/http-error";
import { requireBrowserSession } from "@/lib/auth/user";

vi.mock("@/lib/auth/user", () => ({ requireBrowserSession: vi.fn() }));
vi.mock("@/lib/captain-strategy", () => ({
  captainStrategyWorkspace: vi.fn(),
  saveCaptainStrategy: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const edition = "strategy-cup";
const page = `/tournaments/${edition}/team/strategy`;
const origin = "https://example.test";
const url = origin + "/api" + page;
const context = { params: Promise.resolve({ edition }) };
const fixtureId = "abc00000-0000-4000-8000-000000000001";
const poolId = "abc00000-0000-4000-8000-000000000002";
const entryId = "abc00000-0000-4000-8000-000000000003";
const actor = {
  osuId: 1123,
  username: "Synthetic captain",
  tokenHash: "",
  expiresAt: new Date(),
};
const command = {
  fixtureId,
  poolId,
  opponentId: "abc00000-0000-4000-8000-000000000004",
  requestKey: "abc00000-0000-4000-8000-000000000005",
  expectedVersion: 0,
  poolVersion: 1,
  maps: [{ entryId, action: "ban", note: "" }],
  notes: "",
};
const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(
    new Request(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        ...headers,
      },
      body: JSON.stringify(body),
    }),
    context,
  );

describe("private captain strategy transport", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("APP_URL", origin);
    vi.mocked(requireBrowserSession).mockResolvedValue(actor);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("keeps the page and API outside the delegated route inventory", () => {
    expect(remotePageSupported(page)).toBe(false);
    expect(remoteApiSupported("/api" + page)).toBe(false);
  });

  it("loads the chosen matchup and pool for the signed-in captain without caching", async () => {
    vi.mocked(captainStrategyWorkspace).mockResolvedValueOnce({
      team: { id: fixtureId, name: "Synthetic team" },
      roster: [],
      fixtures: [],
      pools: [],
      fixtureId: null,
      poolId: null,
      poolVersion: 0,
      entries: [],
      plan: { version: 0, notes: "", maps: [] },
      readOnly: false,
    });
    const response = await GET(
      new Request(url + `?fixtureId=${fixtureId}&poolId=${poolId}`),
      context,
    );
    expect(captainStrategyWorkspace).toHaveBeenCalledExactlyOnceWith(
      actor,
      edition,
      { fixtureId, poolId },
    );
    expect(response.ok).toBe(true);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(
      (await GET(new Request(url + "?teamId=" + fixtureId), context)).status,
    ).toBe(400);
  });

  it("requires a browser session for reads and same-origin browser writes", async () => {
    vi.mocked(requireBrowserSession).mockRejectedValue(
      new HttpError(401, "Sign in with osu! to continue."),
    );
    expect((await GET(new Request(url), context)).status).toBe(401);
    expect((await post(command)).status).toBe(401);
    expect((await post(command, { Origin: "https://other.test" })).status).toBe(
      403,
    );
    expect((await post(command, { Authorization: "Bearer test" })).status).toBe(
      403,
    );
    expect(captainStrategyWorkspace).not.toHaveBeenCalled();
    expect(saveCaptainStrategy).not.toHaveBeenCalled();
  });

  it("returns the service's saved version, distinguishes stale plans, and bounds the payload", async () => {
    vi.mocked(saveCaptainStrategy)
      .mockResolvedValueOnce({ saved: true, version: 1 })
      .mockRejectedValueOnce(new HttpError(409, "The plan has changed."));
    const response = await post(command);
    expect(saveCaptainStrategy).toHaveBeenCalledExactlyOnceWith(
      actor,
      edition,
      command,
    );
    expect(await response.json()).toEqual({ saved: true, version: 1 });
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect((await post(command)).status).toBe(409);
    expect((await post({ notes: "x".repeat(1024 * 1024) })).status).toBe(413);
    expect(saveCaptainStrategy).toHaveBeenCalledTimes(2);
  });

  it("validates one choice per map and accepts a cleared plan", () => {
    expect(
      captainStrategyCommandSchema.safeParse({ ...command, maps: [] }).success,
    ).toBe(true);
    expect(
      captainStrategyCommandSchema.safeParse({
        ...command,
        maps: [
          ...command.maps,
          {
            ...command.maps[0],
            entryId: entryId.toUpperCase(),
            action: "pick",
          },
        ],
      }).success,
    ).toBe(false);
    expect(
      captainStrategyCommandSchema.safeParse({ ...command, teamId: fixtureId })
        .success,
    ).toBe(false);
  });

  it("distinguishes legacy edits from a full lineup replacement", () => {
    const parse = (input: unknown) =>
      captainStrategyCommandSchema.safeParse(input);
    const withLineups = { ...command, includesLineups: true };
    const map = { ...command.maps[0], ex: true, playerIds: [1125] };
    expect(parse(command).data).toEqual(command);
    expect(parse({ ...withLineups, maps: [map] }).success).toBe(true);
    expect(parse({ ...withLineups, maps: [] }).success).toBe(true);
    expect(parse(withLineups).success).toBe(false);
    expect(parse({ ...command, maps: [map] }).success).toBe(false);
    for (const playerIds of [[1125, 1125], [-3], [1.5]]) {
      expect(
        parse({ ...withLineups, maps: [{ ...map, playerIds }] }).success,
      ).toBe(false);
    }
  });
});
