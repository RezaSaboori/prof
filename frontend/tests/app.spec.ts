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
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const width of [320, 390, 844, 959, 960, 961, 1440]) {
    await page.setViewportSize({ width, height: width === 844 ? 390 : 900 });
    await page.goto("/dashboard/");
    await expect(page.getByRole("heading", { name: "Hi Jane" })).toBeVisible();
    await page.getByRole("link", { name: "Info’s", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Your information", exact: true }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Jobs", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Your Jobs" }),
    ).toBeVisible();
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
test("profile save and dirty navigation protection", async ({ page }) => {
  await page.goto("/dashboard/infos/");
  const name = page.getByRole("textbox", { name: "Full Name", exact: true });
  await expect(name).toHaveValue("Jane Doe");
  await name.fill("Jane Example");
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Unsaved changes" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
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
