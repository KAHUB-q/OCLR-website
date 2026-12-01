import { expect, test, type Page, type Route } from "@playwright/test";

const matchesUrl = "**/api/admin/tournaments/synthetic/matches";
const first = {
  id: "00000000-0000-4000-8000-000000000020",
  name: "Group matches",
};
const second = {
  id: "00000000-0000-4000-8000-000000000021",
  name: "Second round",
};

async function refreshRounds(page: Page, rounds: (typeof first)[]) {
  await page.evaluate(
    (detail) =>
      window.dispatchEvent(new CustomEvent("synthetic-rounds", { detail })),
    rounds,
  );
}

async function openForm(page: Page, query: string) {
  await page.goto("/stage-groups?saved&schedule" + query);
  await page
    .getByRole("tab", { name: "Automatic group schedule", exact: true })
    .click();
  await page.getByLabel("Schedule start date").fill("2026-12-05");
  await page.getByLabel("Schedule end date").fill("2026-12-06");
  await page.getByLabel("Match time 1").fill("19:30");
  return {
    round: page.getByRole("combobox", { name: "Competition round" }),
    preview: page.getByRole("button", { name: "Preview group schedule" }),
  };
}

test("shows the scheduling time zone together on a separate line", async ({
  page,
}) => {
  await page.goto(
    "/stage-groups?saved&schedule&locale=zh-Hant&time-zone=Asia%2FHong_Kong",
  );
  await page.getByRole("tab", { name: "小組賽自動排程", exact: true }).click();
  const zone = page.locator(".group-scheduler-time-zone > bdi");
  await expect(zone).toHaveText("Asia/Hong_Kong (UTC+8)");
  expect(
    await zone.evaluate((element) => {
      const help = element.closest("p")!;
      const text = document.createRange();
      text.selectNodeContents(element);
      const rules = document.createRange();
      rules.selectNodeContents(help.firstChild!);
      const zone = text.getBoundingClientRect();
      const bounds = help.getBoundingClientRect();
      return {
        lines: text.getClientRects().length,
        belowRules: zone.top >= rules.getBoundingClientRect().bottom,
        fits: zone.left >= bounds.left && zone.right <= bounds.right,
      };
    }),
  ).toEqual({ lines: 1, belowRules: true, fits: true });
});

test("uses the first added round and keeps a valid manual choice on refresh", async ({
  page,
}) => {
  const requests: Record<string, unknown>[] = [];
  await page.route(matchesUrl, async (route) => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({
      json: {
        matches: [],
        timeZone: "Asia/Taipei",
        fingerprint: "a".repeat(64),
      },
    });
  });
  const { round, preview } = await openForm(page, "&empty-rounds");
  await expect(preview).toBeDisabled();
  await refreshRounds(page, [first, second]);
  await expect(round).toHaveValue(first.id);
  await expect(preview).toBeEnabled();
  await round.selectOption(second.id);
  await refreshRounds(page, [first, { ...second, name: "Renamed round" }]);
  await expect(round).toHaveValue(second.id);
  await preview.click();
  const result = page.getByText("All group pairings already have fixtures.");
  await expect(result).toBeVisible();
  expect(requests[0]).toMatchObject({
    roundId: second.id,
    times: ["19:30", "21:00", "22:00"],
  });
  await refreshRounds(page, []);
  await expect(preview).toBeDisabled();
  await expect(result).toHaveCount(0);
  await refreshRounds(page, [first]);
  await expect(round).toHaveValue(first.id);
  await expect(preview).toBeEnabled();
  await expect(result).toHaveCount(0);
});

test("previews and confirms the replacement round even when the old response arrives last", async ({
  page,
}) => {
  let oldRequest: Route | undefined;
  const requests: Record<string, unknown>[] = [];
  const fingerprint = "b".repeat(64);
  await page.route(matchesUrl, async (route) => {
    const body = route.request().postDataJSON();
    requests.push(body);
    if (body.roundId === first.id) {
      oldRequest = route;
      return;
    }
    await route.fulfill({
      json:
        body.action === "preview_group_schedule"
          ? {
              fingerprint,
              timeZone: "Asia/Taipei",
              matches: [
                {
                  group: "Second round pairing",
                  homeTeamId: "00000000-0000-4000-8000-000000000001",
                  awayTeamId: "00000000-0000-4000-8000-000000000002",
                  scheduledAt: "2026-12-05T11:30:00.000Z",
                  position: 1,
                },
              ],
            }
          : {},
    });
  });
  const { round, preview } = await openForm(page, "");
  await preview.click();
  await expect.poll(() => Boolean(oldRequest)).toBe(true);
  await refreshRounds(page, [second]);
  await expect(round).toHaveValue(second.id);
  await expect(preview).toBeEnabled();
  await preview.click();
  await expect(
    page.getByText("Second round pairing", { exact: false }),
  ).toBeVisible();
  const oldResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/matches") &&
      response.request().postDataJSON().roundId === first.id,
  );
  await oldRequest!.fulfill({
    status: 409,
    json: { error: "Old round was removed." },
  });
  await (await oldResponse).finished();
  await page.getByRole("button", { name: "Create group matches" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirm", exact: true })
    .click();
  await expect(
    page.getByText("Group matches created.", { exact: false }),
  ).toBeVisible();
  await expect(page.getByText("Old round was removed.")).toHaveCount(0);
  const currentFields = {
    roundId: second.id,
    startDate: "2026-12-05",
    endDate: "2026-12-06",
    times: ["19:30", "21:00", "22:00"],
  };
  expect(requests).toMatchObject([
    { action: "preview_group_schedule", roundId: first.id },
    { action: "preview_group_schedule", ...currentFields },
    {
      action: "create_group_schedule",
      ...currentFields,
      expectedFingerprint: fingerprint,
      confirmed: true,
    },
  ]);
});
