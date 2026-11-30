import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("**/pickem/fixtures/fixture", (route) =>
    route.fulfill({ json: {} }),
  );
});

test("allows opening at kickoff and rejects a later deadline", async ({
  page,
}) => {
  await page.goto("/pickem-admin");
  await page.getByText("M1", { exact: true }).click();
  const time = page.getByLabel("Pick deadline: time (HH:mm)");
  const open = page.getByRole("button", { name: "Open predictions" });
  await expect(
    page.getByRole("link", { name: "Fixtures & results" }),
  ).toHaveClass("button secondary");
  await expect(open).toBeEnabled();
  await time.fill("20:01");
  await expect(open).toBeDisabled();
  await expect(page.getByRole("alert")).toContainText("match start");
  await time.fill("20:00");
  await expect(open).toBeEnabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
  const request = page.waitForRequest("**/pickem/fixtures/fixture");
  await open.click();
  expect((await request).postDataJSON()).toMatchObject({
    action: "open",
    closesAt: "2040-01-05T12:00:00.000Z",
    fixtureVersion: 3,
  });
});

test("opens selected eligible matches in the displayed round", async ({
  page,
}) => {
  await page.route("**/pickem/fixtures", (route) =>
    route.fulfill({ json: { opened: 2 } }),
  );
  await page.goto("/pickem-admin?bulk");
  await page.getByRole("checkbox", { name: "Select match M3" }).check();
  await page.getByRole("combobox", { name: "Rounds" }).selectOption("round");
  const submit = page.getByRole("button", {
    name: /Open selected predictions/,
  });
  await expect(submit).toBeDisabled();
  await expect(
    page.getByRole("checkbox", { name: "Select match M4" }),
  ).toHaveCount(0);
  await page
    .getByRole("checkbox", { name: "Select all eligible matches" })
    .check();
  await expect(
    page.getByRole("checkbox", { name: "Select match M1" }),
  ).toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: "Select match M2" }),
  ).toBeChecked();
  await page.getByRole("checkbox", { name: "Allow score predictions" }).check();
  const request = page.waitForRequest("**/pickem/fixtures");
  await submit.click();
  expect((await request).postDataJSON()).toEqual({
    fixtures: [
      { fixtureId: "fixture", fixtureVersion: 3 },
      { fixtureId: "fixture-2", fixtureVersion: 5 },
    ],
    scoreEnabled: true,
  });
  await expect(page.getByRole("status")).toHaveText(
    "Opened predictions for 2 matches.",
  );
  await expect(submit).toBeDisabled();
});

test("requires a strictly earlier instant to tighten an open window", async ({
  page,
}) => {
  await page.goto("/pickem-admin?active");
  await page.getByText("M1", { exact: true }).click();
  const time = page.getByLabel("Pick deadline: time (HH:mm)");
  const tighten = page.getByRole("button", { name: "Set earlier deadline" });
  await expect(tighten).toBeDisabled();
  await time.fill("19:01");
  await expect(tighten).toBeDisabled();
  await expect(page.getByRole("alert")).toContainText("current deadline");
  await expect(page.getByRole("button", { name: "Close now" })).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "Void predictions" }),
  ).toBeEnabled();
  await time.fill("19:00");
  await expect(tighten).toBeDisabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await time.fill("18:59");
  await expect(tighten).toBeEnabled();
  const request = page.waitForRequest("**/pickem/fixtures/fixture");
  await tighten.click();
  expect((await request).postDataJSON()).toMatchObject({
    action: "tighten",
    closesAt: "2040-01-05T10:59:00.000Z",
    windowId: "window",
    expectedVersion: 4,
  });
});
