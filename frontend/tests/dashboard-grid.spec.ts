import { test, expect } from "@playwright/test";

test.beforeEach(async ({ context }) => {
  await context.addCookies([
    { name: "prof_fixture_pin", value: "1", url: "http://127.0.0.1:18763" },
    {
      name: "prof_fixture_authenticated",
      value: "1",
      url: "http://127.0.0.1:18763",
    },
  ]);
  await context.request.get("/dashboard/api/fixture/reset/");
});

test("dashboard fits square cells, wraps spans and fills mobile footers", async ({
  page,
}) => {
  for (const width of [
    320, 390, 451, 452, 460, 844, 960, 961, 1200, 1440, 1920,
  ]) {
    await page.setViewportSize({ width, height: width === 844 ? 390 : 900 });
    await page.goto("/dashboard/");
    await expect(
      page.getByRole("button", { name: "Start", exact: true }),
    ).toBeVisible();
    const layout = await page.locator(".dashboard-grid").evaluate((grid) => {
      const cards = [...grid.querySelectorAll<HTMLElement>(".ui-grid-card")];
      return {
        tracks: getComputedStyle(grid)
          .gridTemplateColumns.split(" ")
          .map(parseFloat),
        gap: parseFloat(getComputedStyle(grid).columnGap),
        width: grid.getBoundingClientRect().width,
        cards: cards.map((card) => {
          const rect = card.getBoundingClientRect();
          return { y: rect.y, height: rect.height, width: rect.width };
        }),
        overflow:
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      };
    });
    const expectedColumns = Math.max(
      1,
      Math.min(
        width <= 960 ? 2 : 5,
        Math.floor((layout.width + layout.gap) / (200 + layout.gap)),
      ),
    );
    expect(layout.tracks.length).toBe(expectedColumns);
    expect(layout.tracks[0]).toBeGreaterThanOrEqual(199.9);
    for (const card of layout.cards)
      expect(Math.abs(card.height - layout.tracks[0])).toBeLessThan(0.1);
    expect(layout.cards[0].width).toBeCloseTo(layout.cards[1].width);
    if (width > 960 && expectedColumns > 1)
      expect(layout.cards[0].width).toBeGreaterThan(layout.cards[2].width * 2);
    else expect(layout.cards[0].width).toBeCloseTo(layout.cards[2].width);
    if (width > 960 && expectedColumns === 5)
      expect(new Set(layout.cards.map((card) => card.y)).size).toBe(1);
    else if (width <= 960) {
      expect(layout.cards[1].y).toBeGreaterThan(layout.cards[0].y);
      for (const footer of await page.locator(".ui-grid-card > footer").all()) {
        const fit = await footer.evaluate((element) => {
          const rect = element.getBoundingClientRect();
          return [...element.children].every(
            (child) =>
              Math.abs(child.getBoundingClientRect().width - rect.width) < 1,
          );
        });
        expect(fit).toBe(true);
      }
    }
    expect(layout.overflow).toBe(false);
    const balanceFit = await page
      .locator(".dashboard-balance")
      .evaluate((card) => {
        const body = card.querySelector(".container__body")!;
        const footer = card.querySelector("footer")!.getBoundingClientRect();
        const button = card
          .querySelector("footer button")!
          .getBoundingClientRect();
        const bounds = card.getBoundingClientRect();
        return (
          body.scrollWidth <= body.clientWidth &&
          button.height <= 64 &&
          footer.bottom <= bounds.bottom &&
          button.left >= bounds.left &&
          button.right <= bounds.right
        );
      });
    expect(balanceFit).toBe(true);
    if (width === 390 || width === 961 || width === 1440)
      await page.screenshot({
        path: `../.codex/previews/dashboard-grid-${width}.png`,
        fullPage: true,
      });
  }
});

test("long body scrolls independently and footer submits the selected body form", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard/");
  await page.getByRole("tab", { name: "Take a Job", exact: true }).click();
  const action = page.locator(".dashboard-action");
  await page
    .getByRole("textbox", { name: "LinkedIn job posting URL" })
    .fill("https://www.linkedin.com/jobs/view/123");
  await action.locator("form").evaluate((form) => {
    const content = document.createElement("p");
    content.textContent = "Long body content. ".repeat(300);
    form.append(content);
  });
  await action.scrollIntoViewIfNeeded();
  const before = await action.evaluate((card) => ({
    header: card.querySelector("header")!.getBoundingClientRect().y,
    footer: card.querySelector("footer")!.getBoundingClientRect().y,
  }));
  const body = action.locator(".container__body");
  await body.focus();
  await body.press("End");
  await expect
    .poll(() => body.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0);
  const after = await action.evaluate((card) => ({
    header: card.querySelector("header")!.getBoundingClientRect().y,
    footer: card.querySelector("footer")!.getBoundingClientRect().y,
  }));
  expect(after).toEqual(before);
  await page
    .getByRole("button", { name: "Submit job link", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Stop on this site" }),
  ).toBeVisible();
});

test("grid responds to container resizing without remounting controls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto("/dashboard/");
  const start = page.getByRole("button", { name: "Start", exact: true });
  await start.focus();
  const grid = page.locator(".dashboard-grid");
  for (const [width, columns] of [
    [1200, 5],
    [1095, 4],
    [872, 4],
    [871, 3],
    [648, 3],
    [647, 2],
    [424, 2],
    [423, 1],
    [190, 1],
  ]) {
    await grid.evaluate((element, size) => {
      element.style.maxWidth = `${size}px`;
    }, width);
    await expect
      .poll(() =>
        grid.evaluate(
          (element) =>
            getComputedStyle(element).gridTemplateColumns.split(" ").length,
        ),
      )
      .toBe(columns);
    await expect
      .poll(() =>
        grid.evaluate((element) => {
          const css = getComputedStyle(element);
          return Math.abs(
            parseFloat(css.gridAutoRows) - parseFloat(css.gridTemplateColumns),
          );
        }),
      )
      .toBeLessThan(0.1);
    await expect(start).toBeFocused();
  }
});

test("active mobile footer remains inside square rows near the wrapping threshold", async ({
  page,
}) => {
  await page.setViewportSize({ width: 452, height: 900 });
  await page.goto("/dashboard/");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Stop on this site" }),
  ).toBeVisible();
  const fits = await page.locator(".dashboard-action").evaluate((card) => {
    const body = card.querySelector(".container__body")!;
    const footer = card.querySelector("footer")!.getBoundingClientRect();
    return (
      footer.bottom <= card.getBoundingClientRect().bottom &&
      body.clientHeight > 0
    );
  });
  expect(fits).toBe(true);
});
