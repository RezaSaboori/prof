import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context }) => {
  await context.addCookies(
    ["pin", "authenticated"].map((name) => ({
      name: `prof_fixture_${name}`,
      value: "1",
      url: "http://127.0.0.1:18763",
    })),
  );
});

for (const { reducedMotion, releaseAt, stopAt } of [
  { reducedMotion: "no-preference", releaseAt: 0.35, stopAt: 2.8 },
  { reducedMotion: "no-preference", releaseAt: 3.2, stopAt: 4.9 },
  { reducedMotion: "reduce", releaseAt: 0, stopAt: 0 },
] as const) {
  test(`dashboard loading handoff with ${reducedMotion} at ${releaseAt}s`, async ({
    page,
  }) => {
    let releaseResume!: () => void;
    const resumeResponse = new Promise<void>((resolve) => {
      releaseResume = resolve;
    });
    await page.emulateMedia({ reducedMotion });
    await page.addInitScript(() => {
      const observer = new MutationObserver(() => {
        if (!document.querySelector(".ui-page-load__indicator")) return;
        performance.mark("page-loader-visible");
        observer.disconnect();
      });
      observer.observe(document, { childList: true, subtree: true });
    });
    await page.route("**/dashboard/api/resume/", async (route) => {
      await resumeResponse;
      await route.continue();
    });
    try {
      await page.goto("/dashboard/");
      const loader = page
        .getByRole("status")
        .filter({ hasText: "Loading dashboard" });
      await expect(loader).toBeVisible();
      const start = page.getByRole("button", { name: "Start", exact: true });
      await expect(start).toBeHidden();
      const logo = loader.locator("svg");
      if (reducedMotion === "no-preference") {
        const preload = page.locator(
          'link[rel="preload"][as="fetch"][crossorigin][fetchpriority="high"]',
        );
        await expect(preload).toHaveAttribute("href", /loading-.*\.svg$/);
        await expect(logo).toBeVisible();
        await expect(logo.locator("..")).toHaveCSS(
          "animation-name",
          "page-load-enter",
        );
        await logo.evaluate(
          (svg: SVGSVGElement, time) => svg.setCurrentTime(time),
          releaseAt,
        );
      } else {
        await expect(logo).toHaveCount(0);
      }

      const reveal = page.evaluate(
        () =>
          new Promise<{
            delays: number[];
            visibleFor: number;
            paused?: boolean;
            logoTime?: number;
          }>((resolve) => {
            const observer = new MutationObserver(() => {
              const cards = [
                ...document.querySelectorAll(".dashboard-grid > .ui-grid-card"),
              ];
              if (!cards.length) return;
              observer.disconnect();
              const logo = document.querySelector<SVGSVGElement>(
                ".ui-page-load__indicator svg",
              );
              resolve({
                paused: logo?.animationsPaused(),
                logoTime: logo?.getCurrentTime(),
                delays: cards.flatMap((card) =>
                  card
                    .getAnimations()
                    .map((animation) => animation.effect!.getTiming().delay),
                ),
                visibleFor:
                  performance.now() -
                  performance.getEntriesByName("page-loader-visible")[0]
                    .startTime,
              });
            });
            observer.observe(document.querySelector(".ui-page-load")!, {
              childList: true,
              subtree: true,
            });
          }),
      );
      // Queue the observer on the page before allowing the request to finish.
      await page.evaluate(() => undefined);
      releaseResume();
      const { delays, visibleFor, paused, logoTime } = await reveal;
      expect(delays).toEqual(
        reducedMotion === "reduce" ? [] : [0, 46, 92, 138],
      );
      if (reducedMotion === "no-preference") {
        expect(visibleFor).toBeGreaterThanOrEqual(340);
        expect(paused).toBe(true);
        expect(logoTime).toBeCloseTo(stopAt, 1);
      }
      await expect(start).toBeVisible();
      await expect(page.locator(".ui-page-load__indicator")).toHaveCount(0);
    } finally {
      releaseResume();
    }
  });
}
