import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import type { ResumeStatus } from "../src/features/dashboard/useResumeOnboarding";

async function setup(page: Page) {
  const url = "http://127.0.0.1:18763";
  await page.context().addCookies([
    { name: "prof_fixture_pin", value: "1", url },
    { name: "prof_fixture_authenticated", value: "1", url },
  ]);
  await page.context().request.get(url + "/dashboard/api/fixture/reset/");
  const status: ResumeStatus = {
    resume_analysis: false,
    resume_confirmation: false,
    phase: "idle",
    error: "",
    retry_id: null,
    draft: null,
    notice_pending: false,
  };
  const submissions: unknown[] = [];
  const cancellations: unknown[] = [];
  let statusReads = 0;
  let badPdf = false;
  let failedApproval = "";
  const approvals: string[] = [];
  await page.route("**/dashboard/api/resume/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/dashboard/api/resume/") statusReads += 1;
    if (path.endsWith("/draft/")) {
      if (route.request().method() === "DELETE") {
        status.phase = "idle";
        status.draft = null;
      } else {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        if (badPdf)
          return route.fulfill({
            status: 422,
            json: { error: "We couldn’t read this PDF." },
          });
        const data = route.request().postData() || "";
        status.phase = "draft";
        status.draft = {
          id: randomUUID(),
          filename: data.match(/filename="([^"]+)"/)?.[1] || "resume.pdf",
          size: 1024,
        };
      }
    } else if (path.endsWith("/send/")) {
      const body = route.request().postDataJSON();
      submissions.push(body);
      status.submission =
        body.retry && status.submission
          ? { ...status.submission, id: randomUUID() }
          : { id: body.id, source: body.source, text: body.text ?? null };
      status.phase = "processing";
      status.error = "";
      status.retry_id = null;
    } else if (path.endsWith("/cancel/")) {
      cancellations.push(route.request().postDataJSON());
      status.phase = "cancelled";
      status.error = "";
      status.retry_id = null;
      if (status.submission) status.submission.id = randomUUID();
      if (status.draft) status.draft.id = status.submission?.id || randomUUID();
    } else if (path.endsWith("/notice/")) {
      const claimed = status.notice_pending;
      status.notice_pending = false;
      return route.fulfill({ json: { claimed } });
    }
    return route.fulfill({ json: status });
  });
  await page.route("**/dashboard/api/user-info/save/", async (route) => {
    const body = route.request().postDataJSON();
    const section = body.confirm_resume_section ?? body.review_section;
    if (section) {
      const saved = body.review_section ? await route.fetch() : undefined;
      if (saved && !saved.ok()) return route.fulfill({ response: saved });
      if (section === failedApproval) {
        failedApproval = "";
        if (saved) {
          return route.fulfill({
            response: saved,
            json: {
              ok: true,
              reviewed_sections: status.reviewed_sections,
              review_error: "Changes were saved. Profile confirmation is temporarily unavailable.",
            },
          });
        }
        return route.fulfill({
          status: 502,
          json: { error: "Profile confirmation is temporarily unavailable." },
        });
      }
      approvals.push(section);
      status.reviewed_sections = [...new Set([...(status.reviewed_sections ?? []), section])];
      status.resume_confirmation = status.reviewed_sections.length === 5;
      status.notice_pending = status.resume_confirmation;
      return route.fulfill({ json: { ok: true, reviewed_sections: status.reviewed_sections,
        resume_confirmation: status.resume_confirmation } });
    }
    await route.continue();
  });
  await page.goto("/dashboard/");
  return {
    status,
    approvals,
    submissions,
    cancellations,
    statusReads: () => statusReads,
    rejectNextApproval: (section: string) => {
      failedApproval = section;
    },
    rejectNextPdf: () => {
      badPdf = true;
    },
  };
}

test("resume onboarding stages a PDF, survives reload, and unlocks jobs after confirmation", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const { status, approvals, submissions, cancellations, rejectNextPdf, rejectNextApproval } =
    await setup(page);
  await expect(page.getByRole("heading", { name: "Hello Jane" })).toBeVisible();
  await expect(page.locator(".dashboard-message p strong")).toHaveText([
    "upload",
    "write",
  ]);
  await expect(page.getByRole("tab", { name: "Find Jobs" })).toHaveCount(0);
  await expect(page.locator(".dashboard-message img")).toHaveAttribute(
    "src",
    /wave-animated/,
  );
  await expect(
    page.locator(".dashboard-resume-action > .container__body"),
  ).toHaveCSS("overflow", "visible");
  const file = page.getByLabel("Resume PDF");
  await file.setInputFiles({
    name: "resume.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("resume"),
  });
  const alert = page.locator(".dashboard-message").getByRole("alert");
  await expect(alert).toContainText("Choose a PDF file");
  await expect(
    page.getByRole("heading", { name: "Choose a PDF" }),
  ).toBeVisible();
  const drop = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.items.add(
      new File(["test"], "resume.pdf", { type: "application/pdf" }),
    );
    return transfer;
  });
  await page
    .locator(".dashboard-resume-drop")
    .dispatchEvent("drop", { dataTransfer: drop });
  await expect(
    page.getByRole("progressbar", { name: "Resume upload progress" }),
  ).toBeVisible();
  await expect(page.getByText("resume.pdf", { exact: true })).toBeVisible();
  const fileRow = page.locator(".dashboard-resume-file");
  await expect(
    fileRow.getByRole("button", { name: "Replace PDF" }),
  ).toBeEnabled();
  await expect(
    fileRow.getByRole("button", { name: "Delete PDF" }),
  ).toBeEnabled();
  await expect(fileRow.getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "100",
  );
  await expect(fileRow.getByText("1 KB of 1 KB")).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect
    .poll(() =>
      fileRow.getByRole("progressbar").evaluate((track) => {
        const body = track.closest(".container__body")!;
        return (
          track.getBoundingClientRect().bottom <=
          body.getBoundingClientRect().bottom
        );
      }),
    )
    .toBe(true);
  await expect(
    page.getByRole("heading", { name: "Your PDF is ready to send" }),
  ).toBeVisible();
  await expect(page.locator(".dashboard-message img")).toHaveAttribute(
    "src",
    /resume-ready-animated/,
  );
  const heading = page.locator(".dashboard-message h1");
  await heading.evaluate((title) => {
    const swap = title.querySelector(".ui-motion-swap")!;
    const outgoing = swap.querySelector<HTMLElement>(
      ".ui-motion-swap__face:not([aria-hidden])",
    )!;
    const originalWidth = outgoing.offsetWidth;
    const observer = new MutationObserver(() => {
      if (outgoing.getAttribute("aria-hidden") !== "true") return;
      title.setAttribute(
        "data-exit-width-preserved",
        String(outgoing.offsetWidth === originalWidth),
      );
      observer.disconnect();
    });
    observer.observe(swap, {
      attributes: true,
      subtree: true,
      attributeFilter: ["aria-hidden"],
    });
  });
  await page.getByRole("tab", { name: "Write" }).click();
  await expect(heading).toHaveAttribute("data-exit-width-preserved", "true");
  await page.getByRole("tab", { name: "Upload" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  rejectNextPdf();
  await file.setInputFiles({
    name: "replacement.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("bad"),
  });
  await expect(alert).toContainText("We couldn’t read this PDF");
  await expect(
    page.getByRole("heading", { name: "PDF upload failed" }),
  ).toBeVisible();
  await expect(page.getByText("resume.pdf", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByRole("button", { name: /Analyzing$/ })).toBeVisible();
  await expect.poll(() => submissions.length).toBe(1);
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Analyzing", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("tab", { name: "Write" })).toBeDisabled();
  const pendingPdf = page.getByRole("button", {
    name: "Analyzing",
    exact: true,
  });
  await expect(pendingPdf).toHaveClass(/indigo-glass/);
  await expect(pendingPdf).toBeDisabled();
  await expect(pendingPdf).toHaveCSS("opacity", "1");
  await expect(page.getByText("resume.pdf", { exact: true })).toBeVisible();
  await expect(
    fileRow.getByRole("button", { name: "Delete PDF" }),
  ).toBeDisabled();
  await page
    .locator(".dashboard-resume-action footer")
    .getByRole("button", { name: "Cancel" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Analysis cancelled" }),
  ).toBeVisible();
  expect(cancellations).toHaveLength(1);
  await expect(
    fileRow.getByRole("button", { name: "Delete PDF" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByRole("button", { name: /Analyzing$/ })).toBeVisible();
  await expect.poll(() => submissions.length).toBe(2);
  status.phase = "review";
  status.resume_analysis = true;
  await page.getByRole("button", { name: "Go to Profile" }).click();
  await expect(
    page.getByRole("heading", { name: "Profile" }),
  ).toBeVisible();
  await expect(page.locator("form.profile-form h1")).toHaveText("Profile");
  await expect(page.getByText("Review and confirm your information.", { exact: false })).toBeVisible();
  const personal = page.getByRole("button", { name: "Confirm Personal Information" });
  await expect(personal).toBeEnabled();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Jane Reviewed");
  await expect(personal).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Undo Changes" })).toBeVisible();
  await page.getByRole("button", { name: "Save Changes", exact: true }).click();
  const saved = page.getByRole("button", { name: "Changes have been saved", exact: true });
  await expect(saved).toHaveClass(/green-glass/);
  await expect(saved).toHaveCount(0);
  await expect(personal).toHaveCount(0);
  expect(status.reviewed_sections).toEqual(["personal"]);
  expect(status.resume_confirmation).toBe(false);
  await page.reload();
  await page.getByRole("button", { name: "Profile", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("Jane Reviewed");
  await expect(personal).toHaveCount(0);
  const education = page.locator(".profile-section").filter({
    has: page.getByRole("heading", { name: "Education" }),
  });
  await education.getByRole("button", { name: "Add degree" }).click();
  await education.getByRole("button", { name: "Undo Changes" }).click();
  await education.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(education.getByRole("button", { name: "Confirming…", exact: true })).toBeVisible();
  const educationConfirmed = education.getByRole("button", { name: "Confirmed", exact: true });
  await expect(educationConfirmed).toHaveClass(/green-glass/);
  await expect(educationConfirmed).toHaveCount(0);
  await expect(education.getByRole("button", { name: "Confirm Education", exact: true })).toHaveCount(0);
  for (const section of ["Certifications", "Experience", "Skills"]) {
    const confirm = page.getByRole("button", { name: `Confirm ${section}`, exact: true });
    if (section === "Certifications") {
      rejectNextApproval("certifications");
      const card = page.locator(".profile-section").filter({
        has: page.getByRole("heading", { name: "Certifications" }),
      });
      await card.getByRole("button", { name: "Add certification" }).click();
      await card.getByRole("textbox", { name: "Certification", exact: true }).fill("Fixture certificate");
      await card.getByRole("button", { name: "Save Changes", exact: true }).click();
      const warning = page.locator(".ui-toast__surface[data-tone='warning']");
      await expect(warning).toContainText("Changes were saved. Profile confirmation is temporarily unavailable.");
      await expect(card.getByRole("button", { name: "Changes have been saved", exact: true })).toHaveClass(/green-glass/);
      await expect(card.getByRole("textbox", { name: "Certification", exact: true })).toHaveValue("Fixture certificate");
      await warning.getByRole("button", { name: "Dismiss notification" }).click();
      await expect(warning).toHaveCount(0);
    }
    if (section === "Skills") {
      rejectNextApproval("skills");
      await confirm.click();
      const notice = page.getByRole("list", { name: "Notifications" }).getByText("We couldn’t verify the confirmation. Please try again.");
      await expect(notice).toBeVisible();
      await expect(notice.locator("..")).toHaveAttribute("data-tone", "error");
      await expect(notice.locator("..")).toHaveClass(/glass-transparent/);
      await notice.locator("..").getByRole("button", { name: "Dismiss notification" }).click();
      await expect(notice).toHaveCount(0);
      expect(status.resume_confirmation).toBe(false);
    }
    await confirm.click();
    const confirmed = page.getByRole("button", { name: "Confirmed", exact: true });
    await expect(confirmed).toHaveClass(/green-glass/);
    await expect(confirmed).toHaveCount(0);
    if (section !== "Skills") expect(status.resume_confirmation).toBe(false);
  }
  expect(status.resume_confirmation).toBe(true);
  expect(approvals).toEqual(["personal", "education", "certifications", "experience", "skills"]);
  await page.getByRole("button", { name: "Home", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Everything is done." }),
  ).toBeVisible();
  await expect(page.getByRole("tab", { name: "Find Jobs" })).toBeVisible();
  await page.getByRole("button", { name: /^(Profile|Info’s)$/ }).click();
  await page.getByRole("button", { name: "Home", exact: true }).click();
  await expect(
    page.getByText("Ready when you are. Find your next opportunity with Prof."),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("Ready when you are. Find your next opportunity with Prof."),
  ).toBeVisible();
  await page.getByRole("button", { name: /^(Profile|Info’s)$/ }).click();
  await expect(page.getByRole("button", { name: /^Confirm / })).toHaveCount(0);
  status.resume_confirmation = false;
  status.reviewed_sections = [];
  await expect(page.getByRole("button", { name: /^Confirm / })).toHaveCount(5, { timeout: 10000 });
  status.resume_confirmation = true;
  await expect(page.getByRole("button", { name: /^Confirm / })).toHaveCount(0, { timeout: 10000 });
});

test("written resume survives tab switching and stops offering retry after three attempts", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1920, height: 900 });
  const { status, submissions, statusReads, cancellations } = await setup(page);
  await expect(page.getByRole("heading", { name: "Hello Jane" })).toBeVisible();
  const actionBody = page.locator(
    ".dashboard-resume-action > .container__body",
  );
  await expect(actionBody).toHaveCSS("overflow", "visible");
  const messageBody = page.locator(".dashboard-message > .container__body");
  await expect
    .poll(async () =>
      Math.abs(
        (await actionBody.boundingBox())!.y -
          (await messageBody.boundingBox())!.y,
      ),
    )
    .toBeLessThan(1);
  const height = await page
    .locator(".dashboard-resume-action")
    .evaluate((card) => card.clientHeight);
  const idleReads = statusReads();
  await page.getByRole("tab", { name: "Write" }).click();
  await expect(page.locator(".dashboard-resume-action footer")).toHaveCount(0);
  const composer = page.getByRole("textbox", { name: "Write your resume" });
  await expect(
    page.getByRole("button", { name: "Send", exact: true }),
  ).toBeDisabled();
  const guidance = page.locator(".dashboard-resume-write__guidance");
  await composer.fill("Experience and skills\n".repeat(12));
  await expect(guidance).toHaveCSS("opacity", "0");
  await composer.fill("Coordinated project delivery.");
  await page.getByRole("tab", { name: "Upload" }).click();
  await page.getByRole("tab", { name: "Write" }).click();
  await expect(composer).toHaveValue("Coordinated project delivery.");
  await expect(page.locator(".dashboard-resume-action")).toHaveJSProperty(
    "clientHeight",
    height,
  );
  const docked = page.locator(".dashboard-resume-write__composer");
  await page.locator(".dashboard-grid > .ui-grid-card").evaluateAll((cards) =>
      Promise.allSettled(cards.flatMap((card) =>
        card.getAnimations({ subtree: true })
          .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime))
          .map((animation) => animation.finished),
      )),
  );
  const compact = (await docked.boundingBox())!;
  const walletFooter = (await page
    .locator(".dashboard-balance > footer")
    .boundingBox())!;
  expect(compact.y + compact.height).toBeCloseTo(
    walletFooter.y + walletFooter.height,
    0,
  );
  for (const lines of [2, 3]) {
    await composer.fill(Array(lines).fill("Experience and skills").join("\n"));
    await expect(guidance).not.toHaveAttribute("aria-hidden", "true");
    await expect(guidance).toHaveCSS("opacity", "1");
  }
  await composer.fill(Array(4).fill("Experience and skills").join("\n"));
  await expect(guidance).toHaveAttribute("aria-hidden", "true");
  await expect(guidance).toHaveCSS("opacity", "0");
  await composer.fill("Experience and skills\n".repeat(12));
  await expect(guidance).toHaveAttribute("aria-hidden", "true");
  await expect(guidance).toHaveCSS("opacity", "0");
  await expect
    .poll(async () => (await docked.boundingBox())!.y)
    .toBeLessThan(compact.y);
  const grown = (await docked.boundingBox())!;
  expect(grown.height).toBeGreaterThan(96);
  expect(grown.y + grown.height).toBeCloseTo(compact.y + compact.height, 0);
  const writeBody = (await page.locator(".dashboard-resume-write").boundingBox())!;
  expect(grown.y).toBeCloseTo(writeBody.y, 0);
  expect(grown.width).toBeCloseTo(writeBody.width, 0);
  await page.getByRole("button", { name: "Expand resume" }).click();
  const editor = page.getByRole("dialog", { name: "Write your resume" });
  await editor
    .getByRole("textbox", { name: "Resume document" })
    .fill("Coordinated project delivery.");
  await expect(editor.getByRole("button", { name: "Done" })).toHaveCount(0);
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(editor).toHaveCount(0);
  await expect(composer).toHaveValue("Coordinated project delivery.");
  await expect(guidance).toHaveCSS("opacity", "1");
  await page.setViewportSize({ width: 390, height: 844 });
  const action = page.locator(".dashboard-resume-action");
  await expect(composer).toHaveCSS("font-size", "16px");
  await expect(docked).toHaveCSS("position", "static");
  const mobileHeight = (await action.boundingBox())!.height;
  await composer.fill("Experience and skills\n".repeat(12));
  await expect
    .poll(async () => (await action.boundingBox())!.height)
    .toBeGreaterThan(mobileHeight);
  const mobileMaxHeight = (await action.boundingBox())!.height;
  const textBounds = (await guidance.boundingBox())!;
  expect((await docked.boundingBox())!.y).toBeGreaterThan(
    textBounds.y + textBounds.height,
  );
  await expect(guidance).toHaveCSS("opacity", "1");
  await expect(guidance).not.toHaveAttribute("aria-hidden", "true");
  await composer.fill("Experience and skills\n".repeat(24));
  await expect
    .poll(async () => (await action.boundingBox())!.height)
    .toBeCloseTo(mobileMaxHeight, 0);
  await expect
    .poll(() =>
      composer.evaluate((field) => field.scrollHeight > field.clientHeight),
    )
    .toBe(true);
  await composer.fill("Coordinated project delivery.");
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.waitForTimeout(3200); // Cross a poll interval while only local edits have changed.
  expect(statusReads()).toBe(idleReads);
  const send = docked.getByRole("button", { name: "Send", exact: true });
  const sendWidth = (await send.boundingBox())!.width;
  await composer.fill("Experience and skills\n".repeat(12));
  await page.getByRole("button", { name: "Expand resume" }).click();
  await editor
    .getByRole("textbox", { name: "Resume document" })
    .fill("Coordinated project delivery.");
  await editor.getByRole("button", { name: "Send", exact: true }).click();
  await expect(editor).toHaveCount(0);
  const pendingWrite = docked.getByRole("button", {
    name: "Analyzing",
    exact: true,
  });
  await expect(pendingWrite).toBeVisible();
  await expect(pendingWrite).toBeDisabled();
  await expect(pendingWrite).toHaveCSS("opacity", "1");
  await expect(pendingWrite.locator(".ui-glass-button__inset")).toHaveClass(
    /indigo-glass/,
  );
  await expect(pendingWrite).not.toContainText("Analyzing");
  expect((await pendingWrite.boundingBox())!.width).toBeCloseTo(sendWidth, 0);
  await page.getByRole("button", { name: "Expand resume" }).click();
  const pendingEditor = editor.getByRole("button", { name: "Analyzing", exact: true });
  await expect(pendingEditor).toBeDisabled();
  await expect(pendingEditor.locator('[aria-label="Loading"]')).toBeVisible();
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect
    .poll(() => submissions)
    .toEqual([
      {
        id: expect.any(String),
        source: "write",
        text: "Coordinated project delivery.",
      },
    ]);
  status.phase = "failed";
  status.error = "send_failed";
  status.retry_id = status.submission!.id;
  await expect(
    page.locator(".dashboard-message").getByRole("alert"),
  ).toContainText("Select Retry to send your resume for analysis.");
  const message = page.locator(".dashboard-message");
  await expect(
    message.getByRole("button", { name: "Retry", exact: true }),
  ).toHaveClass(/black_glass/);
  await expect(
    message.getByRole("button", { name: "Cancel", exact: true }),
  ).toHaveClass(/(?:^|\s)glass(?:\s|$)/);
  await expect(
    message.getByRole("button", { name: "Cancel", exact: true }),
  ).toBeEnabled();
  await expect(composer).toHaveJSProperty("readOnly", true);
  await expect(composer).toHaveValue("Coordinated project delivery.");
  await page.getByRole("button", { name: "Expand resume" }).click();
  await expect(
    editor.getByRole("textbox", { name: "Resume document" }),
  ).toHaveJSProperty("readOnly", true);
  await expect(editor.getByRole("button", { name: "Send" })).toBeDisabled();
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await message.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Analyzing", exact: true }),
  ).toBeVisible();
  await expect.poll(() => submissions.length).toBe(2);
  const cancel = docked.getByRole("button", { name: "Cancel", exact: true });
  const cancelBounds = (await cancel.boundingBox())!;
  const fieldBounds = (await docked.locator(".ui-input-shell").boundingBox())!;
  expect(cancelBounds.x).toBeGreaterThan(fieldBounds.x + fieldBounds.width);
  expect(cancelBounds.y + cancelBounds.height).toBeCloseTo(
    fieldBounds.y + fieldBounds.height,
    0,
  );
  status.phase = "failed";
  status.error = "analysis_failed";
  status.retry_id = null;
  await expect(message.getByRole("alert")).toContainText("after three attempts");
  await expect(message.getByRole("alert")).toContainText("Your draft is saved");
  await expect(message.getByRole("button", { name: "Retry", exact: true })).toHaveCount(0);
  await message.getByRole("button", { name: "Back to draft", exact: true }).click();
  expect(submissions).toHaveLength(2);
  await expect(composer).toHaveJSProperty("readOnly", false);
  expect(cancellations).toHaveLength(1);
  await expect(composer).toHaveValue("Coordinated project delivery.");
});
