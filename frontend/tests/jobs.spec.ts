import { expect, test } from "@playwright/test";

test("job cards preserve layout, disclosures, details, and document composers", async ({
  page,
  context,
}) => {
  const url = "http://127.0.0.1:18763";
  await context.addCookies([
    { name: "prof_fixture_pin", value: "1", url },
    { name: "prof_fixture_authenticated", value: "1", url },
  ]);
  await context.request.get("/dashboard/api/fixture/reset/");
  const original = await context.request.get("/dashboard/api/jobs/");
  const { jobs } = await original.json();
  jobs[0].qualifications_text = Array.from(
    { length: 10 },
    (_, index) => `* Requirement ${index + 1}`,
  ).join("\n");
  jobs[0].company_research_content = {
    core_mission: "Build useful software.",
    strategic_angle: "Lead with your Python experience.",
  };
  jobs[0].applicants_display = "24 applicants";
  jobs.push(
    { ...jobs[1], id: 44, title: "Third job", score: 80 },
    { ...jobs[1], id: 45, title: "Fourth job", score: 70, salary: "$250k" },
    { ...jobs[1], id: 46, title: "Past job", is_available: false },
  );
  let releaseJobs!: () => void;
  const jobsReady = new Promise<void>((resolve) => {
    releaseJobs = resolve;
  });
  await page.route(/\/dashboard\/api\/jobs\/\?/, async (route) => {
    await jobsReady;
    await route.fulfill({ json: { jobs } });
  });
  await page.route("**/dashboard/api/jobs/decline/", async (route) => {
    jobs[1].paid = 2;
    await route.fulfill({ json: { ok: true } });
  });

  await page.setViewportSize({ width: 1920, height: 900 });
  await page.addInitScript(() => {
    const animate = HTMLElement.prototype.animate;
    HTMLElement.prototype.animate = function (...args) {
      if (this.matches("[data-job-placeholder] .jobs-result-paint")) {
        const dataset = document.documentElement.dataset;
        dataset.placeholderReveals = String(Number(dataset.placeholderReveals ?? 0) + 1);
      }
      return animate.apply(this, args);
    };
  });
  await page.goto("/dashboard/jobs/");
  const pause = await page.addStyleTag({
    content: ".jobs-result-paint[data-loading-handoff] > * { animation-play-state: paused !important; }",
  });
  const gridLocator = page.locator(".jobs-grid").first();
  let loadingTop = 0;
  try {
    await expect(page.getByRole("heading", { name: "Your Jobs" })).toBeVisible();
    await expect(page.locator(".jobs-grid .prof-job .container__body .ui-skeleton"))
      .toHaveCount(2);
    await expect(page.getByRole("button", { name: "Sort by: Score" })).toBeDisabled();
    await expect(page.locator("html")).toHaveAttribute("data-placeholder-reveals", "2");
    loadingTop = (await gridLocator.boundingBox())!.y;
  } finally {
    releaseJobs();
  }
  const card = page.locator("[data-job-id='42']");
  const second = page.locator("[data-job-id='43']");
  const below = page.locator("[data-job-id='44']");
  const otherColumn = page.locator("[data-job-id='45']");
  await expect(gridLocator.locator("[data-job-id] .jobs-placeholder")).toHaveCount(2);
  expect((await gridLocator.boundingBox())!.y).toBeCloseTo(loadingTop, 0);
  const firstSlot = (await card.boundingBox())!;
  const secondSlot = (await second.boundingBox())!;
  expect(secondSlot.x).toBeGreaterThan(firstSlot.x + firstSlot.width);
  expect(secondSlot.y).toBeCloseTo(firstSlot.y, 0);
  expect((await below.boundingBox())!.y).toBeGreaterThan(firstSlot.y + firstSlot.height);
  expect((await card.locator(".jobs-placeholder").boundingBox())!.y).toBeCloseTo(firstSlot.y, 0);
  await pause.evaluate((style) => style.remove());
  await expect(gridLocator.locator("[data-job-id] .jobs-placeholder")).toHaveCount(0);
  await expect(card.getByText("24 applicants")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const gap = await page
    .locator(".jobs-grid")
    .first()
    .evaluate((grid) => parseFloat(getComputedStyle(grid).rowGap));
  const rightColumnGap = async () => {
    const upper = (await second.boundingBox())!;
    return (await otherColumn.boundingBox())!.y - upper.y - upper.height;
  };
  await expect.poll(rightColumnGap).toBeCloseTo(gap, 0);
  const originalBelow = (await below.boundingBox())!;
  const originalOther = (await otherColumn.boundingBox())!;
  const firstBounds = (await card.boundingBox())!;
  const grid = (await page.locator(".jobs-grid").first().boundingBox())!;
  const main = (await page.getByRole("main").boundingBox())!;
  await expect(page.getByRole("contentinfo")).toHaveCount(0);
  expect(grid.width).toBeCloseTo(1200, 0);
  expect(grid.x + grid.width / 2).toBeCloseTo(main.x + main.width / 2, 0);
  expect(originalBelow.x).toBeCloseTo(firstBounds.x, 0);
  expect(originalOther.x).toBeGreaterThan(firstBounds.x);
  const more = card.getByRole("button", { name: "More" });
  await expect(more).toHaveAttribute("data-control-size", "micro");
  await expect(more.locator(".glass-transparent")).toHaveCount(1);
  await more.click();
  await expect(
    card.getByText("Lead with your Python experience."),
  ).toBeVisible();
  await expect
    .poll(
      async () =>
        (await below.boundingBox())!.y - (await card.boundingBox())!.y,
    )
    .toBeGreaterThan(originalBelow.y - firstBounds.y + 50);
  await expect.poll(rightColumnGap).toBeCloseTo(gap, 0);
  await card.getByRole("button", { name: "Less" }).click();
  await card.getByRole("button", { name: "More" }).click();
  await expect(card.getByRole("button", { name: "Less" })).toHaveAttribute(
    "aria-expanded",
    "true",
  );

  const company = card.getByRole("button", {
    name: "View company information for Example Company",
  });
  await company.click();
  await expect(
    page
      .getByRole("dialog", { name: "Company Info" })
      .getByText("Build useful software."),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(company).toBeFocused();
  const info = card.getByRole("button", { name: /View analysis/ });
  await expect(info).toHaveClass(/glass-transparent/);
  await expect(info).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await info.click();
  const analysis = page.getByRole("dialog", { name: "Analysis" });
  await expect(analysis.getByText("Strong match")).toBeVisible();
  await expect(analysis.getByText("Prof Consultant")).toBeVisible();
  await analysis.getByRole("button", { name: "Close" }).click();

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(async () => (await card.boundingBox())!.x)
    .toBeCloseTo((await below.boundingBox())!.x, 0);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  const coverButton = card.getByRole("button", { name: "Cover Letter", exact: true });
  const resumeButton = card.getByRole("button", { name: "Resume", exact: true });
  await expect(coverButton.locator("svg")).toHaveCount(0);
  await expect(resumeButton.locator("svg")).toHaveCount(0);
  await expect
    .poll(async () => (await coverButton.boundingBox())!.y)
    .toBeCloseTo((await resumeButton.boundingBox())!.y, 0);
  for (const name of ["Cover Letter", "Resume"]) {
    const trigger = card.getByRole("button", { name, exact: true });
    await trigger.click();
    const dialog = page.getByRole("dialog", { name, exact: true });
    const input = dialog.getByRole("textbox", { name: "Revision instruction" });
    await expect(input).toHaveClass(/ui-expandable-input/);
    await input.fill("Shorten the introduction.");
    await input.press("Shift+Enter");
    await expect(input).toHaveValue("Shorten the introduction.\n");
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }

  await card.getByRole("button", { name: "Cover Letter", exact: true }).click();
  const letter = page.getByRole("dialog", { name: "Cover Letter" });
  await letter
    .getByRole("button", { name: "Edit document", exact: true })
    .click();
  await letter
    .getByRole("textbox", { name: "Document content" })
    .fill("Unsaved letter");
  await letter.getByRole("button", { name: "Close", exact: true }).click();
  const confirmation = page.getByRole("dialog", { name: "Save your changes?" });
  await confirmation.getByRole("button", { name: "Keep editing" }).click();
  await expect(
    letter.getByRole("textbox", { name: "Document content" }),
  ).toHaveValue("Unsaved letter");
  await letter.getByRole("button", { name: "Close", exact: true }).click();
  await confirmation.getByRole("button", { name: "Discard" }).click();
  await expect(letter).toHaveCount(0);

  await page
    .locator("[data-job-id='43']")
    .getByRole("button", { name: "Decline", exact: true })
    .click();
  await expect(page.locator("[data-job-id='43']")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Show declined/expired jobs" })
    .click();
  await expect(
    page
      .locator("[data-job-id='43']")
      .getByRole("button", { name: "Declined", exact: true }),
  ).toBeDisabled();
  await expect(
    page
      .locator("[data-job-id='46']")
      .getByRole("button", { name: /View analysis/ }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Sort by: Score" }).click();
  const sortList = page.getByRole("listbox", { name: "Sort by: Score" });
  await expect(sortList.getByRole("option", { name: "Score" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(sortList).not.toContainText("✓");
  await page.getByRole("option", { name: "Average Salary" }).click();
  await expect(
    page.getByRole("button", { name: "Sort by: Average Salary" }),
  ).toBeVisible();
  await expect(
    page.locator(".jobs-grid").first().locator("[data-job-id]").first(),
  ).toHaveAttribute("data-job-id", "45");
});
