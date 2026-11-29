import { describe, expect, it } from "vitest";
import { revealOrder } from "./revealOrder";

describe("revealOrder", () => {
  it("follows the chain: the receiver reveals next", () => {
    const pairs = [
      { giverId: "a", receiverId: "c" },
      { giverId: "c", receiverId: "b" },
      { giverId: "b", receiverId: "a" },
    ];
    expect(revealOrder(["a", "b", "c"], pairs).map((s) => s.giverId)).toEqual(["a", "c", "b"]);
  });
  it("starts a new round when a cycle closes, covering everyone once", () => {
    const pairs = [
      { giverId: "a", receiverId: "b" },
      { giverId: "b", receiverId: "a" },
      { giverId: "c", receiverId: "d" },
      { giverId: "d", receiverId: "c" },
    ];
    const out = revealOrder(["a", "b", "c", "d"], pairs);
    expect(out.map((s) => s.giverId)).toEqual(["a", "b", "c", "d"]);
    expect(out.map((s) => s.newRound)).toEqual([false, false, true, false]);
  });
  it("skips people without a pair", () => {
    expect(revealOrder(["x", "a", "b"], [{ giverId: "a", receiverId: "b" }, { giverId: "b", receiverId: "a" }])).toHaveLength(2);
  });
});
