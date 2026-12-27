import { test, expect } from "@playwright/test";

test("wallet exposes held credit on hover and focus and updates in both directions", async ({
  page,
  context,
}) => {
  await context.addCookies([
    { name: "prof_fixture_pin", value: "1", url: "http://127.0.0.1:18763" },
    {
      name: "prof_fixture_authenticated",
      value: "1",
      url: "http://127.0.0.1:18763",
    },
  ]);
  await context.request.get("/dashboard/api/fixture/reset/");
  let balance = { balance: "18.00", held_cents: 200 };
  await page.route("**/dashboard/api/balance/", (route) =>
    route.fulfill({ json: balance }),
  );
  await page.goto("/dashboard/");
  const amount = page.locator(".balance-value");
  await expect(amount).toHaveText("$18.00");
  const typography = await amount.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      size: style.getPropertyValue("--font-size-2xl").trim(),
      weight: style.getPropertyValue("--font-weight-bold").trim(),
    };
  });
  await expect(amount).toHaveCSS("font-size", typography.size);
  await expect(amount).toHaveCSS("font-weight", typography.weight);
  const reserved = page.getByRole("button", {
    name: "Reserved balance: $2.00",
    exact: true,
  });
  await reserved.hover();
  await expect(page.getByRole("tooltip")).toContainText(
    "Unused credit returns after settlement.",
  );
  await page.mouse.move(0, 0);
  await reserved.focus();
  await expect(page.getByRole("tooltip")).toBeVisible();
  balance = { balance: "15.00", held_cents: 500 };
  await page.evaluate(() =>
    window.dispatchEvent(new Event("prof:wallet-changed")),
  );
  await expect(amount).toHaveText("$15.00");
  await expect(
    page.getByRole("button", { name: "Reserved balance: $5.00", exact: true }),
  ).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  balance = { balance: "20.00", held_cents: 0 };
  await page.evaluate(() =>
    window.dispatchEvent(new Event("prof:wallet-changed")),
  );
  await expect(amount).toHaveText("$20.00");
  await expect(page.locator(".balance-reserved-trigger")).toHaveCount(0);
});

test("wallet reservations sit below the balance and decoration follows card height", async ({
  page,
  context,
}) => {
  await context.addCookies([
    { name: "prof_fixture_pin", value: "1", url: "http://127.0.0.1:18763" },
    {
      name: "prof_fixture_authenticated",
      value: "1",
      url: "http://127.0.0.1:18763",
    },
  ]);
  await context.request.get("/dashboard/api/fixture/reset/");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/dashboard/api/balance/", (route) =>
    route.fulfill({ json: { balance: "18.00", held_cents: 200 } }),
  );
  for (const width of [320, 390, 452, 844, 960, 961, 1920]) {
    await page.setViewportSize({ width, height: width === 844 ? 390 : 900 });
    await page.goto("/dashboard/");
    await expect(page.locator(".balance-reserved-trigger")).toBeVisible();
    const geometry = await page
      .locator(".dashboard-balance")
      .evaluate((card) => {
        const balance = card
          .querySelector(".balance-value")!
          .getBoundingClientRect();
        const reserved = card.querySelector(".balance-reserved-trigger")!;
        const reservation = reserved.getBoundingClientRect();
        const decoration = card.querySelector(".balance-decoration")!;
        const pattern = getComputedStyle(decoration);
        return {
          stacked: reservation.top >= balance.bottom,
          size: getComputedStyle(reserved).fontSize,
          heightMatches:
            Math.abs(
              decoration.getBoundingClientRect().height -
                card.getBoundingClientRect().height,
            ) < 1,
          position: pattern.backgroundPosition,
          mask: pattern.maskImage,
          overflow:
            document.documentElement.scrollWidth >
            document.documentElement.clientWidth,
        };
      });
    expect(geometry.stacked).toBe(true);
    expect(geometry.size).toBe("16px");
    expect(geometry.heightMatches).toBe(true);
    expect(geometry.position).toBe("100% 100%");
    expect(geometry.mask).toContain("to left top");
    expect(geometry.overflow).toBe(false);
    if (width === 390) await page.locator(".dashboard-balance").screenshot({ path: "../.codex/previews/wallet-mobile.png" });
  }
});
