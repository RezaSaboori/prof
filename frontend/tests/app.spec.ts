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
    await expect(page.getByRole("heading", { name: "Hi Jane" })).toBeVisible();
    await page.getByRole("button", { name: "Info’s", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Your information", exact: true }),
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
test("search state, stop and settings focus", async ({ page }) => {
  await page.goto("/dashboard/");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Stop on this site" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Stop on this site" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Stop on this site" }).click();
  await page
    .getByRole("button", { name: "Search preferences", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Search preferences", exact: true }),
  ).toBeFocused();
});
test("document edits, undo, save, revisions and sanitized preview", async ({
  page,
}) => {
  await page.goto("/dashboard/jobs/");
  await page
    .getByRole("button", { name: "Resume", exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("textbox", { name: "Document content" });
  await editor.fill("# Updated resume\n<script>window.BAD=true</script>");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(editor).not.toHaveValue(/Updated/);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(editor).toHaveValue(/Updated/);
  await page.getByRole("button", { name: "Save Changes", exact: true }).click();
  await expect(
    page.getByText("Document saved.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.locator(".document-preview script")).toHaveCount(0);
  await page
    .getByRole("textbox", { name: "Revision instruction" })
    .fill("Make this concise");
  await page.getByRole("button", { name: "Revise", exact: true }).click();
  await expect(
    page.getByText("Revised for this role.", { exact: false }),
  ).toBeVisible();
});
test("profile drafts survive tab switching and save", async ({ page }) => {
  await page.goto("/dashboard/infos/");
  const name = page.getByRole("textbox", { name: "Full Name", exact: true });
  await expect(name).toHaveValue("Jane Doe");
  await name.fill("Jane Example");
  await page.getByRole("button", { name: "Home", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hi Jane" })).toBeVisible();
  await expect(page).toHaveURL("/dashboard/");
  await page.getByRole("button", { name: "Info’s", exact: true }).click();
  await expect(name).toHaveValue("Jane Example");
  await page
    .getByRole("button", { name: "Confirm information", exact: true })
    .click();
  await expect(
    page.getByText("Your information has been saved.", { exact: true }),
  ).toBeVisible();
});
test("PIN and API failures retain server gates", async ({ page, context }) => {
  await context.clearCookies();
  await page.goto("/dashboard/");
  await expect(
    page.getByRole("heading", { name: "Welcome to Prof" }),
  ).toBeVisible();
  await page.getByLabel("Access PIN").fill("incorrect-pin");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Invalid pin" }),
  ).toContainText("Invalid pin");
  const result = await page.request.get("/dashboard/api/jobs/");
  expect(result.status()).toBe(403);
  expect((await result.json()).code).toBe("pin_required");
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
  await page.locator('a[href="#problem"]').first().click();
  await expect(page).toHaveURL(/#problem/);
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

test("upload validates size and preserves explicit send for analysis", async ({
  page,
}) => {
  await page.goto("/dashboard/infos/");
  await page.getByLabel("Resume PDF").setInputFiles({
    name: "resume.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("not a PDF"),
  });
  await expect(
    page.getByText("Choose a PDF no larger than 10 MB."),
  ).toBeVisible();
  await page.getByLabel("Resume PDF").setInputFiles({
    name: "resume.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4 fixture"),
  });
  await expect(
    page.getByRole("button", { name: "Send for analysis" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Send for analysis" }).click();
  await expect(
    page.getByText(
      "Your resume is being analyzed. You can return here to review it.",
    ),
  ).toBeVisible();
});

test("expired sessions retain useful error feedback", async ({ page }) => {
  await page.route("**/dashboard/api/jobs/", (route) =>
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

test("shared shell fills the viewport and keeps navigation beside the footer", async ({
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
    if (width <= 960) {
      await expect(page.locator(".prof-header__mobile-brand")).toBeVisible();
      const shift = await page
        .locator(".hero-glass-stage")
        .evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42);
      expect(shift).toBe(-44);
      await expect(page.locator(".prof-header__mobile-brand")).toHaveClass(
        /transparent_black_glass/,
      );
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
      ).toBe(52);
      expect(
        (await page.locator(".prof-header__mobile-brand").boundingBox())!
          .height,
      ).toBe(52);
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
      await expect(page.locator(".prof-header__mobile-brand")).not.toHaveClass(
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
  const before = await page.locator(".prof-sidebar").boundingBox();
  await page.locator(".prof-footer").scrollIntoViewIfNeeded();
  const after = await page.locator(".prof-sidebar").boundingBox();
  expect(after!.y).toBeCloseTo(before!.y);
  await expect(
    page.getByRole("link", { name: "Sign out", exact: true }),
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
    const nav = await page
      .locator(".prof-sidebar .prof-navigation")
      .boundingBox();
    const logout = await page.locator(".prof-signout").boundingBox();
    expect(nav!.height).toBe(52);
    expect(logout!.height).toBe(nav!.height);
    expect(logout!.y).toBe(nav!.y);
    expect(logout!.width).toBe(logout!.height);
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
  expect(gaps.bottom).toBeCloseTo(gaps.left, 0);
});

test("expanding dock measures one destination in either direction and on interruption", async ({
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
  await jobs.click();
  await expect(jobs).toHaveAttribute("aria-current", "page");
});
