import { expect, test } from "@playwright/test";

test.use({
  hasTouch: true,
  isMobile: true,
  viewport: { width: 390, height: 844 },
});

test.beforeEach(async ({ context }) => {
  const url = "http://127.0.0.1:18763";
  await context.addCookies([
    { name: "prof_fixture_pin", value: "1", url },
    { name: "prof_fixture_authenticated", value: "1", url },
  ]);
  await context.request.get("/dashboard/api/fixture/reset/");
});

test("Profile mobile scroll remains native and settles on the next slide", async ({
  browserName,
  context,
  page,
}) => {
  await page.goto("/dashboard/profile/");
  await expect(
    page.getByRole("textbox", { name: "Name", exact: true }),
  ).toHaveValue("Jane Doe");
  const viewport = page.locator(".profile-form");
  const education = viewport.locator(".profile-slide").nth(1);
  const target = await education.evaluate((slide) => {
    const form = slide.closest("form")!;
    return (
      form.scrollTop +
      slide.getBoundingClientRect().top -
      form.getBoundingClientRect().top -
      (parseFloat(getComputedStyle(form).scrollPaddingBlockStart) || 0)
    );
  });
  if (browserName === "chromium") {
    const cdp = await context.newCDPSession(page);
    const x = 8;
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y: 680 }],
    });
    try {
      for (const y of [630, 545, 460, 375, 290, 205, 120]) {
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x, y }],
        });
      }
      await expect
        .poll(() => viewport.evaluate((form) => form.scrollTop))
        .toBeGreaterThan(100);
    } finally {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    }
  } else {
    // Mobile WebKit exposes taps in Playwright. Check native snap from a scroll request.
    await viewport.evaluate((form, offset) => {
      form.scrollTo({ top: offset * 0.85, behavior: "smooth" });
    }, target);
  }
  await expect
    .poll(async () =>
      viewport.evaluate(
        (form, offset) => Math.abs(form.scrollTop - offset),
        target,
      ),
    )
    .toBeLessThan(2);
  await expect(
    page.getByRole("heading", { name: "Education" }),
  ).toBeInViewport();
});

test("Jobs mobile loading keeps the toolbar and a scrollable results column", async ({
  page,
}) => {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/dashboard\/api\/jobs\/\?/, async (route) => {
    await ready;
    await route.continue();
  });
  await page.goto("/dashboard/jobs/");
  const sort = page.getByRole("button", { name: "Sort by: Score" });
  const grid = page.locator(".jobs-grid").first();
  let topDuringLoad = 0;
  try {
    await expect(sort).toBeDisabled();
    await expect(grid.locator("[data-job-placeholder]")).toHaveCount(2);
    topDuringLoad = (await grid.boundingBox())!.y;
  } finally {
    release();
  }
  await expect(sort).toBeEnabled();
  const cards = grid.locator("[data-job-id]");
  await expect(cards).toHaveCount(2);
  expect((await grid.boundingBox())!.y).toBeCloseTo(topDuringLoad, 0);
  const [first, second] = await cards.evaluateAll((items) =>
    items.map((item) => {
      const { left, bottom, top } = item.getBoundingClientRect();
      return { left, bottom, top };
    }),
  );
  expect(second.left).toBeCloseTo(first.left, 0);
  expect(second.top).toBeGreaterThan(first.bottom);
  await cards.last().scrollIntoViewIfNeeded();
  await expect(cards.last()).toBeInViewport();
});
