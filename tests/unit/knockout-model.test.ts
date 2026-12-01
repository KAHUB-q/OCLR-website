import { describe, expect, it } from "vitest";
import {
  knockoutMatches,
  knockoutWaveCount,
} from "../../src/lib/knockout-model";

describe("automatic knockout allocation", () => {
  it("assigns all four groups once and routes semifinal losers to the opposite pair", () => {
    const groups = ["A", "B", "C", "D"].map((name) => ({
      name,
      key: name.toLowerCase(),
    }));
    const matches = knockoutMatches("stage", [
      [groups[0], groups[1]],
      [groups[2], groups[3]],
    ]);
    expect(matches).toHaveLength(14);
    expect(matches.at(-1)?.wave).toBe(knockoutWaveCount(2) - 1);
    const openers = matches.filter((match) => match.wave === 0);
    expect(
      openers.map(({ label, home, away }) => ({
        label,
        seeds: [home, away].map((slot) =>
          "groupName" in slot ? slot.groupName + slot.rank : "",
        ),
      })),
    ).toEqual([
      { label: "W1", seeds: ["A1", "B1"] },
      { label: "L1", seeds: ["A2", "B3"] },
      { label: "L2", seeds: ["B2", "A3"] },
      { label: "W2", seeds: ["C1", "D1"] },
      { label: "L3", seeds: ["C2", "D3"] },
      { label: "L4", seeds: ["D2", "C3"] },
    ]);
    expect(matches.find((m) => m.label === "L7")).toMatchObject({
      home: { match: "L5", outcome: "winner" },
      away: { match: "W2", outcome: "loser" },
    });
    expect(matches.at(-1)).toMatchObject({
      label: "GF",
      home: { match: "W3", outcome: "winner" },
      away: { match: "L10", outcome: "winner" },
    });
  });
});
