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
test("direct URLs, navigation and responsive islands", async ({ page }) => {
  let documents = 0;
  page.on("request", (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame())
      documents += 1;
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const width of [320, 390, 844, 959, 960, 961, 1440]) {
    await page.setViewportSize({ width, height: width === 844 ? 390 : 900 });
    await page.goto("/dashboard/");
    const initialDocuments = documents;
    await expect(
      page.getByRole("heading", { name: "Hello Jane" }),
    ).toBeVisible();
    await expect(page.getByRole("contentinfo")).toHaveCount(0);
    await page.getByRole("button", { name: /^(Profile|Info’s)$/ }).click();
    await expect(
      page.getByRole("heading", { name: "Profile", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Jobs", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Your Jobs" }),
    ).toBeVisible();
    await expect(page).toHaveURL("/dashboard/");
    expect(documents).toBe(initialDocuments);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  expect(errors).toEqual([]);
});
test("desktop sidebar shows neutral glass on hover beside the blue selection", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/dashboard/");
  const sidebar = page.getByRole("navigation", { name: "Dashboard navigation" });
  const home = sidebar.getByRole("button", { name: "Home" });
  const jobs = sidebar.getByRole("button", { name: "Jobs" });
  const hoverSurface = ".prof-navigation__hover.glass";
  await home.hover();
  await expect(home.locator(hoverSurface)).toBeHidden();
  await jobs.hover();
  await expect(jobs.locator(hoverSurface)).toBeVisible();
  await expect(home).toHaveAttribute("aria-current", "page");
  await jobs.click();
  await expect(jobs).toHaveAttribute("aria-current", "page");
  await expect(jobs.locator(hoverSurface)).toBeHidden();
  const signOut = page.getByRole("button", { name: "Sign out", exact: true });
  await expect(signOut.locator(hoverSurface)).toBeHidden();
  await signOut.hover();
  await expect(signOut.locator(hoverSurface)).toBeVisible();
  await expect(jobs).toHaveAttribute("aria-current", "page");
});

test.describe("touch navigation islands", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 700 },
  });

  test("drag tracks the dock and preserves taps and vertical scroll", async ({
    page,
    context,
  }) => {
    await page.goto("/dashboard/");
    const cdp = await context.newCDPSession(page);
    const touch = (
      type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
      x = 0,
      y = 0,
    ) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints:
          type === "touchStart" || type === "touchMove" ? [{ x, y }] : [],
      });

    const find = page.getByRole("tab", { name: "Find Jobs", exact: true });
    const take = page.getByRole("tab", { name: "Take a Job", exact: true });
    const tabs = page.getByRole("tablist", { name: "Job actions mode" });
    await find.scrollIntoViewIfNeeded();
    const findLabel = find.locator(".ui-glass-tabs__label");
    const findPaint = tabs
      .locator(".glass-selection-foreground .ui-glass-tabs__label")
      .first();
    await expect(findLabel).toHaveCSS("color", "rgba(0, 0, 0, 0)");
    await expect(findPaint).toHaveCSS("color", "rgb(248, 248, 248)");
    const paintOffset = await tabs.evaluate((rail) => {
      const label = rail.querySelector(
        '[aria-selected="true"] .ui-glass-tabs__label',
      )!;
      const paint = rail.querySelector(
        ".glass-selection-foreground .ui-glass-tabs__label",
      )!;
      const labelBounds = label.getBoundingClientRect();
      const paintBounds = paint.getBoundingClientRect();
      return Math.hypot(
        paintBounds.x - labelBounds.x,
        paintBounds.y - labelBounds.y,
      );
    });
    expect(paintOffset).toBeLessThan(0.1);
    const tabBox = (await find.boundingBox())!;
    const x = Math.round(tabBox.x + tabBox.width / 2);
    const y = Math.round(tabBox.y + tabBox.height / 2);
    await expect.poll(() => tabs.evaluate((rail) => {
      const selected = rail.querySelector<HTMLElement>('[aria-selected="true"]')!;
      const glass = new DOMMatrixReadOnly(getComputedStyle(rail, "::after").transform);
      return Math.abs(glass.m41 - selected.offsetLeft);
    })).toBeLessThan(0.1);
    await touch("touchStart", x, y);
    const halfTab = Math.round(tabBox.width / 2);
    await touch("touchMove", x + halfTab, y);
    await expect(tabs).toHaveAttribute("data-swiping", "");
    const swipePaint = await tabs.evaluate((rail) => {
      const highlight = getComputedStyle(rail, "::after");
      const overlay = rail.querySelector(".glass-selection-foreground")!;
      const copy = overlay.firstElementChild!;
      const source = rail.querySelector('[aria-selected="true"]')!;
      const label = source.querySelector(".ui-glass-tabs__label")!;
      const edge = Number(getComputedStyle(overlay).clipPath.match(/ ([\d.]+)px round /)?.[1]);
      const labelMidpoint = label.getBoundingClientRect().left + label.getBoundingClientRect().width / 2;
      return {
        offset: parseFloat(rail.style.getPropertyValue("--island-swipe-offset")),
        alignment: Math.abs(edge - new DOMMatrixReadOnly(highlight.transform).m41),
        midpointDistance: Math.abs(edge + rail.getBoundingClientRect().left - labelMidpoint),
        restColor: getComputedStyle(label).color,
        glassColor: getComputedStyle(copy).color,
      };
    });
    expect(swipePaint.offset).toBeCloseTo(halfTab, 0);
    expect(swipePaint.alignment).toBeLessThan(1);
    expect(swipePaint.midpointDistance).toBeLessThan(1);
    expect(swipePaint.restColor).toBe("rgb(7, 7, 7)");
    expect(swipePaint.glassColor).toBe("rgb(248, 248, 248)");
    await expect(find).toHaveAttribute("aria-selected", "true");
    await touch("touchMove", x + 65, y);
    await touch("touchEnd");
    await expect(take).toHaveAttribute("aria-selected", "true");

    await touch("touchStart", x, y);
    await touch("touchMove", x - 24, y);
    await touch("touchEnd");
    await expect(take).toHaveAttribute("aria-selected", "true");
    await touch("touchStart", x, y);
    await touch("touchMove", x - 60, y);
    await touch("touchCancel");
    await expect(take).toHaveAttribute("aria-selected", "true");
    await expect(tabs).not.toHaveAttribute("data-swiping", "");
    await find.tap();
    await expect(find).toHaveAttribute("aria-selected", "true");

    // Leave room to scroll down from a vertical swipe that starts on the rail.
    await page.evaluate(() => {
      document.body.style.minHeight = "200vh";
    });
    const scrollBefore = await page.evaluate(() => scrollY);
    await touch("touchStart", x, y);
    await touch("touchMove", x, y - 25);
    await touch("touchMove", x, y - 90);
    await touch("touchEnd");
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(
      scrollBefore,
    );
    await expect(find).toHaveAttribute("aria-selected", "true");

    const dock = page.getByRole("navigation", { name: "Dashboard navigation" });
    const home = dock.getByRole("button", { name: "Home" });
    const profile = page.getByRole("button", { name: "Profile", exact: true });
    const jobs = dock.getByRole("button", { name: "Jobs" });
    const dragFrom = async (item: typeof home, dx: number) => {
      const box = (await item.boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await touch("touchStart", x, y);
      await touch("touchMove", x + dx / 2, y);
      await touch("touchMove", x + dx, y);
      await touch("touchEnd");
    };
    const homeBox = (await home.boundingBox())!;
    const jobsBox = (await jobs.boundingBox())!;
    const dockX = Math.round(homeBox.x + homeBox.width / 2);
    const dockY = Math.round(homeBox.y + homeBox.height / 2);
    const distance = Math.round(jobsBox.x - homeBox.x);
    const paintedLeft = () =>
      dock.evaluate((rail) =>
        new DOMMatrixReadOnly(getComputedStyle(rail, "::after").transform).m41,
      );
    const startLeft = await paintedLeft();
    await touch("touchStart", dockX, dockY);
    await touch("touchMove", dockX + 24, dockY);
    await expect.poll(paintedLeft).toBeCloseTo(startLeft + 24, 0);
    await touch("touchMove", dockX + Math.round(homeBox.width / 2), dockY);
    const coverage = dock.locator(".prof-navigation__coverage");
    await expect
      .poll(() =>
        coverage.evaluate((layer) => {
          const rail = layer.parentElement!;
          const original = rail.querySelector("button")!;
          const copy = layer.firstElementChild!;
          const { clipPath, pointerEvents } = getComputedStyle(layer);
          const edge = Number(clipPath.match(/ ([\d.]+)px round /)?.[1]);
          const edgeX = layer.getBoundingClientRect().left + edge;
          const glassX = new DOMMatrixReadOnly(
            getComputedStyle(rail, "::after").transform,
          ).m41;
          return {
            tracksGlass: Math.abs(edge - glassX) < 0.5,
            coversPartOfEachGlyph: ["svg", "span"].every((selector) => {
              const bounds = original.querySelector(selector)!.getBoundingClientRect();
              return bounds.left < edgeX && edgeX < bounds.right;
            }),
            base: getComputedStyle(original).color,
            covered: getComputedStyle(copy).color,
            pointerEvents,
          };
        }),
      )
      .toEqual({
        tracksGlass: true,
        coversPartOfEachGlyph: true,
        base: "rgb(7, 7, 7)",
        covered: "rgb(248, 248, 248)",
        pointerEvents: "none",
      });
    await touch("touchMove", dockX + distance, dockY);
    await expect.poll(paintedLeft).toBeCloseTo(startLeft + distance, 0);
    await expect(home).toHaveAttribute("aria-current", "page");
    await touch("touchEnd");
    await expect(jobs).toHaveAttribute("aria-current", "page");
    await dragFrom(jobs, -distance);
    await expect(home).toHaveAttribute("aria-current", "page");
    await expect.poll(paintedLeft).toBeCloseTo(startLeft, 0);

    await profile.tap();
    await expect(profile).toHaveAttribute("aria-current", "page");
    await expect(profile).toHaveClass(/blue-glass-transparent/);
    const islandBackdrop = await dock.evaluate(
      (rail) => getComputedStyle(rail, "::before").backdropFilter,
    );
    expect(islandBackdrop).toContain("blur(");
    await expect(profile).toHaveCSS("backdrop-filter", islandBackdrop);
    await expect(
      page.getByRole("heading", { name: "Profile", exact: true }),
    ).toBeVisible();
  });
});
test("sign out requires explicit confirmation", async ({ page }) => {
  let signOutRequests = 0;
  await page.route("**/logout/", (route) => {
    signOutRequests += 1;
    return route.fulfill({ body: "Signed out" });
  });
  await page.goto("/dashboard/");
  const trigger = page.getByRole("button", { name: "Sign out", exact: true });
  const dialog = page.getByRole("dialog", { name: "Sign out of Prof?" });
  await trigger.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(signOutRequests).toBe(0);
  await trigger.click();
  await dialog.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByText("Signed out", { exact: true })).toBeVisible();
  expect(signOutRequests).toBe(1);
});
test("processing survives reload and keeps the custom draft editable", async ({
  page,
}) => {
  await page.goto("/dashboard/");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  const processing = page.getByRole("button", { name: "Processing…", exact: true });
  await expect(processing.locator('[aria-label="Loading"]')).toBeVisible();
  await expect(page.getByRole("heading", { name: "On it!" })).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Processing…", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Stop", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Search preferences", exact: true }),
  ).toBeDisabled();
  await page.getByRole("tab", { name: "Take a Job", exact: true }).click();
  const link = page.getByRole("textbox", { name: "Job link or description" });
  const draft = "https://www.linkedin.com/jobs/view/123/";
  await link.fill(draft);
  await page.getByRole("tab", { name: "Find Jobs", exact: true }).click();
  await page.getByRole("tab", { name: "Take a Job", exact: true }).click();
  await expect(link).toHaveValue(draft);
  await expect(
    page.getByRole("button", { name: "Processing…" }),
  ).toBeDisabled();
});
test("search preferences grow within a scrollable body and keep actions in view", async ({
  page,
}) => {
  const tags = Array.from({ length: 45 }, (_, index) => `Company ${index + 1}`);
  let savedDetails: string[] = [];
  await page.route(
    (url) =>
      url.pathname === "/dashboard/api/user-info/" &&
      url.searchParams.get("scope") === "search-preferences",
    (route) =>
      route.fulfill({
        json: { blocked_companies: tags, blocked_details: savedDetails },
      }),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/");
  const settings = page.getByRole("button", {
    name: "Search preferences",
    exact: true,
  });
  const badge = page.locator(".dashboard-preferences-count");
  await expect(badge).toHaveText("45");
  await expect(settings).toHaveAccessibleDescription("45 saved tags");
  const gearBounds = (await settings.boundingBox())!;
  const badgeBounds = (await badge.boundingBox())!;
  expect(badgeBounds.y).toBeLessThan(gearBounds.y);
  expect(badgeBounds.y + badgeBounds.height).toBeGreaterThan(gearBounds.y);
  expect(badgeBounds.x + badgeBounds.width).toBeGreaterThan(
    gearBounds.x + gearBounds.width,
  );
  await settings.click();
  const dialog = page.getByRole("dialog", { name: "Search Preferences" });
  await expect(dialog).toHaveClass(/container_standard_5xl/);
  const grid = dialog.locator(".ui-card-grid");
  const body = dialog.locator(".ui-dialog__body");
  const save = dialog.getByRole("button", { name: "Save Changes" });
  await expect(grid).toHaveCSS(
    "grid-template-columns",
    /px [\d.]+px [\d.]+px$/,
  );
  await expect(
    dialog.getByRole("heading", { name: "Work Style" }),
  ).toBeVisible();
  await expect(save).toBeDisabled();
  const firstRow = await grid
    .locator(".ui-grid-card")
    .evaluateAll((cards) => cards.slice(0, 3).map((card) => card.clientHeight));
  expect(new Set(firstRow).size).toBe(1);
  const title = await dialog
    .getByRole("heading", { name: "Search Preferences" })
    .boundingBox();
  const shell = await dialog.boundingBox();
  const closeFace = await dialog
    .getByRole("button", { name: "Close", exact: true })
    .locator(".ui-glass-icon-button__inset")
    .boundingBox();
  expect(title!.x - shell!.x).toBeCloseTo(title!.y - shell!.y, 0);
  expect(title!.x - shell!.x).toBeCloseTo(
    shell!.x + shell!.width - closeFace!.x - closeFace!.width,
    0,
  );

  const companies = grid.locator(".ui-grid-card").filter({
    has: page.getByRole("heading", { name: "Blocked Companies" }),
  });
  const tagList = companies.getByRole("group", { name: "Added tags" });
  const cardBody = companies.locator(".container__body");
  await expect
    .poll(() => tagList.evaluate((el) => el.scrollHeight - el.clientHeight))
    .toBeGreaterThan(0);
  const chip = tagList.locator(".ui-tags__chip").filter({
    has: page.getByRole("button", { name: "Remove Company 1", exact: true }),
  });
  await expect(chip).toHaveCSS("font-size", "11px");
  await expect(chip).toHaveCSS("column-gap", "8px");

  const draft = companies.getByRole("textbox", { name: "Blocked Companies" });
  const tagInputShell = companies.locator(".ui-input-shell--grow.ui-input-shell--with-action");
  const listBounds = (await tagList.boundingBox())!;
  const inputBounds = (await tagInputShell.boundingBox())!;
  expect(inputBounds.y - listBounds.y - listBounds.height).toBeCloseTo(8, 1);
  const chipGaps = await tagList.locator(".ui-tags__chip").evaluateAll((faces) => {
    const [first, ...others] = faces.map((face) => face.getBoundingClientRect());
    const nextInRow = others.find((face) => face.top === first.top)!;
    const nextRow = others.find((face) => face.top > first.top)!;
    return [nextInRow.left - first.right, nextRow.top - first.bottom];
  });
  for (const gap of chipGaps) expect(gap).toBeCloseTo(4, 1);
  await expect(draft).toHaveCSS("font-size", "13px");
  await expect(draft).toHaveCSS("margin-block-start", "4px");
  await expect(draft).toHaveCSS("margin-block-end", "4px");
  await expect(draft).toHaveCSS("padding-inline-start", "4px");
  await expect(draft).toHaveCSS("padding-inline-end", "4px");
  const composerInsets = () =>
    draft.evaluate((field) => {
      const composer = field
        .closest(".ui-input-shell")!
        .getBoundingClientRect();
      const card = field.closest(".ui-grid-card")!.getBoundingClientRect();
      return [composer.left - card.left, card.right - composer.right];
    });
  const [leftInset, rightInset] = await composerInsets();
  expect(leftInset).toBeCloseTo(rightInset, 0);
  const send = companies.getByRole("button", { name: "Add blocked company" });
  const sendFace = send.locator(".ui-glass-button__inset");
  await expect(sendFace).toHaveClass(/green-glass/);
  const gray1 = await page.evaluate(() =>
    getComputedStyle(document.documentElement)
      .getPropertyValue("--color-gray1")
      .trim(),
  );
  await expect(sendFace.locator("svg")).toHaveCSS("color", gray1);
  const sendInsets = () =>
    sendFace.evaluate((face) => {
      const shell = face.closest(".ui-input-shell")!.getBoundingClientRect();
      const button = face.getBoundingClientRect();
      return {
        top: button.top - shell.top,
        bottom: shell.bottom - button.bottom,
        right: shell.right - button.right,
      };
    });
  const compactInsets = await sendInsets();
  expect(compactInsets.bottom).toBeGreaterThan(0);
  expect(compactInsets.top).toBeCloseTo(compactInsets.bottom, 0);
  expect(compactInsets.right).toBeCloseTo(compactInsets.bottom, 0);
  const emptyHeight = (await draft.boundingBox())!.height;
  await draft.fill("Example Company\nSecond Company");
  await expect
    .poll(async () => (await draft.boundingBox())!.height)
    .toBeGreaterThan(emptyHeight);
  expect((await sendInsets()).bottom).toBeCloseTo(compactInsets.bottom, 0);
  expect((await sendInsets()).right).toBeCloseTo(compactInsets.right, 0);
  await draft.fill(tags.join("\n"));
  const expand = companies.getByRole("button", { name: "Expand tag input" });
  await expect(expand).toBeVisible();
  await expect(expand.locator("path")).toHaveAttribute(
    "d",
    "M10 19H5V14M14 5H19V10",
  );
  const collapsedHeight = (await draft.boundingBox())!.height;
  await expand.click();
  const collapse = companies.getByRole("button", {
    name: "Collapse tag input",
  });
  await expect(collapse).toHaveAttribute("aria-expanded", "true");
  await expect(collapse.locator("path")).toHaveAttribute(
    "d",
    "M5 14H10V19M19 10H14V5",
  );
  await expect(draft).toBeFocused();
  await expect
    .poll(async () => (await draft.boundingBox())!.height)
    .toBeGreaterThan(collapsedHeight);
  await expect
    .poll(() => cardBody.evaluate((el) => el.scrollHeight - el.clientHeight))
    .toBeGreaterThan(0);
  const [expandedLeft, expandedRight] = await composerInsets();
  expect(expandedLeft).toBeCloseTo(expandedRight, 0);
  await expect(sendFace).toBeInViewport({ ratio: 0.95 });
  expect((await sendInsets()).bottom).toBeCloseTo(compactInsets.bottom, 0);
  expect((await sendInsets()).right).toBeCloseTo(compactInsets.right, 0);
  await collapse.click();
  await expect(draft).toHaveValue(tags.join("\n"));
  await expect
    .poll(async () => (await draft.boundingBox())!.height)
    .toBe(collapsedHeight);
  await page.mouse.click(10, 10);
  await expect(dialog).toHaveCount(0);
  await expect(settings).toBeFocused();
  await settings.click();

  await page.setViewportSize({ width: 390, height: 480 });
  const forceScrollbar = await page.addStyleTag({
    content: "html:has(.ui-dialog) { overflow-y: scroll !important; }",
  });
  await expect
    .poll(() =>
      dialog.evaluate((surface) => {
        const bounds = surface.getBoundingClientRect();
        return Math.abs(
          bounds.left - (document.documentElement.clientWidth - bounds.right),
        );
      }),
    )
    .toBeLessThan(0.5);
  await forceScrollbar.evaluate((style) => style.remove());
  await expect(grid).toHaveCSS("grid-template-columns", /^[\d.]+px$/);
  await expect
    .poll(() =>
      body.evaluate((element) => element.scrollHeight - element.clientHeight),
    )
    .toBeGreaterThan(0);
  const detail = dialog.getByRole("textbox", { name: "Blocked Details" });
  await detail.fill("No weekends/nNo night shifts");
  await detail.press("Shift+Enter");
  await detail.pressSequentially("No rotating shifts, even seasonally");
  await dialog.getByRole("button", { name: "Add blocked detail" }).click();
  await expect(detail).toBeFocused();
  const multilineTag =
    "No weekends\nNo night shifts\nNo rotating shifts, even seasonally";
  const detailsCard = grid.locator(".ui-grid-card").filter({
    has: page.getByRole("heading", { name: "Blocked Details" }),
  });
  const detailTags = detailsCard.getByRole("group", { name: "Added tags" });
  const multilineChip = detailTags.locator(".ui-tags__chip");
  await expect(multilineChip).toHaveCount(1);
  await expect(badge).toHaveText("45");
  const label = multilineChip.locator(".ui-tags__label");
  const remove = multilineChip.getByRole("button");
  await expect(label).toHaveCSS("white-space", "pre-wrap");
  expect(await label.textContent()).toBe(multilineTag);
  const chipRadius = await multilineChip.evaluate(
    (element) => getComputedStyle(element).borderTopLeftRadius,
  );
  expect(parseFloat(chipRadius)).toBeLessThan(24);
  expect((await remove.boundingBox())!.y).toBeCloseTo(
    (await label.boundingBox())!.y,
    0,
  );
  const footer = dialog.locator(".ui-dialog__footer");
  await expect(
    footer.getByRole("button", { name: "Save Changes" }),
  ).toBeInViewport();
  await expect(
    dialog.getByRole("button", { name: "Close", exact: true }),
  ).toBeInViewport();
  await page.route("**/dashboard/api/user-info/save/", async (route) => {
    savedDetails = route.request().postDataJSON().blocked_details;
    expect(savedDetails).toEqual([multilineTag]);
    await route.fulfill({ json: { ok: true } });
  });
  await save.click();
  await expect(save).toBeDisabled();
  await expect(badge).toHaveText("46");

  await page.keyboard.press("Escape");
  await expect(settings).toBeFocused();
  await expect(settings).toHaveAccessibleDescription("46 saved tags");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await expect(detailTags.getByRole("button")).toHaveCount(1);
  expect(await label.textContent()).toBe(multilineTag);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(settings).toBeFocused();

  await page.emulateMedia({ reducedMotion: "reduce" });
  await settings.click();
  await expect(dialog.locator(".ui-dialog__content")).toHaveAttribute("data-motion-reveal", "settled");
  await expect(dialog.locator(".ui-dialog__content")).toHaveCSS("filter", "none");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(settings).toBeFocused();
});
test("document edits, undo, save, revisions and sanitized preview", async ({
  page,
}) => {
  await page.goto("/dashboard/jobs/");
  await page
    .getByRole("button", { name: "Resume", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog", { name: "Resume" });
  await dialog.getByRole("button", { name: "Edit document", exact: true }).click();
  const editor = page.getByRole("textbox", { name: "Document content" });
  await editor.fill("# Updated resume\n<script>window.BAD=true</script>");
  await expect.poll(async () => (await dialog.boundingBox())!.width).toBeCloseTo(700, 0);
  const controls = await dialog
    .locator(".ui-dialog__header button")
    .evaluateAll((buttons) => buttons.map((button) => {
      const { left, right, width } = button.getBoundingClientRect();
      return { left, right, width };
    }));
  expect(controls.map(({ width }) => Math.round(width))).toEqual([35, 35, 35, 35, 35]);
  expect(controls.slice(1).map(({ left }, index) => Math.round(left - controls[index].right))).toEqual([8, 8, 8, 8]);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(editor).not.toHaveValue(/Updated/);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(editor).toHaveValue(/Updated/);
  await dialog.getByRole("button", { name: "Save document", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Saved", exact: true })).toBeVisible();
  await dialog.getByRole("heading", { name: "Resume", exact: true }).click();
  await expect(editor).toHaveCount(0);
  await expect(page.locator(".document-preview script")).toHaveCount(0);
  let processingState: Record<string, unknown> | undefined;
  let finishRevision = false;
  let submissions = 0;
  await page.route("**/dashboard/api/jobs/document/revision/", async (route) => {
    submissions += 1;
    const response = await route.fetch();
    processingState = { ...(await response.json()), processing: true, latest_status: "processing" };
    await route.fulfill({ response, json: processingState });
  });
  await page.route(/\/dashboard\/api\/jobs\/document\/state\/\?/, async (route) => {
    if (processingState && !finishRevision) await route.fulfill({ json: processingState });
    else await route.continue();
  });
  await page
    .getByRole("textbox", { name: "Revision instruction" })
    .fill("Make this concise");
  await page.getByRole("button", { name: "Revise", exact: true }).click();
  await expect(dialog.getByRole("status", { name: "Prof is revising your document" })).toBeVisible();
  await page.mouse.click(10, 10);
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Resume", exact: true }).first().click();
  await expect(dialog.getByRole("status", { name: "Prof is revising your document" })).toBeVisible();
  finishRevision = true;
  await expect(
    page.getByText("Revised for this role.", { exact: false }),
  ).toBeVisible();
  expect(submissions).toBe(1);
  await expect(dialog.getByText("Document version", { exact: true })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(dialog.getByText("Revised for this role.", { exact: false })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Edit document", exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(dialog.getByText("Revised for this role.", { exact: false })).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("dialog", { name: "Save your changes?" }).getByRole("button", { name: "Discard" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Resume", exact: true }).first().click();
  await expect(dialog.getByRole("heading", { name: "Updated resume" })).toBeVisible();
  await dialog.getByRole("button", { name: "Redo", exact: true }).click();
  await dialog.getByRole("button", { name: "Save document", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Saved", exact: true })).toBeVisible();
});
test("profile edits table-backed education cards in API order", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 540 });
  await page.route("**/dashboard/api/user-info/", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: {
        ...await response.json(),
        education_from_table: true,
        skills: Array.from({ length: 120 }, (_, index) => `Clinical research skill ${index + 1}`),
        education: [
          { id: 8, degree: "High School", institution: "Cedar Ridge", start_year: "2007" },
          { id: 3, degree: "MD", institution: "Westbridge University", graduated: true },
          { id: 4, degree: "PhD", major: "Epidemiology", activities: ["Journal Club"] },
        ],
      },
    });
  });
  await page.goto("/dashboard/profile/");
  const education = page.getByRole("heading", { name: "Education" }).locator("../..");
  const cards = education.locator(".container_compact_3xl");
  const skills = page.getByRole("heading", { name: "Skills", exact: true }).locator("../..");
  await expect(skills.locator("label")).toHaveCount(0);
  await expect(skills.getByRole("textbox", { name: "Skills", exact: true })).toBeVisible();
  await expect(cards).toHaveCount(3);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 540 });
    await expect.poll(() => education.evaluate((section) => {
      const gap = parseFloat(getComputedStyle(section).getPropertyValue("--profile-section-gap"));
      const dock = document.querySelector<HTMLElement>(".prof-sidebar")!;
      const dockInset = parseFloat(getComputedStyle(dock).insetBlockEnd);
      const dockAllowance = innerWidth <= 960
        ? dock.getBoundingClientRect().height + 2 * dockInset : 0;
      const cap = innerHeight - 2 * gap - dockAllowance;
      const body = section.querySelector(".container__body")!;
      const bodyStyle = getComputedStyle(body);
      const available = body.clientHeight - parseFloat(bodyStyle.paddingBlockStart) -
        parseFloat(bodyStyle.paddingBlockEnd);
      return {
        sectionFits: section.getBoundingClientRect().height <= cap + 1,
        recordsFit: [...body.querySelectorAll(".profile-record")].every(
          (record) => record.getBoundingClientRect().height <= available + 1,
        ),
        bodyScrolls: body.scrollHeight > body.clientHeight,
      };
    })).toEqual({ sectionFits: true, recordsFit: true, bodyScrolls: true });
    await expect.poll(() => page.locator(".profile-scroll-body, .profile-section .ui-tags__list").evaluateAll(
      (scrollports) => scrollports.filter((port) => port.scrollWidth > port.clientWidth + 1)
        .map((port) => port.getAttribute("aria-label")),
    )).toEqual([]);
    await expect.poll(() => skills.evaluate((section) => {
      const height = section.getBoundingClientRect().height;
      const limit = parseFloat(getComputedStyle(section).maxBlockSize);
      const tags = section.querySelector(".ui-tags__list")!;
      const input = section.querySelector(".ui-tags > .ui-input-shell")!.getBoundingClientRect();
      const inset = parseFloat(getComputedStyle(section).paddingBottom);
      return Math.abs(height - limit) <= 1 && tags.scrollHeight > tags.clientHeight &&
        Math.abs(input.top - tags.getBoundingClientRect().bottom - inset) <= 1 &&
        Math.abs(section.getBoundingClientRect().bottom - input.bottom - inset) <= 1;
    })).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 540 });
  await expect.poll(() => cards.first().evaluate((card) => {
    const scrollport = card.querySelector(".container__body")!;
    const body = scrollport.getBoundingClientRect();
    const bodyStyle = getComputedStyle(scrollport);
    const startClearance = parseFloat(bodyStyle.paddingBlockStart);
    const endClearance = parseFloat(bodyStyle.paddingBlockEnd);
    const footer = card.querySelector("footer")!.getBoundingClientRect();
    const bounds = card.getBoundingClientRect();
    const inset = parseFloat(getComputedStyle(card).paddingBottom);
    return startClearance > 0 && endClearance > 0 && [
      body.top + startClearance - bounds.top,
      footer.top - body.bottom,
      bounds.bottom - footer.bottom,
    ].every((gap) => Math.abs(gap - inset) <= 1);
  })).toBe(true);
  await expect(cards.nth(0).getByRole("textbox", { name: "Institution" })).toHaveValue("Cedar Ridge");
  await expect(cards.nth(1).getByText("Graduated", { exact: true })).toBeVisible();
  await expect(education.getByText("Journal Club")).toBeVisible();
  await education.getByRole("button", { name: "Add degree" }).click();
  await expect(cards).toHaveCount(4);
  await cards.nth(3).getByRole("textbox", { name: "Institution" }).fill("Northfield");
  const save = page.waitForRequest("**/dashboard/api/user-info/save/");
  await page.getByRole("button", { name: "Save Changes" }).click();
  expect((await save).postDataJSON().education_records[3].institution).toBe("Northfield");
});

test("profile drafts can be kept or saved before switching tabs", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/profile/");
  const navigation = page.getByRole("navigation", { name: "Dashboard navigation" });
  await expect(navigation.locator(".prof-navigation__item")).toHaveText([
    "Home", "Jobs", "Profile",
  ]);
  await expect(navigation.getByText("Profile", { exact: true }).locator("..")).toHaveAttribute("aria-current", "page");
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  await expect(name).toHaveValue("Jane Doe");
  await expect(page.getByRole("textbox", { name: "Phone", exact: true })).toHaveValue("+1 555 0100");
  const email = page.getByRole("textbox", { name: "Email", exact: true });
  await expect(email).toHaveValue("jane@example.com");
  await expect(email).toHaveAttribute("readonly", "");
  await expect(page.getByRole("textbox", { name: "LinkedIn", exact: true })).toHaveValue("https://linkedin.com/in/jane");
  await expect(page.getByRole("textbox", { name: "Location", exact: true })).toHaveValue("San Francisco");
  const education = page.getByRole("heading", { name: "Education" }).locator("../..");
  await expect(education).toHaveClass(/container_standard_5xl/);
  const addDegree = education.locator("footer").getByRole("button", { name: "Add degree" });
  await addDegree.click();
  const record = education.locator(".container_compact_3xl");
  await expect(record).toBeVisible();
  const year = record.getByRole("textbox", { name: "Start year" });
  await expect(year).toHaveAttribute("inputmode", "numeric");
  await year.fill("2020");
  await expect(year).toHaveValue("2020");
  const activity = record.getByRole("textbox", { name: "Activities" });
  await expect(activity).toHaveClass(/ui-expandable-input/);
  await activity.fill("Student council");
  await record.getByRole("button", { name: "Add activity" }).click();
  await expect(record.getByRole("button", { name: "Remove Student council" }))
    .toBeVisible();
  await record.getByRole("button", { name: "Remove degree 1" }).click();
  await expect(record).toHaveCount(0);
  const experience = page.getByRole("heading", { name: "Experience" }).locator("../..");
  await experience.getByRole("button", { name: "Add experience" }).click();
  const achievement = experience.getByRole("textbox", { name: "Achievements" });
  await expect(achievement).toHaveClass(/ui-expandable-input/);
  await achievement.fill("Improved reporting, reduced errors");
  await achievement.press("Enter");
  await expect(experience.getByRole("button", { name: "Remove Improved reporting, reduced errors" }))
    .toBeVisible();
  await experience.getByRole("button", { name: "Remove experience 1" }).click();
  const skill = page.getByRole("textbox", { name: "Skills" });
  await expect(skill).toHaveClass(/ui-expandable-input/);
  await skill.fill("Data analysis");
  await page.getByRole("button", { name: "Add skill" }).click();
  const skillLabel = page.getByText("Data analysis", { exact: true });
  const removeSkill = page.getByRole("button", { name: "Remove Data analysis" });
  await skillLabel.click();
  await expect(removeSkill).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await removeSkill.hover();
  await expect(removeSkill).toHaveCSS("background-color", "rgb(255, 56, 60)");
  await removeSkill.click();
  await expect(skillLabel).toHaveCount(0);
  await name.fill("Jane Example");
  expect(await page.evaluate(() =>
    window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
  )).toBe(false);
  await page.getByRole("button", { name: "Home", exact: true }).click();
  const prompt = page.getByRole("dialog", { name: "Save changes before leaving?" });
  await expect(prompt).toHaveClass(/container_standard_5xl/);
  await expect(prompt.locator(".ui-dialog__body")).toContainText("Personal Information before switching tabs");
  await expect.poll(() => prompt.locator(".ui-dialog__header").evaluate((header) => {
    const title = header.querySelector("h2")!.getBoundingClientRect();
    const close = header.querySelector(".ui-dialog__close")!.getBoundingClientRect();
    return Math.abs(title.top - close.top);
  })).toBeLessThan(1);
  await expect(prompt.locator(".ui-dialog__header").getByRole("button", { name: "Close" })).toBeVisible();
  await expect(prompt.locator(".ui-dialog__footer").getByRole("button", { name: "Save changes" })).toBeVisible();
  await prompt.getByRole("button", { name: "Keep editing" }).click();
  await expect(name).toHaveValue("Jane Example");
  await page.getByRole("button", { name: "Home", exact: true }).click();
  await prompt.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hello Jane" })).toBeVisible();
  await expect(page).toHaveURL("/dashboard/");
  await page.getByRole("button", { name: /^(Profile|Info’s)$/ }).click();
  await expect(name).toHaveValue("Jane Example");
  await name.fill("Discard this draft");
  await page.getByRole("button", { name: "Jobs", exact: true }).click();
  await prompt.getByRole("button", { name: "Discard changes" }).click();
  await page.getByRole("button", { name: /^(Profile|Info’s)$/ }).click();
  await expect(name).toHaveValue("Jane Example");
});
test("profile slides keep drafts, undo, redo, and saves local to each section", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/profile/");
  const pagination = page.getByRole("navigation", { name: "Profile sections" });
  const personal = page.locator(".profile-section").filter({
    has: page.getByRole("heading", { name: "Personal Information" }),
  });
  const education = page.locator(".profile-section").filter({
    has: page.getByRole("heading", { name: "Education" }),
  });
  const name = personal.getByRole("textbox", { name: "Name", exact: true });
  await expect(name).toHaveValue("Jane Doe");
  const previous = pagination.getByRole("button", { name: "Previous profile section" });
  const next = pagination.getByRole("button", { name: "Next profile section" });
  const dots = pagination.locator(".profile-pagination__dots");
  const dotRail = (await dots.boundingBox())!;
  expect((await previous.boundingBox())!.width).toBeCloseTo(dotRail.width);
  expect((await next.boundingBox())!.width).toBeCloseTo(dotRail.width);
  const dotBounds = await dots.locator("button > span").evaluateAll((spans) =>
    spans.map((span) => span.getBoundingClientRect().toJSON()),
  );
  const [firstDot, secondDot] = dotBounds;
  const horizontalInset = firstDot.left - dotRail.x;
  expect(firstDot.top - dotRail.y).toBeCloseTo(horizontalInset);
  expect(dotRail.y + dotRail.height - dotBounds.at(-1).bottom).toBeCloseTo(horizontalInset);
  expect(secondDot.top - firstDot.bottom).toBeCloseTo(8);
  await previous.click();
  await expect(pagination.getByRole("button", { name: "Skills" })).toHaveAttribute("aria-current", "true");
  await next.click();
  await expect(pagination.getByRole("button", { name: "Personal Information" })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("button", { name: "Save Changes" })).toHaveCount(0);
  await name.fill("Jane Updated");
  await expect(personal.getByRole("button", { name: "Save Changes" })).toHaveClass(/black_glass/);
  const viewport = (await page.locator(".profile-form").boundingBox())!;
  expect(viewport.x).toBe(0);
  expect(viewport.width).toBe(1440);
  const sidebar = (await page.locator(".prof-sidebar").boundingBox())!;
  await page.mouse.move(sidebar.x + sidebar.width / 2, sidebar.y + sidebar.height / 2);
  await page.mouse.wheel(0, viewport.height);
  const prompt = page.getByRole("dialog", { name: "Save changes before leaving?" });
  await expect(prompt).toContainText("before moving to another profile section");
  await prompt.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(pagination.getByRole("button", { name: "Education" })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("heading", { name: "Profile", exact: true })).not.toBeInViewport();
  const add = education.getByRole("button", { name: "Add degree" });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await add.click();
  const undo = education.getByRole("button", { name: "Undo Changes" });
  await expect(undo).toHaveClass(/\bglass\b/);
  expect((await undo.boundingBox())!.x).toBeGreaterThan((await add.boundingBox())!.x);
  const faces = await education.evaluateHandle((card) => {
    let maximum = 0;
    const countFaces = () => {
      for (const slot of card.querySelectorAll(".profile-change-face")) {
        maximum = Math.max(maximum, slot.childElementCount);
      }
    };
    const observer = new MutationObserver(countFaces);
    observer.observe(card, { childList: true, subtree: true });
    countFaces();
    return { finish: () => { observer.disconnect(); return maximum; } };
  });
  await undo.click();
  await expect(education.getByRole("button", { name: "Remove degree 1" })).toHaveCount(0);
  const redo = education.getByRole("button", { name: "Redo Changes" });
  const confirm = education.getByRole("button", { name: "Confirm", exact: true });
  await expect(redo).toBeFocused();
  await expect(education.getByRole("button", { name: "Save Changes" })).toHaveCount(0);
  await confirm.click();
  await expect(education.getByRole("button", { name: "Confirmed", exact: true })).toHaveClass(/green-glass/);
  await expect(redo).toHaveCount(0);
  await expect(confirm).toHaveCount(0);
  await add.click();
  await undo.click();
  await expect(confirm).toBeVisible();
  await add.click();
  await expect(undo).toBeVisible();
  await expect(confirm).toHaveCount(0);
  await undo.click();
  await redo.click();
  await expect(confirm).toHaveCount(0);
  await expect(undo).toBeFocused();
  await expect(education.getByRole("button", { name: "Remove degree 1" })).toBeVisible();
  await expect(education.locator(".profile-save-button .profile-change-face__content")).toHaveText("Save Changes");
  expect(await faces.evaluate((tracker) => tracker.finish())).toBe(1);
  await faces.dispose();
  await page.emulateMedia({ reducedMotion: "reduce" });
  const card = (await education.boundingBox())!;
  expect(card.y).toBeGreaterThan(0);
  expect(card.y + card.height).toBeLessThan(900);
  expect(card.x).toBeGreaterThan(sidebar.x + sidebar.width);
  expect(card.x + card.width).toBeLessThan((await pagination.boundingBox())!.x);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(pagination).toBeHidden();
  const save = education.getByRole("button", { name: "Save Changes", exact: true });
  expect((await undo.boundingBox())!.y).toBeGreaterThan((await add.boundingBox())!.y);
  expect((await save.boundingBox())!.width).toBeGreaterThan((await undo.boundingBox())!.width);
  await page.route("**/dashboard/api/user-info/save/", (route) =>
    route.fulfill({ status: 503, json: { code: "education_save_unavailable" } }),
    { times: 1 },
  );
  await save.click();
  const notice = page.locator(".ui-toast__surface[data-tone='error']");
  await expect(notice).toContainText("Education saving is temporarily unavailable.");
  await expect(page.locator(".ui-toasts")).toHaveCSS("position", "fixed");
  await expect(education.getByRole("button", { name: "Remove degree 1" })).toBeVisible();
  await notice.getByRole("button", { name: "Dismiss notification" }).click();
  await expect(notice).toHaveCount(0);
  const saving = page.waitForRequest("**/dashboard/api/user-info/save/");
  await save.click();
  expect((await saving).postDataJSON()).toEqual({
    education_records: [expect.objectContaining({ degree: "" })],
    removed_education_ids: [],
  });
  await expect(save).toHaveCount(0);
  await expect(undo).toHaveCount(0);
  await page.locator(".profile-form").evaluate((form) => { form.scrollTop = 0; });
  await expect.poll(async () => {
    const preview = (await education.boundingBox())!;
    const dock = (await page.locator(".prof-sidebar").boundingBox())!;
    return dock.y - preview.y;
  }).toBeCloseTo(16, 0);
  await expect(name).toHaveValue("Jane Updated");
  await expect(personal.getByRole("button", { name: "Save Changes" })).toHaveCount(0);
});
test("returning to Profile replays visible skills while slider movement stays quiet", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    const animate = HTMLElement.prototype.animate;
    HTMLElement.prototype.animate = function (...args) {
      if (this.matches(".ui-tags__chip")) {
        const root = document.documentElement;
        root.dataset.tagReveals = String(Number(root.dataset.tagReveals ?? 0) + 1);
      }
      return animate.apply(this, args);
    };
  });
  await page.goto("/dashboard/profile/");
  const rail = page.getByRole("navigation", { name: "Profile sections" });
  const skills = rail.getByRole("button", { name: "Skills" });
  await skills.click();
  await expect(skills).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("button", { name: "Remove Python" })).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-tag-reveals");
  const input = page.getByRole("textbox", { name: "Skills", exact: true });
  await input.fill("Unsubmitted skill");
  const dashboard = page.getByRole("navigation", { name: "Dashboard navigation" });
  await dashboard.getByRole("button", { name: "Home", exact: true }).click();
  await dashboard.getByRole("button", { name: "Profile", exact: true }).click();
  await expect(input).toHaveValue("Unsubmitted skill");
  await expect(skills).toHaveAttribute("aria-current", "true");
  await expect(page.locator("html")).toHaveAttribute("data-tag-reveals", "2");
  await page.getByRole("button", { name: "Remove Python" }).click();
  await expect(page.getByRole("button", { name: "Remove SQL" })).toBeFocused();
  await page.getByRole("button", { name: "Remove SQL" }).press("Enter");
  await expect(input).toBeFocused();
  await expect(page.locator(".profile-section--skills .ui-tags__list")).toBeHidden();
  await input.press("Enter");
  await expect(page.getByRole("button", { name: "Remove Unsubmitted skill" })).toBeVisible();
});
test("PIN and API failures retain server gates", async ({ page, context }) => {
  await context.clearCookies();
  await page.goto("/dashboard/");
  const gate = page.getByRole("dialog", { name: "Enter Pin" });
  const pin = gate.getByLabel("Pin code");
  await expect(gate.locator(".ui-dialog__body")).toHaveCSS("overflow", "visible");
  await expect(pin).toBeFocused();
  await expect(pin).toHaveAttribute("inputmode", "numeric");
  await page.keyboard.press("Escape");
  await expect(gate).toBeVisible();
  await pin.fill("x1a2");
  await expect(pin).toHaveValue("12");
  const cdp = await context.newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", {
    nodeId: root.nodeId,
    selector: 'input[name="pin"]',
  });
  await cdp.send("CSS.forcePseudoState", {
    nodeId,
    forcedPseudoClasses: ["autofill", "-webkit-autofill"],
  });
  await expect(pin).toHaveCSS("box-shadow", /inset/);
  await cdp.detach();
  await gate.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(gate.getByRole("alert")).toHaveText(
    "Invalid pin code. Please try again.",
  );
  await expect(pin).toHaveAttribute("aria-invalid", "true");
  const result = await page.request.get("/dashboard/api/jobs/");
  expect(result.status()).toBe(403);
  expect((await result.json()).code).toBe("pin_required");
  await pin.fill("2468");
  await expect(gate.getByRole("alert")).toHaveCount(0);
  await pin.press("Enter");
  await expect(page).toHaveURL(/\/auth\/login\//);
  await expect(page.getByRole("dialog", { name: "Welcome" })).toBeVisible();
});
test("sign-in modal opens from the landing header and hands off to Google", async ({ page, context }) => {
  await context.clearCookies({ name: "prof_fixture_authenticated" });
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Sign In", exact: true });
  await expect(trigger.locator("svg")).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  const icon = (await trigger.locator("svg").boundingBox())!;
  const label = (await trigger.locator("span").boundingBox())!;
  expect(icon.y + icon.height).toBeLessThan(label.y);
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Welcome" });
  await expect(dialog).toHaveClass(/glass-transparent/);
  await expect(
    dialog
      .locator(".ui-dialog__body")
      .getByText("Sign in or create your account with Google"),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await trigger.press("Enter");
  const remember = dialog.getByRole("checkbox", { name: "Keep me signed in." });
  await expect(remember).toBeChecked();
  await remember.uncheck();
  await context.route("**/social-auth/login/google-oauth2/?remember=0", (route) =>
    route.fulfill({ body: "Google OAuth fixture" }),
  );
  const popupPromise = context.waitForEvent("page");
  await dialog.getByRole("button", { name: "Continue with Google" }).click();
  const popup = await popupPromise;
  await expect(popup.getByText("Google OAuth fixture")).toBeVisible();
  await expect(page).toHaveURL("/");
  await popup.close();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toBeHidden();
});
test("landing fallback, anchors and reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = (() =>
      null) as typeof HTMLCanvasElement.prototype.getContext;
  });
  await page.goto("/");
  await expect(page.locator("#stage .headline--desktop")).toBeVisible();
  await expect(page.locator("#stage")).toHaveClass(/p3/);
  const header = page.locator(".prof-header");
  await expect(header).toHaveClass(/transparent_black_glass/);
  await expect(header).toHaveCSS("position", "fixed");
  await expect(header.locator(".prof-header__links")).toHaveCSS("gap", "32px");
  const whyProf = header.getByRole("link", { name: "Why Prof" });
  const howItWorks = header.getByRole("link", { name: "How it works" });
  await expect(whyProf).toHaveCSS("font-size", "13px");
  await whyProf.focus();
  await whyProf.press("Enter");
  await expect(page).toHaveURL("/");
  await expect(page.locator("#problem")).toBeFocused();
  await expect(whyProf).toHaveAttribute("aria-current", "location");
  await expect(whyProf).toHaveCSS("color", "rgb(0, 136, 255)");
  await expect(header).toHaveClass(/glass-transparent/);
  await page.locator("#solution").evaluate((section) => section.scrollIntoView());
  await expect(howItWorks).toHaveAttribute("aria-current", "location");
  await page.goto("/__components/");
  await expect(page).toHaveURL("/__components/");
  await header.getByRole("link", { name: "Pricing" }).click();
  await expect(page).toHaveURL("/");
  await expect(header.getByRole("link", { name: "Pricing" })).toHaveAttribute(
    "aria-current",
    "location",
  );
  await page.goto("/");
  const readMore = page.getByRole("button", { name: "Read more" });
  await expect(page.locator(".ui-page-load")).toHaveCount(0);
  await expect(readMore).toHaveClass(/transparent_black_glass/);
  await readMore.click();
  await expect(page).toHaveURL("/");
  await expect(page.locator("#problem")).toBeFocused();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await header.getByRole("link", { name: "Pricing" }).click();
  await howItWorks.click();
  await expect(page).toHaveURL("/");
  await expect(howItWorks).toHaveAttribute("aria-current", "location");
  await expect
    .poll(() =>
      header.evaluate((element) => {
        const clearance = element.getBoundingClientRect().bottom;
        const top = document.getElementById("solution")!.getBoundingClientRect().top;
        return Math.abs(top - clearance);
      }),
    )
    .toBeLessThan(2);
});

test("checkout failure stays actionable and does not report success", async ({
  page,
}) => {
  await page.goto("/dashboard/");
  await page.getByRole("button", { name: "Add funds", exact: true }).click();
  await page.getByLabel("Amount (USD)").fill("10");
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "service is unavailable" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Continue to payment" }),
  ).toBeEnabled();
});

test("expired sessions retain useful error feedback", async ({ page }) => {
  await page.route("**/dashboard/api/jobs/**", (route) =>
    route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ code: "authentication_required" }),
    }),
  );
  await page.goto("/dashboard/jobs/");
  await expect(
    page.getByRole("alert").filter({ hasText: "Your session expired" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry" })).toBeEnabled();
});

test("shared containers, keyboard dropdowns, and dialog focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/__components/");
  const shell = page
    .getByRole("heading", { name: "Standard 6xl", exact: true })
    .locator("../..");
  const geometry = await shell.evaluate((element) => {
    const style = getComputedStyle(element);
    return { radius: style.borderTopLeftRadius, padding: style.paddingTop };
  });
  expect(geometry).toEqual({ radius: "52px", padding: "32px" });
  const options = page.getByLabel("Options", { exact: true });
  const chevronGaps = await options.evaluate((trigger) => {
    trigger.style.minBlockSize = "80px";
    const chevron = trigger.querySelector(".ui-dropdown__chevron")!;
    const buttonBounds = trigger.getBoundingClientRect();
    const iconBounds = chevron.getBoundingClientRect();
    trigger.style.removeProperty("min-block-size");
    return {
      top: iconBounds.top - buttonBounds.top,
      bottom: buttonBounds.bottom - iconBounds.bottom,
    };
  });
  expect(chevronGaps.bottom).toBeLessThan(chevronGaps.top);
  const email = page.getByRole("textbox", { name: "Email", exact: true });
  await options.focus();
  await page.keyboard.press("Shift+Tab");
  await expect(email).toBeFocused();
  await expect(email).toHaveCSS("outline-style", "none");
  const blue = await page.evaluate(() =>
    getComputedStyle(document.documentElement)
      .getPropertyValue("--color-blue")
      .trim(),
  );
  await expect(email.locator("..")).toHaveCSS("border-top-color", blue);
  await options.press("ArrowDown");
  await page.getByRole("listbox").press("End");
  await page.getByRole("listbox").press("Enter");
  await expect(options).toContainText("A longer second option");
  await page.getByRole("button", { name: "Open dialog", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Open dialog", exact: true }),
  ).toBeFocused();
});

test("tab returns and dialog reopens start fresh ordered surface reveals", async ({ page }) => {
  await page.addInitScript(() => {
    const animate = HTMLElement.prototype.animate;
    HTMLElement.prototype.animate = function (...args) {
      const dataset = document.documentElement.dataset;
      const panel = this.closest('[role="tabpanel"]');
      if (panel) dataset.lastPanelReveal = panel.textContent?.trim();
      if (this.matches(".ui-dialog__header")) {
        dataset.dialogReveals = String(Number(dataset.dialogReveals ?? 0) + 1);
      }
      return animate.apply(this, args);
    };
  });
  await page.goto("/__components/");
  const rail = page.getByRole("tablist", { name: "General tabs" });
  const root = page.locator("html");
  await rail.evaluate((element) => element.scrollIntoView({ block: "center" }));
  await rail.getByRole("tab", { name: "Second" }).click();
  await expect(page.getByRole("tabpanel", { name: "Second" })).toHaveText("Second panel");
  await expect(root).toHaveAttribute("data-last-panel-reveal", "Second panel");
  await rail.getByRole("tab", { name: "Second" }).press("ArrowLeft");
  await expect(root).toHaveAttribute("data-last-panel-reveal", "First panel");
  const open = page.getByRole("button", { name: "Open dialog", exact: true });
  await open.click();
  await expect(root).toHaveAttribute("data-dialog-reveals", "1");
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await open.click();
  await expect(root).toHaveAttribute("data-dialog-reveals", "2");
});

test("container footers match their shell inset above and below", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const checkInsets = async (footers: ReturnType<typeof page.locator>) => {
    await expect(footers.first()).toBeVisible();
    await expect.poll(() => footers.evaluateAll((slots) => slots.flatMap((footer) => {
      if (!footer.getClientRects().length) return [];
      let previous = footer.previousElementSibling;
      while (previous && !previous.getClientRects().length)
        previous = previous.previousElementSibling;
      if (!previous) return [];
      const shell = footer.parentElement!;
      const box = footer.getBoundingClientRect();
      const bodyEnd = previous.getBoundingClientRect().bottom;
      const above = box.top - bodyEnd;
      const below = shell.getBoundingClientRect().bottom - box.bottom;
      return Math.abs(above - below) > 1 ? [{ above, below, shell: shell.className }] : [];
    }))).toEqual([]);
  };
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/dashboard/");
    await checkInsets(page.locator(".dashboard-grid .container__footer"));
    await page.getByRole("button", { name: "Search preferences" }).click();
    await checkInsets(page.getByRole("dialog", { name: "Search Preferences" }).locator(".container__footer"));
    await page.goto("/dashboard/jobs/");
    await checkInsets(page.locator("[data-job-id] .container__footer"));
    await page.route("**/dashboard/api/user-info/", async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        json: {
          ...await response.json(),
          education: Array.from({ length: 5 }, () => ({
            degree: "BSc", institution: "Fixture University", start_year: "2020",
          })),
        },
      });
    });
    await page.goto("/dashboard/profile/");
    const education = page.getByRole("region", { name: "Education fields", exact: true });
    await expect.poll(() => education.evaluate((body) => body.scrollHeight > body.clientHeight)).toBe(true);
    await checkInsets(page.locator(".profile-section .container__footer:not(:empty)"));
    await education.evaluate((body) => { body.scrollTop = body.scrollHeight; });
    await checkInsets(page.locator(".profile-section .container__footer:not(:empty)"));
    await page.unroute("**/dashboard/api/user-info/");
    await page.goto("/");
    await checkInsets(page.locator(".landing-card .container__footer"));
  }
});

test("toast radius follows message wrapping", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/__components/");
  await page.getByRole("button", { name: "Toast", exact: true }).click();
  const toast = page.locator(".ui-toast__surface");
  await expect(toast.locator(".ui-card-emoji.glass")).toHaveCSS("width", "32px");
  const check = toast.locator("svg.ui-toast__icon");
  await expect(check).toHaveCSS("width", "28px");
  await expect(check.locator("path")).toHaveAttribute("d", "m8 12 2.5 2.5L16 9");
  const close = toast.getByRole("button", { name: "Dismiss notification" });
  await expect(close.locator(".ui-glass-icon-button__inset")).toHaveCSS("width", "32px");
  await expect(close).toHaveCSS("width", "44px");
  await expect(toast).toHaveCSS("border-top-left-radius", "9999px");
  const narrow = await page.addStyleTag({ content: ".ui-toasts { inline-size: 180px; }" });
  await expect(toast).toHaveCSS("border-top-left-radius", "24px");
  await narrow.evaluate((style) => style.remove());
  await expect(toast).toHaveCSS("border-top-left-radius", "9999px");
});

test("landing cards use consistent glass icons and aligned footers", async ({ page }) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const features = page.locator(".feature-card");
    const stat = page.locator(".stat-card").first();
    await expect(stat).toHaveClass(/container_standard_6xl/);
    await expect(stat).toHaveCSS("text-align", "center");
    const stepNumber = page.locator(".step-number").first();
    const numberBounds = (await stepNumber.boundingBox())!;
    const stepHeader = page.locator(".step-card .ui-card-title").first();
    const stepIcon = (await stepHeader.locator(".ui-card-emoji").boundingBox())!;
    expect(numberBounds.y + numberBounds.height / 2).toBeCloseTo(stepIcon.y + stepIcon.height / 2, 0);
    expect(stepIcon.y).toBeCloseTo((await stepHeader.boundingBox())!.y, 0);
    const popular = page.locator(".tier-popular");
    await expect(popular).toHaveCSS("text-align", "center");
    await expect(popular.locator(".tier-per")).toHaveCSS("color", "rgb(7, 7, 7)");
    const badge = popular.locator(".tier-badge.glass-transparent");
    const badgeBounds = (await badge.boundingBox())!;
    const tierBounds = (await popular.boundingBox())!;
    expect(badgeBounds.y + badgeBounds.height / 2).toBeCloseTo(tierBounds.y, 0);
    const trust = page.locator(".trust-grid.container_standard_6xl");
    await expect(trust.locator(".trust-item > .trust-icon")).toHaveCount(5);
    if (width > 960) await expect(trust).toBeVisible();
    else await expect(trust).toBeHidden();
    await expect(features).toHaveCount(4);
    for (const card of await features.all()) {
      const icon = card.locator(".ui-card-emoji.glass");
      await expect(icon).toHaveCSS("width", "32px");
      await expect(icon).toHaveCSS("height", "32px");
      const iconBounds = (await icon.boundingBox())!;
      const titleBounds = (await card.locator(".ui-card-title > span:last-child").boundingBox())!;
      expect(iconBounds.x + iconBounds.width).toBeLessThan(titleBounds.x);
      await expect(card.locator(".ui-card-footer > .feature-tag.blue-glass")).toBeVisible();
    }
    if (width > 960) {
      const footers = await page.locator(".feature-card .ui-card-footer").all();
      expect((await footers[0].boundingBox())!.y).toBeCloseTo((await footers[1].boundingBox())!.y);
    }
  }
});

test("shared shell fills the viewport and keeps navigation in place", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of [320, 390, 960, 961, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(
      page.getByRole("link", { name: "Skip to content" }),
    ).toHaveCount(0);
    await expect(page.locator(".prof-header .prof-brand img")).toHaveCount(0);
    await expect(page.locator(".prof-header")).toHaveCSS(
      "color",
      "rgb(248, 248, 248)",
    );
    await expect(page.locator(".prof-header__action")).toHaveClass(
      /transparent_black_glass/,
    );
    const dashboard = page.getByRole("link", { name: "Dashboard", exact: true });
    if (width <= 960) await expect(dashboard.locator("svg")).toBeVisible();
    else await expect(dashboard.locator("svg")).toBeHidden();
    await expect(page.locator(".prof-header__mobile-brand")).toHaveCount(0);
    if (width <= 960) {
      const shift = await page
        .locator(".hero-glass-stage")
        .evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42);
      expect(shift).toBe(-44);
      const icon = (await dashboard.locator("svg").boundingBox())!;
      const label = (await dashboard.locator("span").boundingBox())!;
      expect(icon.y + icon.height).toBeLessThan(label.y);
    }
    await expect(page.locator(".prof-header__action")).toHaveCSS(
      "background-color",
      "rgba(0, 0, 0, 0)",
    );
    const material = await page
      .locator(".prof-header__action")
      .evaluate((el) => {
        const paint = getComputedStyle(el, "::before");
        return { blur: paint.backdropFilter, tint: paint.backgroundImage };
      });
    expect(material.blur).toContain("blur(");
    expect(material.tint).toMatch(/0\.4|40%/);
    const header = await page.locator(".prof-header").boundingBox();
    const bounds = await page
      .locator(".prof-footer > .container")
      .boundingBox();
    expect(header!.x).toBeCloseTo(bounds!.x);
    expect(header!.width).toBeCloseTo(bounds!.width);
    expect(header!.width).toBeGreaterThan(200);
    expect(header!.width).toBeLessThanOrEqual(1200);
    if (width <= 960) {
      expect(header!.y + header!.height).toBeCloseTo(884);
      expect(
        (await page.locator(".prof-header__action").boundingBox())!.height,
      ).toBe(56);
    } else expect(header!.y).toBeLessThan(25);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
    await page.locator(".prof-footer").scrollIntoViewIfNeeded();
    await expect(page.locator("html")).not.toHaveClass(/prof-header-on-hero/);
    await expect(page.locator(".prof-header")).toHaveCSS(
      "color",
      "rgb(7, 7, 7)",
    );
    if (width <= 960) {
      await expect(page.locator(".prof-header__action")).toHaveClass(
        /transparent_black_glass/,
      );
      const cta = await page.locator(".landing-cta").boundingBox();
      expect(cta!.x + cta!.width / 2).toBeCloseTo(width / 2, 0);
      expect(
        await page
          .locator(".prof-app")
          .evaluate((el) => getComputedStyle(el).paddingBottom),
      ).toBe("0px");
    }
    const scrolledHeader = await page.locator(".prof-header").boundingBox();
    expect(scrolledHeader!.y).toBeCloseTo(header!.y);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/");
  await expect(page.locator(".prof-sidebar")).toHaveCSS("position", "fixed");
  const desktopProfile = page
    .getByRole("navigation", { name: "Dashboard navigation" })
    .getByRole("button", { name: "Profile", exact: true });
  const desktopIcon = (await desktopProfile.locator("svg").boundingBox())!;
  const desktopLabel = (await desktopProfile.getByText("Profile", { exact: true }).boundingBox())!;
  expect(desktopIcon.x + desktopIcon.width).toBeLessThan(desktopLabel.x);
  await expect(page.getByRole("button", { name: "Sign out" }).getByText("Sign out")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Sign out", exact: true }),
  ).toBeVisible();
  expect(
    await page.locator(".prof-signout").evaluate((el) => {
      const panel = el
        .closest(".prof-sidebar__surface")!
        .getBoundingClientRect();
      const link = el.getBoundingClientRect();
      return link.bottom <= panel.bottom;
    }),
  ).toBe(true);
});

test("shared buttons meet the height floor and mobile dock islands align", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/__components/");
    await expect(
      page.getByRole("heading", { name: "Standard 6xl", exact: true }),
    ).toBeVisible();
    const shortButtons = await page
      .locator(".ui-glass-button, .ui-glass-icon-button")
      .evaluateAll((elements) =>
        elements
          .filter(
            (el) =>
              el.getBoundingClientRect().width > 0 &&
              el.getBoundingClientRect().height < 44,
          )
          .map((el) => el.getAttribute("aria-label") || el.textContent),
      );
    expect(shortButtons).toEqual([]);
  }
  for (const width of [320, 390, 844, 960]) {
    await page.setViewportSize({ width, height: width === 844 ? 390 : 900 });
    await page.goto("/dashboard/");
    const dock = page.getByRole("navigation", { name: "Dashboard navigation" });
    const nav = await dock.boundingBox();
    const logout = await page.locator(".prof-signout").boundingBox();
    const profile = page.getByRole("button", { name: "Profile", exact: true });
    const profileBox = (await profile.boundingBox())!;
    expect(profileBox.x + profileBox.width).toBeLessThan(nav!.x);
    expect(profileBox.y).toBe(nav!.y);
    expect(profileBox.height).toBe(nav!.height);
    expect(profileBox.width).toBe(profileBox.height);
    for (const action of [profile, page.getByRole("button", { name: "Sign out" })]) {
      await expect(action.locator("span:not([aria-hidden])")).toBeHidden();
      const box = (await action.boundingBox())!;
      const icon = (await action.locator("svg").boundingBox())!;
      expect(icon.x + icon.width / 2).toBeCloseTo(box.x + box.width / 2, 0);
      expect(icon.y + icon.height / 2).toBeCloseTo(box.y + box.height / 2, 0);
    }
    expect(nav!.height).toBe(56);
    expect(logout!.height).toBe(nav!.height);
    expect(logout!.y).toBe(nav!.y);
    expect(logout!.width).toBe(logout!.height);
    for (const item of await dock.getByRole("button").all()) {
      const icon = (await item.locator("svg").boundingBox())!;
      const label = (await item.locator("span").boundingBox())!;
      expect(icon.y + icon.height).toBeLessThan(label.y);
      expect(icon.x + icon.width / 2).toBeCloseTo(label.x + label.width / 2, 0);
    }
  }
});

test("black materials use light glass when the app theme changes", async ({
  page,
}) => {
  await page.goto("/__components/");
  await expect(
    page.getByRole("button", { name: "Black glass", exact: true }),
  ).toBeVisible();
  const paint = () =>
    page
      .locator(".black_glass, .transparent_black_glass")
      .evaluateAll((elements) =>
        elements.map((el) => {
          const body = getComputedStyle(el, "::before"),
            rim = getComputedStyle(el, "::after");
          return {
            color: getComputedStyle(el).color,
            body: body.backgroundImage,
            rim: rim.backgroundImage,
            blur: body.backdropFilter,
          };
        }),
      );
  const light = await paint();
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await expect
    .poll(async () =>
      (await paint()).every((material) => material.color === "rgb(7, 7, 7)"),
    )
    .toBe(true);
  const dark = await paint();
  expect(dark).not.toEqual(light);
  expect(dark.some((material) => material.body.includes("248, 248, 248"))).toBe(
    true,
  );
  await page.evaluate(() => document.documentElement.classList.remove("dark"));
  await expect.poll(paint).toEqual(light);
  expect(light.every((material) => material.rim !== "none")).toBe(true);
  expect(
    light.every((material) => material.color === "rgb(248, 248, 248)"),
  ).toBe(true);
});

test("homepage footer finishes with equal compact gutters", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/");
  await expect(page.locator(".landing-cta")).toBeVisible();
  await page.locator(".prof-footer").scrollIntoViewIfNeeded();
  const gaps = await page
    .locator(".prof-footer > .container")
    .evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return {
        left: rect.left,
        right: document.documentElement.clientWidth - rect.right,
        bottom: innerHeight - rect.bottom,
      };
    });
  expect(gaps.left).toBe(16);
  expect(gaps.right).toBe(gaps.left);
  // The browser rounds the final scroll offset to a whole pixel.
  expect(Math.abs(gaps.bottom - gaps.left)).toBeLessThanOrEqual(1);
});

test("dock measures one destination in either direction and on interruption", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard/");
  const rail = page.getByRole("navigation", { name: "Dashboard navigation" });
  const home = rail.getByRole("button", { name: "Home", exact: true });
  const jobs = rail.getByRole("button", { name: "Jobs", exact: true });
  const sample = () =>
    rail.evaluate(async (element) => {
      const frames: { left: string; width: string }[] = [];
      for (let frame = 0; frame < 24; frame++) {
        await new Promise(requestAnimationFrame);
        frames.push({
          left: element.style.getPropertyValue("--active-indicator-left"),
          width: element.style.getPropertyValue("--active-indicator-width"),
        });
      }
      const active = element.querySelector<HTMLElement>(
        '[aria-current="page"]',
      )!;
      return { frames, left: active.offsetLeft, width: active.offsetWidth };
    });
  for (const target of [jobs, home]) {
    await target.click();
    const result = await sample();
    expect(new Set(result.frames.map((frame) => frame.left)).size).toBe(1);
    expect(new Set(result.frames.map((frame) => frame.width)).size).toBe(1);
    expect(parseFloat(result.frames.at(-1)!.left)).toBeCloseTo(result.left, 0);
    expect(parseFloat(result.frames.at(-1)!.width)).toBeCloseTo(
      result.width,
      0,
    );
  }
  await jobs.click();
  await home.click();
  const interrupted = await sample();
  expect(parseFloat(interrupted.frames.at(-1)!.left)).toBeCloseTo(
    interrupted.left,
    0,
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await jobs.focus();
  await jobs.press("Enter");
  await expect(jobs).toHaveAttribute("aria-current", "page");
});
