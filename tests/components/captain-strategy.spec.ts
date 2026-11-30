import { expect, test } from "@playwright/test";
import type {
  CaptainStrategyCommand,
  CaptainStrategyWorkspace,
} from "../../src/lib/captain-strategy-model";

const strategy: CaptainStrategyWorkspace = {
  team: { id: "home", name: "Home" },
  roster: [
    { osuId: 401, username: "Rin", tier: 0, isCaptain: true },
    { osuId: 402, username: "Kai", tier: 1, isCaptain: false },
    { osuId: 403, username: "Yuki", tier: 2, isCaptain: false },
  ],
  fixtures: ["A", "B"].map((side) => ({
    id: `match-${side}`,
    label: `M${side}`,
    roundName: "Finals",
    opponentId: side,
    opponentName: `Opponent ${side}`,
    scheduledAt: null,
    mappoolId: "pool",
  })),
  pools: [
    { id: "pool", name: "Final pool", roundId: "round", roundName: "Finals" },
  ],
  fixtureId: "match-A",
  poolId: "pool",
  poolVersion: 2,
  entries: (["NM", "HR"] as const).map((category, index) => ({
    id: category,
    beatmapId: 100 + index,
    category,
    position: 1,
    title: `Map ${category}`,
    artist: "Artist",
    difficulty: "Hard",
    mapper: "Mapper",
  })),
  plan: { version: 0, notes: "", maps: [] },
  readOnly: false,
};

test("saves the whole plan across mod filters and keeps opponents' edits separate", async ({
  page,
}) => {
  await page.addInitScript(
    (initialStrategy) => Object.assign(window, { initialStrategy }),
    strategy,
  );
  const writes: CaptainStrategyCommand[] = [];
  const reads: string[] = [];
  const nextRead = Promise.withResolvers<void>();
  await page.route(
    "**/api/tournaments/synthetic/team/strategy**",
    async (route) => {
      if (route.request().method() === "POST") {
        writes.push(route.request().postDataJSON());
        if (writes.length === 1) return route.abort("failed");
        return route.fulfill({ json: { saved: true, version: 1 } });
      }
      const params = new URL(route.request().url()).searchParams;
      reads.push(params.toString());
      await nextRead.promise;
      return route.fulfill({
        json: {
          ...strategy,
          fixtureId: "match-B",
          plan: {
            version: 1,
            notes: "Opponent B plan",
            maps: [
              {
                entryId: "NM",
                action: "neutral",
                note: "",
                ex: false,
                playerIds: [402],
              },
            ],
          },
        },
      });
    },
  );
  await page.goto("/captain-strategy");
  const radioGroup = (slot: string) =>
    page.getByRole("radiogroup", { name: `${slot} · Strategy` });
  const mapNoteName = "NM1 · Map note";
  const mapNote = page.getByRole("textbox", { name: mapNoteName, exact: true });
  const mapSummary = page.getByRole("button", {
    name: mapNoteName,
    exact: true,
  });
  const matchNoteName = "Match strategy notes";
  const matchNote = page.getByRole("textbox", {
    name: matchNoteName,
    exact: true,
  });
  const matchSummary = page
    .locator("summary")
    .filter({ hasText: matchNoteName });
  await expect(matchNote).toBeHidden();
  await expect(mapNote).toBeHidden();
  const nmAction = radioGroup("NM1");
  const ban = nmAction.getByText("Ban", { exact: true });
  await nmAction.getByText("Pick", { exact: true }).click();
  const lineupToggle = page.getByRole("button", {
    name: "NM1 · Starting lineup",
    exact: true,
  });
  await lineupToggle.click();
  await expect(lineupToggle).toHaveAttribute("aria-expanded", "true");
  const captain = page.getByRole("checkbox", { name: /Rin/ });
  const tierOne = page.getByRole("checkbox", { name: /Kai/ });
  const tierTwo = page.getByRole("checkbox", { name: /Yuki/ });
  const ex = page.getByRole("checkbox", { name: "EX", exact: true });
  await captain.check();
  await tierOne.check();
  await tierTwo.check();
  await ex.check();
  await expect(captain).toBeDisabled();
  await expect(captain).not.toBeChecked();
  await expect(tierOne).toBeDisabled();
  await expect(tierOne).not.toBeChecked();
  await expect(tierTwo).toBeChecked();
  await ban.click();
  await expect(lineupToggle).toBeDisabled();
  await expect(lineupToggle).toHaveAttribute("aria-expanded", "false");
  await expect(ex).toBeHidden();
  await expect(tierTwo).toBeHidden();
  const nmRow = page.getByRole("listitem").filter({ has: nmAction });
  await expect(nmRow).not.toContainText("Yuki", { useInnerText: true });
  await expect(lineupToggle).toHaveText("Starting lineup");
  await mapSummary.press("Enter");
  await mapNote.fill("Opening ban");
  await mapSummary.click();
  await expect(mapNote).toBeHidden();
  await expect(
    page.getByText("Opening ban", { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await nmAction.getByText("Unmarked", { exact: true }).click();
  await lineupToggle.click();
  await expect(ex).toBeChecked();
  await expect(tierTwo).toBeChecked();
  await ban.click();
  await page.getByRole("tab", { name: "HR", exact: true }).click();
  await radioGroup("HR1").getByText("Pick", { exact: true }).click();
  const selector = page.getByRole("combobox", { name: "Match", exact: true });
  page.once("dialog", (dialog) => dialog.dismiss());
  await selector.selectOption("match-B");
  await expect(selector).toHaveValue("match-A");
  expect(reads).toEqual([]);

  const save = page.getByRole("button", { name: "Save strategy" });
  await save.click();
  await expect(page.getByRole("status")).toContainText("Could not confirm");
  await save.click();
  await expect(save).toBeDisabled();
  expect(writes).toHaveLength(2);
  expect(writes[0]).toEqual(writes[1]);
  expect(writes[1]).toMatchObject({
    fixtureId: "match-A",
    opponentId: "A",
    poolId: "pool",
    poolVersion: 2,
    expectedVersion: 0,
    includesLineups: true,
    maps: [
      {
        entryId: "NM",
        action: "ban",
        note: "Opening ban",
        ex: true,
        playerIds: [403],
      },
      { entryId: "HR", action: "pick", note: "", ex: false, playerIds: [] },
    ],
  });
  await selector.selectOption("match-B");
  await expect(page.getByRole("button", { name: "Reload" })).toHaveAttribute(
    "aria-busy",
    "true",
  );
  await expect(radioGroup("HR1")).toBeVisible();
  await expect(page.getByText("Loading…", { exact: true })).toBeHidden();
  nextRead.resolve();
  await expect(
    page
      .getByText("Opponent B plan", { exact: true })
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(matchNote).toBeHidden();
  await matchSummary.click();
  await expect(matchNote).toHaveValue("Opponent B plan");
  await expect(
    radioGroup("NM1").getByRole("radio", { name: "Unmarked" }),
  ).toBeChecked();
  await mapSummary.click();
  await expect(mapNote).toHaveValue("");
  await lineupToggle.click();
  await expect(tierOne).toBeChecked();
  await expect(tierTwo).not.toBeChecked();
  await expect(ex).not.toBeChecked();
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  ).toBe(true);
  expect(reads).toEqual(["fixtureId=match-B"]);
});
