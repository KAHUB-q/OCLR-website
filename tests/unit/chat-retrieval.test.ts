import { describe, expect, it } from "vitest";
import { fuseChatRankings } from "@/lib/chat-retrieval";

function hit(digest: string, editionSlug = "s11") {
  return { editionSlug, digest };
}

describe("hybrid chat retrieval", () => {
  it("surfaces a jointly supported source inside the eight-source budget", () => {
    const answer = hit("quarterfinal-HD2");
    const keywords = Array.from({ length: 6 }, (_, i) => hit("rule-" + i));
    const semantic = Array.from({ length: 6 }, (_, i) => hit("map-" + i));
    const ranked = fuseChatRankings(
      [...keywords, answer],
      [...semantic, answer],
    );
    expect(ranked.slice(0, 8)).toContainEqual(answer);
    expect(ranked).toHaveLength(13);
    expect(ranked.slice(0, 2)).toEqual([keywords[0], semantic[0]]);
  });

  it("keeps a leading player metric ahead of weaker shared matches", () => {
    const exact = hit("Directory Released · SIP MOD · Hidden (HD)");
    const otherPlayers = Array.from({ length: 9 }, (_, i) =>
      hit("player-" + i),
    );
    expect(
      fuseChatRankings([exact, ...otherPlayers], otherPlayers).slice(0, 8),
    ).toContainEqual(exact);
  });

  it("preserves a single ranking and keeps identical digests from different seasons", () => {
    const seasons = [hit("same", "s10"), hit("same", "s11")];
    expect(fuseChatRankings(seasons, [])).toEqual(seasons);
    expect(fuseChatRankings([], seasons)).toEqual(seasons);
    expect(fuseChatRankings([seasons[0]], [seasons[1]])).toEqual(seasons);
  });
});
