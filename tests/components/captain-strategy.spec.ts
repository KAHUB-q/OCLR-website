import { expect, test } from "@playwright/test";
import type {
  CaptainStrategyCommand,
  CaptainStrategyWorkspace,
} from "../../src/lib/captain-strategy-model";

const strategy: CaptainStrategyWorkspace = {
  team: { id: "home", name: "Home" },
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
      return route.fulfill({
        json: {
          ...strategy,
          fixtureId: "match-B",
          plan: { version: 1, notes: "Opponent B plan", maps: [] },
        },
      });
    },
  );
  await page.goto("/captain-strategy");
  const radioGroup = (slot: string) =>
    page.getByRole("radiogroup", { name: `${slot} · Strategy` });
  await radioGroup("NM1").getByText("Ban", { exact: true }).click();
  await page.getByLabel("NM1 · Map note").fill("Opening ban");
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
    maps: [
      { entryId: "NM", action: "ban", note: "Opening ban" },
      { entryId: "HR", action: "pick", note: "" },
    ],
  });
  await selector.selectOption("match-B");
  await expect(page.getByLabel("Match strategy notes")).toHaveValue(
    "Opponent B plan",
  );
  await expect(
    radioGroup("NM1").getByRole("radio", { name: "Unmarked" }),
  ).toBeChecked();
  await expect(page.getByLabel("NM1 · Map note")).toHaveValue("");
  expect(reads).toEqual(["fixtureId=match-B"]);
});
