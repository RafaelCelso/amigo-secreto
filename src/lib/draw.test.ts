import { describe, expect, it } from "vitest";
import { checkFeasibility, draw, DrawError, pickReceiver, validChoices, type Pair } from "./draw";

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);

function assertValid(people: string[], pairs: Pair[], exclusions: Pair[] = []) {
  expect(pairs).toHaveLength(people.length);
  expect(new Set(pairs.map((p) => p.giverId)).size).toBe(people.length);
  expect(new Set(pairs.map((p) => p.receiverId)).size).toBe(people.length);
  for (const p of pairs) {
    expect(p.giverId).not.toBe(p.receiverId);
    expect(exclusions.some((e) => e.giverId === p.giverId && e.receiverId === p.receiverId)).toBe(false);
  }
}

const both = (a: string, b: string): Pair[] => [
  { giverId: a, receiverId: b },
  { giverId: b, receiverId: a },
];

describe("draw", () => {
  it("works without restrictions (many runs)", () => {
    const people = ids(8);
    for (let i = 0; i < 200; i++) assertValid(people, draw(people, []));
  });

  it("works with exactly 3 people", () => {
    const people = ids(3);
    for (let i = 0; i < 50; i++) assertValid(people, draw(people, []));
  });

  it("respects couples exclusions", () => {
    const people = ids(6);
    const ex = [...both("p0", "p1"), ...both("p2", "p3"), ...both("p4", "p5")];
    for (let i = 0; i < 200; i++) assertValid(people, draw(people, ex), ex);
  });

  it("handles tight constraints without dead ends", () => {
    // Each person may only give to the next one or the one after.
    const people = ids(6);
    const ex: Pair[] = [];
    for (const g of people)
      for (const r of people) {
        if (g === r) continue;
        const gi = Number(g.slice(1));
        const ri = Number(r.slice(1));
        if (ri !== (gi + 1) % 6 && ri !== (gi + 2) % 6) ex.push({ giverId: g, receiverId: r });
      }
    for (let i = 0; i < 200; i++) assertValid(people, draw(people, ex), ex);
  });

  it("reports a person with no valid option", () => {
    const people = ids(3);
    const ex = [
      { giverId: "p0", receiverId: "p1" },
      { giverId: "p0", receiverId: "p2" },
    ];
    expect(checkFeasibility(people, ex)).toEqual({ ok: false, reason: "no_option", ids: ["p0"] });
    expect(() => draw(people, ex)).toThrow(DrawError);
  });

  it("detects Hall violations (two people competing for one receiver)", () => {
    const people = ids(4);
    const ex = [
      { giverId: "p0", receiverId: "p1" },
      { giverId: "p0", receiverId: "p3" },
      { giverId: "p1", receiverId: "p0" },
      { giverId: "p1", receiverId: "p3" },
    ];
    expect(checkFeasibility(people, ex)).toMatchObject({ ok: false, reason: "impossible" });
  });

  it("requires at least 3 people", () => {
    expect(checkFeasibility(ids(2), [])).toMatchObject({ ok: false, reason: "too_few" });
  });
});

describe("participants picking cards", () => {
  it("never dead-ends, whatever order people pick in", () => {
    const ids = ["a", "b", "c", "d", "e"];
    const ex: Pair[] = [
      { giverId: "a", receiverId: "b" },
      { giverId: "b", receiverId: "a" },
      { giverId: "c", receiverId: "d" },
    ];
    for (let run = 0; run < 300; run++) {
      const order = [...ids].sort(() => Math.random() - 0.5);
      const picked: Pair[] = [];
      for (const g of order) {
        const r = pickReceiver(ids, ex, picked, g, (n) => Math.floor(Math.random() * n));
        expect(r).not.toBeNull();
        expect(r).not.toBe(g);
        expect(ex.some((e) => e.giverId === g && e.receiverId === r)).toBe(false);
        picked.push({ giverId: g, receiverId: r! });
      }
      expect(new Set(picked.map((p) => p.receiverId)).size).toBe(ids.length);
    }
  });

  it("avoids the choice that would strand the last person", () => {
    // a picks first; if a took c, then b (who can only get c... ) — b can't get a, so b must get c.
    const ids = ["a", "b", "c"];
    const ex: Pair[] = [{ giverId: "b", receiverId: "a" }];
    expect(validChoices(ids, ex, [], "a")).toEqual(["b"]);
  });

  it("offers nothing to someone who already picked", () => {
    expect(validChoices(["a", "b", "c"], [], [{ giverId: "a", receiverId: "b" }], "a")).toEqual([]);
  });
});
