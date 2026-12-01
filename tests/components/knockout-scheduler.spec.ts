import { expect, test } from "@playwright/test";

test("random group pairings replace the prior preview before fixtures can be created", async ({
  page,
}) => {
  const requests: { action: string; pairs: string[][] }[] = [];
  const fingerprint = "a".repeat(64);
  await page.route(
    "**/api/admin/tournaments/synthetic/matches",
    async (route) => {
      const body = route.request().postDataJSON();
      requests.push(body);
      await route.fulfill({ json: { fingerprint, matches: [] } });
    },
  );

  await page.goto("/fixture-manager?view=bracket&groups=4");
  await page
    .getByText("Automatic knockout allocation", { exact: true })
    .click();
  const preview = page.getByRole("button", {
    name: "Preview knockout fixtures",
  });
  const create = page.getByRole("button", { name: "Create knockout fixtures" });
  const randomize = page.getByRole("button", {
    name: "Randomize group pairings",
  });
  await preview.click();
  await expect(create).toBeVisible();

  await page.evaluate(() => {
    Math.random = () => 0.9;
  });
  await randomize.click();
  await expect(
    page.getByRole("combobox", { name: "Group pairings" }),
  ).toHaveValue("2");
  await expect(create).toHaveCount(0);
  expect(requests).toHaveLength(1);

  await preview.click();
  await create.click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirm", exact: true })
    .click();
  await expect(page.getByText("Knockout fixtures created.")).toBeVisible();
  const drawn = [
    ["A", "D"],
    ["B", "C"],
  ];
  expect(requests).toMatchObject([
    {
      action: "preview_knockout",
      pairs: [
        ["A", "B"],
        ["C", "D"],
      ],
    },
    { action: "preview_knockout", pairs: drawn },
    {
      action: "create_knockout",
      pairs: drawn,
      expectedFingerprint: fingerprint,
    },
  ]);

  await page.goto("/fixture-manager?view=bracket&groups=2");
  await page
    .getByText("Automatic knockout allocation", { exact: true })
    .click();
  await expect(
    page.getByRole("combobox", { name: "Group pairings" }),
  ).toHaveValue("0");
  await expect(randomize).toHaveCount(0);
});
