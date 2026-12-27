import { test, expect } from "@playwright/test";

test.beforeEach(async ({ context, page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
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

test("dashboard fits desktop square cells, content-sized mobile rows and full footers", async ({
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
          return {
            y: rect.y,
            height: rect.height,
            width: rect.width,
            minimumHeight: parseFloat(getComputedStyle(card).minBlockSize),
          };
        }),
        overflow:
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      };
    });
    const minColumnWidth = width <= 960 ? 132 : 200;
    const expectedColumns = Math.max(
      1,
      Math.min(
        width <= 960 ? 2 : 5,
        Math.floor((layout.width + layout.gap) / (minColumnWidth + layout.gap)),
      ),
    );
    expect(layout.tracks.length).toBe(expectedColumns);
    expect(layout.tracks[0]).toBeGreaterThanOrEqual(minColumnWidth - 0.1);
    if (width > 960)
      for (const card of layout.cards)
        expect(Math.abs(card.height - layout.tracks[0])).toBeLessThan(0.1);
    expect(layout.cards[0].width).toBeCloseTo(layout.cards[1].width);
    expect(layout.cards).toHaveLength(4);
    const [, , wallet, tips] = layout.cards;
    expect(tips.width).toBeCloseTo(layout.tracks[0], 1);
    expect(wallet.width).toBeCloseTo(tips.width, 1);
    expect(wallet.height).toBeCloseTo(tips.height, 1);
    if (width >= 460 && width <= 960) {
      expect(tips.height).toBeCloseTo(Math.max(tips.width, tips.minimumHeight), 1);
    }
    if (expectedColumns > 1)
      expect(layout.cards[0].width).toBeGreaterThan(wallet.width * 2);
    else expect(layout.cards[0].width).toBeCloseTo(wallet.width);
    if (width > 960 && expectedColumns === 5) {
      expect(new Set(layout.cards.slice(0, 3).map((card) => card.y)).size).toBe(
        1,
      );
      expect(tips.y).toBeGreaterThan(layout.cards[2].y);
    } else if (width <= 960) {
      expect(layout.cards[1].y).toBeGreaterThan(layout.cards[0].y);
      expect(expectedColumns).toBe(2);
      expect(tips.y).toBeCloseTo(wallet.y, 1);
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
    const tipsNavigation = page.getByRole("group", { name: "Tip navigation" });
    const navigation = await tipsNavigation.evaluate((bar) => {
      const [previous, capsule, next] = Array.from(bar.children, (element) =>
        element.getBoundingClientRect(),
      );
      return {
        fits: bar.scrollWidth <= bar.clientWidth,
        heights: [previous.height, capsule.height, next.height],
        gaps: [capsule.left - previous.right, next.left - capsule.right],
      };
    });
    expect(navigation.fits).toBe(true);
    expect(navigation.heights).toEqual([44, 44, 44]);
    const actionGap = parseFloat(
      await page
        .locator(".dashboard-action .ui-card-footer")
        .evaluate((footer) => getComputedStyle(footer).columnGap),
    );
    expect(actionGap).toBe(8);
    for (const gap of navigation.gaps) expect(gap).toBeCloseTo(actionGap, 1);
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
    await expect
      .poll(() =>
        page.locator(".dashboard-action [role=tablist]").evaluate((rail) => {
          const selected = rail.querySelector<HTMLElement>(
            '[aria-selected="true"]',
          )!;
          return Math.abs(
            parseFloat(
              (rail as HTMLElement).style.getPropertyValue(
                "--active-indicator-width",
              ),
            ) - selected.offsetWidth,
          );
        }),
      )
      .toBeLessThan(1);
    if (width === 390 || width === 961 || width === 1440)
      await page.screenshot({
        path: `../.codex/previews/dashboard-grid-${width}.png`,
        fullPage: true,
      });
  }
});

test("tips wrap in both directions and keep focus during rapid navigation", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/dashboard/");
  const card = page.locator(".dashboard-tips");
  const activeTip = card
    .getByRole("status")
    .locator(".ui-motion-swap__face:not([aria-hidden])");
  const previous = card.getByRole("button", { name: "Previous tip" });
  const next = card.getByRole("button", { name: "Next tip" });

  await expect(activeTip).toHaveText("Update your personal details in Profile.");
  await previous.press("Enter");
  await expect(activeTip).toHaveText(
    "Find your tailored resumes and cover letters in Jobs.",
  );
  await expect(previous).toBeFocused();
  await next.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(activeTip).toHaveText(
    "Set your search preferences in Find Jobs settings.",
  );
  const capsule = card.getByRole("img", { name: "Tip 2 of 4" });
  await expect(capsule).toBeVisible();
  const dots = capsule.locator(".dashboard-tips__dot");
  await expect(dots).toHaveCount(4);
  await expect(dots.nth(1)).toHaveAttribute("data-current", "");
  const [inactive, active] = await capsule.evaluate((element) => {
    const style = getComputedStyle(element);
    return ["--color-gray6", "--color-gray12"].map((token) =>
      style.getPropertyValue(token).trim(),
    );
  });
  await expect(dots.nth(0)).toHaveCSS("background-color", inactive);
  await expect(dots.nth(1)).toHaveCSS("background-color", active);
  expect((await dots.nth(1).boundingBox())!.width).toBeCloseTo(
    (await dots.nth(0).boundingBox())!.width,
    1,
  );
  await expect(next).toBeFocused();
});

test.describe("mobile Tips", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 900 },
  });

  test("horizontal swipes change tips and vertical swipes scroll longer tips", async ({
    page,
    context,
  }) => {
    await page.goto("/dashboard/");
    const card = page.locator(".dashboard-tips");
    const content = card.getByRole("status");
    const body = card.locator(".container__body");
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const cdp = await context.newCDPSession(page);
    const swipe = async (dx: number, dy: number, cancelled = false) => {
      const box = (await body.boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height * 0.75;
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y }],
      });
      for (const fraction of [0.35, 1]) {
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x: x + dx * fraction, y: y + dy * fraction }],
        });
      }
      await cdp.send("Input.dispatchTouchEvent", {
        type: cancelled ? "touchCancel" : "touchEnd",
        touchPoints: [],
      });
    };

    await expect(content).toContainText("Update your personal details");
    const threeLineHeights = await content
      .locator(".ui-motion-swap__face:not([aria-hidden])")
      .evaluate((face) => {
        const threeLines = document.createElement("span");
        threeLines.textContent = "One";
        threeLines.append(document.createElement("br"), "Two");
        threeLines.append(document.createElement("br"), "Three");
        const text = face.firstChild!;
        face.replaceChild(threeLines, text);
        const viewport = face.closest(".container__body")!;
        const heights = {
          content: viewport.scrollHeight,
          viewport: viewport.clientHeight,
        };
        face.replaceChild(text, threeLines);
        return heights;
      });
    expect(threeLineHeights.content).toBe(threeLineHeights.viewport);
    await body.scrollIntoViewIfNeeded();
    await swipe(-65, 0);
    await expect(card.getByRole("img", { name: "Tip 2 of 4" })).toBeVisible();
    await swipe(-65, 0, true);
    await expect(card.getByRole("img", { name: "Tip 2 of 4" })).toBeVisible();
    await swipe(65, 0);
    await expect(card.getByRole("img", { name: "Tip 1 of 4" })).toBeVisible();

    const cardHeight = (await card.boundingBox())!.height;
    const footer = card.locator("footer");
    const footerTop = (await footer.boundingBox())!.y;
    const bodyTop = (await body.boundingBox())!.y;
    expect(cardHeight).toBeLessThan(256);
    await content
      .locator(".ui-motion-swap__face:not([aria-hidden])")
      .evaluate((face) => {
        face.append(" This tip has more details to read.".repeat(45));
      });
    await expect(body).toHaveAttribute("data-scroll-needed", "");
    expect((await body.boundingBox())!.y).toBeCloseTo(bodyTop, 1);
    const cardBox = (await card.boundingBox())!;
    const bodyBox = (await body.boundingBox())!;
    expect(bodyBox.x + bodyBox.width).toBeLessThan(cardBox.x + cardBox.width);
    await swipe(0, -70);
    await expect
      .poll(() => body.evaluate((element) => element.scrollTop))
      .toBeGreaterThan(0);
    await expect(card.getByRole("img", { name: "Tip 1 of 4" })).toBeVisible();
    expect((await card.boundingBox())!.height).toBeCloseTo(cardHeight, 1);
    expect((await footer.boundingBox())!.y).toBeCloseTo(footerTop, 1);
    await swipe(-65, 0);
    await expect(card.getByRole("img", { name: "Tip 2 of 4" })).toBeVisible();
    await expect
      .poll(() => body.evaluate((element) => element.scrollTop))
      .toBe(0);
  });
});

test("long body scrolls independently and footer submits the selected body form", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/");
  await page.getByRole("tab", { name: "Find Jobs", exact: true }).press("ArrowRight");
  const action = page.locator(".dashboard-action");
  const takeTab = action.getByRole("tab", { name: "Take a Job", exact: true });
  await expect(takeTab).toBeFocused();
  await expect(takeTab).toHaveAttribute("aria-selected", "true");
  const focusColor = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue("--color-blue").trim(),
  );
  await expect(takeTab).toHaveCSS("outline-color", focusColor);
  const panel = action.getByRole("tabpanel");
  await expect(panel).toHaveAttribute("id", /tabpanel/);
  expect(await takeTab.getAttribute("aria-controls")).toBe(await panel.getAttribute("id"));
  await page
    .getByRole("textbox", { name: "Job link or description" })
    .fill("https://www.linkedin.com/jobs/view/123");
  await action.locator(".container__body").evaluate((form) => {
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
  await expect(body).toHaveAttribute("data-scroll-needed", "");
  const slotSpacing = await action.evaluate((card) => {
    const header = card.querySelector("header")!.getBoundingClientRect();
    const scrollport = card.querySelector(".container__body")!;
    const body = scrollport.getBoundingClientRect();
    const bodyStyle = getComputedStyle(scrollport);
    const startClearance = parseFloat(bodyStyle.paddingBlockStart);
    const endClearance = parseFloat(bodyStyle.paddingBlockEnd);
    const footer = card.querySelector("footer")!.getBoundingClientRect();
    const padding = parseFloat(getComputedStyle(card).paddingBottom);
    return startClearance > 0 && endClearance > 0 && [
      body.top + startClearance - header.bottom,
      footer.top - (body.bottom - endClearance),
      card.getBoundingClientRect().bottom - footer.bottom,
    ].every((gap) => Math.abs(gap - padding) <= 1);
  });
  expect(slotSpacing).toBe(true);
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
    .getByRole("button", { name: "Submit job", exact: true })
    .click();
  const processing = page.getByRole("button", { name: "Processing…", exact: true });
  await expect(processing.locator('[aria-label="Loading"]')).toBeVisible();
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

test("active mobile footer stays inside its content-sized row near the wrapping threshold", async ({
  page,
}) => {
  await page.setViewportSize({ width: 452, height: 900 });
  await page.goto("/dashboard/");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.getByRole("button", { name: "Processing…" })).toBeVisible();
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

test("card headings match and footer controls fill the row", async ({
  page,
}) => {
  for (const width of [320, 452, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/dashboard/");
    await expect(
      page.getByRole("heading", { name: "Hello Jane" }),
    ).toBeVisible();
    const sizes = await page
      .locator(".dashboard-message h1, .dashboard-balance h2")
      .evaluateAll((elements) =>
        elements.map((element) => {
          const css = getComputedStyle(element);
          return `${css.fontSize}/${css.fontWeight}`;
        }),
      );
    expect(new Set(sizes).size).toBe(1);
    expect(sizes[0]).toMatch(/\/600$/);
    await expect(
      page.locator(".dashboard-action > header [role=tablist]"),
    ).toBeVisible();
    await expect(page.locator(".dashboard-action > header h2")).toHaveCount(0);
    const footer = page.locator(".dashboard-action footer");
    await expect(
      footer.getByRole("spinbutton", { name: "Number of jobs" }),
    ).toBeVisible();
    await footer.getByRole("button", { name: "Increase job count" }).click();
    await expect(footer.getByRole("spinbutton")).toHaveValue("2");
    const fit = await footer.evaluate((element) => {
      const form = element.querySelector("form")!.getBoundingClientRect();
      const start = element
        .querySelector('button[type="submit"]')!
        .getBoundingClientRect();
      const stepper = element
        .querySelector(".ui-stepper")!
        .getBoundingClientRect();
      return (
        Math.abs(start.right - form.right) < 1 &&
        start.width > 70 &&
        Math.abs(start.y - stepper.y) < 1
      );
    });
    expect(fit).toBe(true);
    await page.getByRole("tab", { name: "Take a Job", exact: true }).click();
    const input = footer.getByRole("textbox", {
      name: "Job link or description",
    });
    await expect(input).toHaveJSProperty("tagName", "TEXTAREA");
    const linkShell = input.locator("..");
    const send = linkShell.getByRole("button", { name: "Submit job" });
    await expect(send.locator(".ui-glass-button__inset")).toHaveClass(/green-glass/);
    const compact = (await linkShell.boundingBox())!;
    const guidance = page.locator(".dashboard-action-guidance");
    if (width === 1920) await page.emulateMedia({ reducedMotion: "reduce" });
    await input.fill("Product designer responsible for accessible interfaces.\n".repeat(12));
    await expect
      .poll(async () => (await linkShell.boundingBox())!.height)
      .toBeGreaterThan(compact.height);
    await expect(guidance).toHaveCSS("opacity", width > 960 ? "0" : "1");
    const grown = (await linkShell.boundingBox())!;
    if (width > 960) {
      expect(grown.y + grown.height).toBeCloseTo(compact.y + compact.height, 0);
    } else {
      const paragraph = (await guidance.boundingBox())!;
      expect(grown.y).toBeGreaterThan(paragraph.y + paragraph.height);
    }
    if (width === 1920) await expect(guidance).toHaveCSS("filter", "none");
    await linkShell.getByRole("button", { name: "Expand job input" }).click();
    await expect(input).toBeFocused();
    await linkShell.getByRole("button", { name: "Collapse job input" }).click();
    await input.fill(" ");
    await expect(guidance).toHaveCSS("opacity", "1");
    await input.press("Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(input).toBeFocused();
    await expect(input).toHaveCSS("outline-style", "none");
    await expect(linkShell).toHaveCSS("outline-style", "solid");
    await expect(send).toBeDisabled();
  }
});

test("message errors replace the card content and acknowledge inline", async ({
  page,
}) => {
  let acknowledged = false;
  await page.route("**/dashboard/api/mentor/status/**", (route) =>
    route.fulfill({
      json: {
        run: {
          id: "failed-fixture",
          status: "failed",
          acknowledged,
          message: "The search could not finish.",
        },
      },
    }),
  );
  await page.route("**/dashboard/api/mentor/acknowledge/", (route) => {
    acknowledged = true;
    return route.fulfill({ json: { success: true } });
  });
  await page.goto("/dashboard/");
  const message = page.locator(".dashboard-message");
  await expect(message).toHaveClass(/red-glass/);
  await expect(message.getByRole("heading", { name: "Oh!" })).toBeVisible();
  await expect(message.getByRole("alert")).toHaveText(
    "The search could not finish.",
  );
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.screenshot({
    path: "../.codex/previews/dashboard-message-error.png",
    fullPage: true,
  });
  await message.getByRole("button", { name: "OK", exact: true }).click();
  await expect(
    message.getByRole("heading", { name: "Hello Jane" }),
  ).toBeVisible();
  await expect(message).not.toHaveClass(/red-glass/);
});

test("status failure offers Retry without replaying a search", async ({
  page,
}) => {
  let recovered = false,
    starts = 0;
  await page.route("**/dashboard/api/mentor/status/**", (route) =>
    recovered
      ? route.fulfill({ json: { run: { status: "idle" } } })
      : route.fulfill({ status: 503, json: { error: "Status unavailable." } }),
  );
  page.on("request", (request) => {
    if (request.url().includes("/mentor/start/")) starts++;
  });
  await page.goto("/dashboard/");
  const message = page.locator(".dashboard-message");
  await expect(
    message.getByRole("heading", { name: "Please check" }),
  ).toBeVisible();
  recovered = true;
  await message.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(
    message.getByRole("heading", { name: "Hello Jane" }),
  ).toBeVisible();
  expect(starts).toBe(0);
});

test("card headers use 32px controls and full-size decorative emoji", async ({
  page,
}) => {
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/dashboard/");
    const settings = page.getByRole("button", {
      name: "Search preferences",
      exact: true,
    });
    await expect(settings).toBeVisible();
    expect((await settings.boundingBox())!.height).toBe(32);
    await expect(settings).toHaveClass(/blue-glass/);
    const rail = page.locator(".dashboard-action [role=tablist]");
    expect((await rail.boundingBox())!.height).toBe(40);
    const geometry = await rail.evaluate((el) => {
      const railCss = getComputedStyle(el);
      const tab = el.querySelector('[role="tab"]')!;
      const css = getComputedStyle(tab);
      return {
        font: css.fontSize,
        railPadding:
          parseFloat(railCss.paddingLeft) - parseFloat(railCss.paddingTop),
        tabPadding: parseFloat(css.paddingLeft) - parseFloat(css.paddingTop),
        tabHeight: tab.getBoundingClientRect().height,
      };
    });
    expect(geometry).toEqual({
      font: await page.evaluate(() =>
        getComputedStyle(document.documentElement)
          .getPropertyValue("--font-size-sm")
          .trim(),
      ),
      railPadding: 0,
      tabPadding: 10,
      tabHeight: 32,
    });
    const emoji = page.locator(".ui-card-emoji");
    const glyph = emoji.locator(".ui-card-emoji__glyph");
    await expect(emoji).toHaveAttribute("aria-hidden", "true");
    await expect(emoji).not.toHaveAttribute("tabindex");
    await expect(glyph).toHaveCSS("mix-blend-mode", "multiply");
    expect((await glyph.boundingBox())!.width).toBe(32);
    expect((await glyph.boundingBox())!.height).toBe(32);
    await expect(
      page.getByRole("button", { name: "Add funds", exact: true }),
    ).toHaveClass(/glass/);
  }
});

test("message card emoji stays transparent and respects reduced motion", async ({
  page,
}) => {
  const animations: string[] = [];
  page.on("request", (request) => {
    if (/-animated-.*\.png/.test(request.url())) animations.push(request.url());
  });
  await page.goto("/dashboard/");
  const emoji = page.locator(".ui-card-emoji");
  const image = emoji.locator("img");
  await expect(image).toBeVisible();
  await expect
    .poll(() =>
      image.evaluate(
        (img: HTMLImageElement) => img.complete && img.naturalWidth === 64,
      ),
    )
    .toBe(true);
  expect(animations).toEqual([]);
  const still = await image.getAttribute("src");
  await expect(emoji).toHaveCSS("background-image", "none");
  await expect(emoji).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await expect(emoji).toHaveCSS("background-image", "none");
  await expect(emoji).not.toHaveClass(/glass/);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(() => image.getAttribute("src")).not.toBe(still);
  await expect.poll(() => animations.length).toBe(1);
  await expect
    .poll(() =>
      image.evaluate(
        (img: HTMLImageElement) => img.complete && img.naturalWidth === 64,
      ),
    )
    .toBe(true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(image).toHaveAttribute("src", still!);
});

test("general rail uses three times horizontal padding and even selection clearance", async ({
  page,
}) => {
  await page.goto("/__components/");
  const rail = page.getByRole("tablist", { name: "General tabs" });
  await expect(rail).toBeVisible();
  const insets = await rail.evaluate((element) => {
    const railCss = getComputedStyle(element);
    const tab = element.querySelector<HTMLElement>('[aria-selected="true"]')!;
    const css = getComputedStyle(tab);
    return {
      top: railCss.paddingTop,
      right: railCss.paddingRight,
      bottom: railCss.paddingBottom,
      left: railCss.paddingLeft,
      ratio: parseFloat(css.paddingLeft) / parseFloat(css.paddingTop),
    };
  });
  expect(insets).toEqual({
    top: "4px",
    right: "4px",
    bottom: "4px",
    left: "4px",
    ratio: 3,
  });
  await page.getByRole("tab", { name: "First", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("tab", { name: "Second", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(
    page.getByRole("tabpanel", { name: "Second", exact: true }),
  ).toBeVisible();
});

test("unknown status escalates support after Retry without dispatching another job", async ({
  page,
}) => {
  let recovered = false,
    starts = 0;
  await page.route("**/dashboard/api/mentor/status/**", (route) =>
    route.fulfill({
      json: {
        run: {
          id: "uncertain",
          status: recovered ? "running" : "unknown",
          mode: "mentor",
          acknowledged: false,
        },
      },
    }),
  );
  page.on("request", (request) => {
    if (request.method() === "POST" && /\/mentor\/start\//.test(request.url()))
      starts++;
  });
  await page.goto("/dashboard/");
  const message = page.locator(".dashboard-message");
  await expect(message).toHaveClass(/amber-glass/);
  await expect(
    message.getByRole("heading", { name: "Please check" }),
  ).toBeVisible();
  await expect(
    message.getByRole("link", { name: "Contact support" }),
  ).toHaveCount(0);
  await expect(
    page
      .locator(".dashboard-action")
      .getByRole("button", { name: "Processing…", exact: true }),
  ).toHaveAttribute("aria-disabled", "true");
  await message.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(
    message.getByRole("link", { name: "Contact support" }),
  ).toHaveAttribute("href", /^mailto:support@proflab.us/);
  await expect(
    message.getByRole("button", { name: "Refresh", exact: true }),
  ).toHaveClass(/black_glass/);
  recovered = true;
  await message.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(message.getByRole("heading", { name: "On it!" })).toBeVisible();
  await expect(message).not.toHaveClass(/red-glass/);
  await expect(
    page.getByRole("button", { name: "Stop", exact: true }),
  ).toHaveCount(0);
  expect(starts).toBe(0);
});

test("OK and Try again both reset the cards without restarting a workflow", async ({
  page,
}) => {
  let acknowledged = false,
    starts = 0;
  await page.route("**/dashboard/api/mentor/status/**", (route) =>
    route.fulfill({
      json: {
        run: {
          id: "failed",
          status: "failed",
          acknowledged,
          message: "The job request failed.",
        },
      },
    }),
  );
  await page.route("**/dashboard/api/mentor/acknowledge/", (route) => {
    acknowledged = true;
    return route.fulfill({ json: { success: true } });
  });
  page.on("request", (request) => {
    if (request.method() === "POST" && /\/mentor\/start\//.test(request.url()))
      starts++;
  });
  for (const button of ["OK", "Try again"]) {
    acknowledged = false;
    await page.goto("/dashboard/");
    const message = page.locator(".dashboard-message");
    await expect(
      message.getByRole("button", { name: "OK", exact: true }),
    ).toBeVisible();
    await expect(
      message.getByRole("link", { name: "Contact support" }),
    ).toBeVisible();
    await expect(
      page
        .locator(".dashboard-action")
        .getByRole("button", { name: "Try again", exact: true }),
    ).toBeVisible();
    const edges = await message.evaluate((card) => ({
      right: card.querySelector(".ui-card-emoji")!.getBoundingClientRect()
        .right,
      edge:
        card.getBoundingClientRect().right -
        parseFloat(getComputedStyle(card).paddingRight),
    }));
    expect(Math.abs(edges.right - edges.edge)).toBeLessThan(1);
    await page.getByRole("button", { name: button, exact: true }).click();
    await expect(
      message.getByRole("heading", { name: "Hello Jane" }),
    ).toBeVisible();
    await expect(
      page
        .locator(".dashboard-action")
        .getByRole("button", { name: "Start", exact: true }),
    ).toBeVisible();
    await expect(message).not.toHaveClass(/red-glass/);
  }
  expect(starts).toBe(0);
});


test("processing explains background work prominently", async ({ page }) => {
  await page.goto("/dashboard/");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.locator(".dashboard-message .ui-status")).toHaveText(
    "You can safely close this window. Prof will continue working in the background, and your results will appear in Jobs.",
  );
  await expect(
    page.getByRole("button", { name: "Stop", exact: true }),
  ).toHaveCount(0);
});

test("expired access offers a navigation exit instead of endless Retry", async ({
  page,
}) => {
  for (const [status, code, label] of [
    [401, "", "Sign in"],
    [403, "pin_required", "Verify access"],
  ] as const) {
    await page.unroute("**/dashboard/api/mentor/status/**");
    await page.route("**/dashboard/api/mentor/status/**", (route) =>
      route.fulfill({ status, json: { code } }),
    );
    await page.goto("/dashboard/");
    const message = page.locator(".dashboard-message");
    await expect(message).toHaveClass(/amber-glass/);
    await expect(
      message.getByRole("link", { name: label, exact: true }),
    ).toBeVisible();
    await expect(
      message.getByRole("button", { name: "Refresh", exact: true }),
    ).toHaveCount(0);
  }
});

test("completion is acknowledged only after its Jobs results load successfully", async ({
  page,
}) => {
  let acknowledged = false,
    failJobs = true,
    acknowledgements = 0;
  const run = () => ({
    id: "completed-result",
    status: "completed",
    supabase_saved: true,
    result_ids: [42],
    result_count: 1,
    acknowledged,
  });
  await page.route("**/dashboard/api/mentor/status/**", (route) =>
    route.fulfill({ json: { run: run() } }),
  );
  await page.route("**/dashboard/api/mentor/acknowledge/", (route) => {
    expect(
      route.request().postDataJSON().loaded_result_ids.map(String),
    ).toContain("42");
    acknowledged = true;
    acknowledgements++;
    return route.fulfill({ json: { run: run(), success: true } });
  });
  await page.route("**/dashboard/api/jobs/**", (route) =>
    failJobs
      ? route.fulfill({ status: 503, json: { error: "Jobs unavailable." } })
      : route.fulfill({
          json: {
            jobs: [
              {
                id: 42,
                title: "Engineer",
                company: "Example",
                paid: 1,
                is_available: true,
                resume: "Resume",
                cover_letter: "Letter",
              },
            ],
          },
        }),
  );
  await page.goto("/dashboard/");
  await expect(page.locator(".dashboard-message")).toHaveClass(/blue-glass/);
  await page.getByRole("link", { name: "View jobs", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "The service is unavailable." }),
  ).toBeVisible();
  expect(acknowledgements).toBe(0);
  await page.getByRole("button", { name: "Home", exact: true }).click();
  await expect(page.getByRole("heading", { name: "All set!" })).toBeVisible();
  await page.getByRole("button", { name: "Jobs", exact: true }).click();
  failJobs = false;
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect.poll(() => acknowledgements).toBe(1);
  await page.getByRole("button", { name: "Home", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hello Jane" })).toBeVisible();
});




test("quantity is local and start projects progress and wallet before acknowledgement", async ({page}) => {
  let quotes = 0;
  page.on("request", request => { if (request.url().includes("mentor/quote/")) quotes++; });
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/dashboard/api/mentor/start/", async route => {
    await pending;
    await route.fulfill({status: 503, json: {error: "Please try again later."}});
  });
  await page.goto("/dashboard/");
  const start = page.getByRole("button", {name: "Start", exact: true});
  await expect(start).toBeEnabled();
  const initial = quotes;
  await page.getByRole("button", {name: "Increase job count"}).click();
  await expect(page.getByRole("spinbutton", {name: "Number of jobs"})).toHaveValue("2");
  await expect(page.locator(".dashboard-action")).toContainText("Choose the number of jobs you want and hit Start.");
  expect(quotes).toBe(initial);
  await start.click();
  await expect(page.locator(".dashboard-message")).toContainText("On it!");
  await expect(page.locator(".dashboard-balance")).toContainText("$21.00");
  release();
  await expect(page.locator(".dashboard-message")).toContainText("The service is unavailable.");
  await expect(page.locator(".dashboard-balance")).toContainText("$25.00");
});


test("idle wallet and quote stay quiet between user actions", async ({page}) => {
  await page.clock.install();
  const counts = {wallet: 0, quote: 0, status: 0};
  page.on("request", request => {
    if (request.url().includes("/api/balance/")) counts.wallet++;
    if (request.url().includes("/mentor/quote/")) counts.quote++;
    if (request.url().includes("/mentor/status/")) counts.status++;
  });
  await page.goto("/dashboard/");
  await expect(page.getByRole("button", {name: "Start", exact: true})).toBeEnabled();
  await expect(page.locator(".dashboard-balance")).toContainText("$25.00");
  const initial = {...counts};
  await page.clock.fastForward(21000);
  expect(counts).toEqual(initial);
});


test("wallet retries quietly and recovers without an unavailable flash", async ({ page }) => {
  await page.clock.install();
  let attempts = 0;
  await page.route("**/dashboard/api/balance/", route => {
    attempts++;
    return attempts < 3
      ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({ json: { balance: 25 } });
  });
  await page.goto("/dashboard/");
  const wallet = page.locator(".dashboard-balance");
  await expect.poll(() => attempts).toBe(1);
  await expect(wallet).not.toContainText("Unavailable");
  await page.clock.fastForward(1100);
  await expect.poll(() => attempts).toBe(2);
  await page.clock.fastForward(2100);
  await expect(wallet).toContainText("$25.00");
  await expect(wallet.locator(".container__body button")).toHaveCount(0);
  await expect(wallet.getByRole("button", { name: "Refresh", exact: true })).toHaveCount(0);
});

test("wallet preserves a known balance through failed refresh and labels stale data after recovery", async ({ page }) => {
  await page.clock.install();
  await page.goto("/dashboard/");
  const wallet = page.locator(".dashboard-balance");
  await expect(wallet).toContainText("$25.00");
  let attempts = 0;
  await page.route("**/dashboard/api/balance/", route => {
    attempts++;
    return route.fulfill({ status: 503, json: {} });
  });
  await page.evaluate(() => window.dispatchEvent(new Event("prof:wallet-changed")));
  await expect.poll(() => attempts).toBe(1);
  await page.clock.fastForward(1100);
  await expect.poll(() => attempts).toBe(2);
  await page.clock.fastForward(2100);
  await expect.poll(() => attempts).toBe(3);
  await expect(wallet).toContainText("$25.00");
  await expect(wallet).not.toContainText("Last known balance");
  await page.clock.fastForward(30000);
  await expect(wallet).toContainText("Last known balance");
  await expect(wallet).not.toContainText("Unavailable");
  await expect(wallet.locator("footer").getByRole("button", { name: "Refresh", exact: true })).toBeVisible();
  await expect(wallet.locator(".container__body button")).toHaveCount(0);
  await page.unroute("**/dashboard/api/balance/");
  await wallet.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(wallet).not.toContainText("Last known balance");
});


test("wallet reports unavailable only after bounded recovery and keeps actions full width", async ({ page }) => {
  await page.clock.install();
  let attempts = 0;
  await page.route("**/dashboard/api/balance/", route => {
    attempts++;
    return route.fulfill({ status: 503, json: {} });
  });
  await page.goto("/dashboard/");
  const wallet = page.locator(".dashboard-balance");
  await expect.poll(() => attempts).toBe(1);
  await page.clock.fastForward(1100);
  await expect.poll(() => attempts).toBe(2);
  await page.clock.fastForward(2100);
  await expect.poll(() => attempts).toBe(3);
  await expect(wallet).not.toContainText("Unavailable");
  await page.clock.fastForward(30000);
  await expect(wallet).toContainText("Unavailable");
  const footer = wallet.locator("footer");
  for (const button of await footer.getByRole("button").all()) {
    expect((await button.boundingBox())!.width).toBeCloseTo((await footer.boundingBox())!.width, 0);
  }
  await expect(wallet.locator(".container__body button")).toHaveCount(0);
});


test("mobile rows fit their tallest card and resize when content changes", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 900 });
  await page.goto("/dashboard/");
  await expect(page.getByRole("button", { name: "Start", exact: true })).toBeEnabled();
  const grid = page.locator(".dashboard-grid");
  await grid.evaluate(element => {
    const cards = element.querySelectorAll<HTMLElement>(".ui-grid-card");
    cards[0].style.setProperty("--card-mobile-size", "1");
    cards[1].style.setProperty("--card-mobile-size", "1");
    const body = cards[0].querySelector(".container__body")!;
    const content = document.createElement("p");
    content.dataset.fixtureContent = "true";
    content.textContent = "Background work continues safely. ".repeat(20);
    body.append(content);
  });
  const measure = () => grid.evaluate(element => {
    const cards = [...element.querySelectorAll<HTMLElement>(".ui-grid-card")];
    return cards.map(card => {
      const rect = card.getBoundingClientRect();
      const body = card.querySelector(".container__body")!;
      return { top: rect.top, height: rect.height, clipped: body.scrollHeight > body.clientHeight + 1 };
    });
  });
  const tall = await measure();
  expect(tall[0].top).toBeCloseTo(tall[1].top);
  expect(tall[0].height).toBeCloseTo(tall[1].height);
  expect(tall[0].height).toBeGreaterThan(tall[2].height);
  expect(tall.every(card => !card.clipped)).toBe(true);
  await page.locator("[data-fixture-content]").evaluate(element => element.remove());
  const compact = await measure();
  expect(compact[0].height).toBeLessThan(tall[0].height);
  expect(compact[0].height).toBeCloseTo(compact[1].height);
});

test("action guidance and Start do not depend on pricing or wallet requests", async ({ page }) => {
  let quoteRequests = 0;
  page.on("request", request => { if (request.url().includes("/mentor/quote/")) quoteRequests++; });
  await page.route("**/dashboard/api/mentor/quote/**", route => route.abort());
  await page.route("**/dashboard/api/balance/", route => route.fulfill({ status: 503, json: {} }));
  await page.goto("/dashboard/");
  const card = page.locator(".dashboard-action");
  await expect(card).toContainText("Choose the number of jobs you want and hit Start.");
  await expect(card.getByRole("button", { name: "Start", exact: true })).toBeEnabled();
  await page.getByRole("tab", { name: "Take a Job", exact: true }).click();
  const link = page.getByRole("textbox", { name: "Job link or description" });
  await expect(link).toBeEnabled();
  await link.fill("https://www.linkedin.com/jobs/view/123");
  await expect(card).toContainText("Paste a job link or description");
  await expect(card.getByRole("button", { name: "Submit job", exact: true })).toBeEnabled();
  expect(quoteRequests).toBe(0);
});

test("processing rejection appears in the message card and restores optimistic balance", async ({ page }) => {
  await page.route("**/dashboard/api/mentor/start/", route => route.fulfill({ status: 503, json: {
    error: "Processing is temporarily unavailable. Please try again shortly.", code: "processing_unavailable",
  } }));
  await page.goto("/dashboard/");
  await expect(page.locator(".balance-value")).toHaveText("$25.00");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.locator(".dashboard-message")).toContainText("Processing is temporarily unavailable.");
  await expect(page.locator(".dashboard-action")).not.toContainText("Processing is temporarily unavailable.");
  await expect(page.locator(".balance-value")).toHaveText("$25.00");
});

test("card bodies share the same top edge and reservation previews track quantity", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1000 });
  await page.goto("/dashboard/");
  const start = page.getByRole("button", { name: "Start", exact: true });
  await expect(start).toBeEnabled();
  await expect(page.locator(".balance-value")).toHaveText("$25.00");
  const tops = await page.locator(".dashboard-grid").evaluate(grid =>
    [".dashboard-message .ui-status", ".dashboard-action [role=tabpanel] p", ".balance-value"].map(selector => grid.querySelector(selector)!.getBoundingClientRect().top)
  );
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(1);
  const reservation = page.locator(".balance-reserved-trigger");
  await expect(reservation).toHaveCount(0);
  const increase = page.getByRole("button", { name: "Increase job count" });
  await increase.click();
  await expect(reservation).toHaveText("$4.00");
  await expect(reservation).toHaveCSS("font-size", "16px");
  await increase.click();
  await expect(reservation).toHaveText("$6.00");
  await expect(page.locator(".balance-value")).toHaveText("$25.00");
  await reservation.hover();
  await expect(page.getByRole("tooltip")).toContainText("Reservation when you start");
  await page.getByRole("tab", { name: "Take a Job", exact: true }).click();
  await expect(reservation).toHaveCount(0);
  await page.getByRole("tab", { name: "Find Jobs", exact: true }).click();
  await expect(reservation).toHaveText("$6.00");
  await page.getByRole("button", { name: "Decrease job count" }).click();
  await page.getByRole("button", { name: "Decrease job count" }).click();
  await expect(reservation).toHaveCount(0);
});

test("single-job and Take a Job reservations appear only on submission", async ({ page }) => {
  let release!: () => void;
  let pending = new Promise<void>(resolve => { release = resolve; });
  await page.route(/\/dashboard\/api\/(mentor|jobs\/custom)\/start\//, async route => {
    await pending;
    await route.fulfill({ status: 503, json: { error: "Unavailable", code: "processing_unavailable" } });
  });
  await page.goto("/dashboard/");
  const reservation = page.locator(".balance-reserved-trigger");
  await expect(page.locator(".balance-value")).toHaveText("$25.00");
  await expect(reservation).toHaveCount(0);
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(reservation).toHaveText("$2.00");
  await expect(page.locator(".balance-value")).toHaveText("$23.00");
  release();
  await expect(page.locator(".dashboard-message")).toContainText("Processing is temporarily unavailable.");
  await expect(reservation).toHaveCount(0);
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await page.getByRole("tab", { name: "Take a Job", exact: true }).click();
  const input = "Product designer\nBuild accessible interfaces.";
  const job = page.getByRole("textbox", { name: "Job link or description" });
  await job.fill(input);
  await expect(reservation).toHaveCount(0);
  pending = new Promise<void>(resolve => { release = resolve; });
  const submission = page.waitForRequest("**/dashboard/api/jobs/custom/start/");
  await job.press("Enter");
  expect((await submission).postDataJSON()).toMatchObject({ input });
  await expect(reservation).toHaveText("$1.00");
  await expect(page.locator(".balance-value")).toHaveText("$24.00");
  release();
  await expect(page.locator(".dashboard-message")).toContainText("Processing is temporarily unavailable.");
});

test("active and historical cancellation states expose status recovery without Stop UI", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", request => { if (request.method() === "POST") requests.push(request.url()); });
  for (const status of ["running", "unknown", "settling"]) {
    await page.route("**/dashboard/api/mentor/status/**", route => route.fulfill({ json: { run: {
      id: "legacy-cancel", status, mode: "search", settlement_state: "reserved", presentation_reset: true,
      cancellation_attempt: "old-attempt", cancellation_error: "execution_not_found",
      cancellation_notice_ack: null, cancellation_message: "We could not confirm the stop.",
    } } }));
    await page.goto("/dashboard/");
    await expect(page.getByRole("button", { name: "Processing…", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Stop/ })).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator(".dashboard-grid")).not.toContainText("confirm the stop");
    await expect(page.locator(".dashboard-action")).not.toContainText("stop this request");
    if (status !== "running") await expect(page.locator(".dashboard-message").getByRole("button", { name: "Refresh", exact: true })).toBeVisible();
    await page.unroute("**/dashboard/api/mentor/status/**");
  }
  expect(requests.filter(url => /\/mentor\/(stop|stop-preview|acknowledge)\//.test(url))).toEqual([]);
});
