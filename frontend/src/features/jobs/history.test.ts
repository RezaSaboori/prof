import { describe, it, expect } from "vitest";
import { appendEdit, moveEdit } from "./history";
describe("document editing history", () => {
  it("discards the redo branch after editing an undone value", () => {
    const first = { value: "original", history: ["original"], index: 0 };
    const second = appendEdit(first, "first edit");
    const third = appendEdit(second, "second edit");
    const replacement = appendEdit(moveEdit(third, -1), "replacement");
    expect(replacement.history).toEqual([
      "original",
      "first edit",
      "replacement",
    ]);
    expect(moveEdit(replacement, 1).value).toBe("replacement");
  });
  it("bounds local history without losing the latest edit or undo position", () => {
    let history = { value: "0", history: ["0"], index: 0 };
    for (let i = 1; i < 150; i++) history = appendEdit(history, String(i));
    expect(history.history).toHaveLength(100);
    expect(history.value).toBe("149");
    expect(moveEdit(history, -1).value).toBe("148");
    expect(moveEdit(history, -1000).value).toBe("50");
  });
});
