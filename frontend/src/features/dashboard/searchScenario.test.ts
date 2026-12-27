import { describe, expect, it } from "vitest";
import { searchScenario } from "./searchScenario";
describe("dashboard scenario contracts", () => {
  it("keeps presentation reset independent of processing and settlement", () => {
    expect(searchScenario({ status: "running", presentation_reset: true }, true, "", "")).toBe("running");
    expect(
      searchScenario(
        { status: "unknown", presentation_reset: true },
        true,
        "",
        "",
      ),
    ).toBe("status-error");
    expect(
      searchScenario(
        { status: "settling", presentation_reset: true },
        true,
        "",
        "",
      ),
    ).toBe("save-warning");
    expect(
      searchScenario(
        { status: "completed", presentation_reset: true, supabase_saved: true },
        true,
        "",
        "",
      ),
    ).toBe("completed");
  });
  it("shows partial results after cancellation or cutoff until acknowledged", () => {
    for (const status of ["stopped", "expired"]) {
      expect(searchScenario({ status, result_ids: [42] }, true, "", "")).toBe(
        "completed",
      );
      expect(searchScenario({ status, result_ids: [] }, true, "", "")).toBe(
        "save-warning",
      );
      expect(searchScenario({ status, acknowledged: true }, true, "", "")).toBe(
        "idle",
      );
    }
  });
  it("never presents unknown status as normal progress", () => {
    expect(searchScenario({ status: "unknown" }, true, "", "")).toBe(
      "status-error",
    );
    expect(
      searchScenario({ status: "running" }, true, "Status unavailable", ""),
    ).toBe("status-error");
  });
  it("distinguishes failure from unverified saved results", () => {
    expect(searchScenario({ status: "failed" }, true, "", "")).toBe("failed");
    expect(
      searchScenario(
        { status: "completed", supabase_saved: null },
        true,
        "",
        "",
      ),
    ).toBe("save-warning");
    expect(
      searchScenario(
        { status: "completed", supabase_saved: true },
        true,
        "",
        "",
      ),
    ).toBe("completed");
  });
  it("dismissed failures return to ready while rejected starts stay visible", () => {
    expect(
      searchScenario({ status: "failed", acknowledged: true }, true, "", ""),
    ).toBe("idle");
    expect(searchScenario({ status: "idle" }, true, "", "Invalid link")).toBe(
      "request-error",
    );
  });
});
