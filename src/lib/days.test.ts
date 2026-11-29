import { describe, expect, it } from "vitest";
import { daysUntil } from "./days";

describe("daysUntil (Brazilian calendar days)", () => {
  const now = new Date("2026-12-21T12:00:00Z"); // 9h in Brasília, Dec 21

  it("counts calendar days, not 24h blocks", () => {
    expect(daysUntil(new Date("2026-12-24T23:00:00Z"), now)).toBe(3); // 20h on Dec 24
    expect(daysUntil(new Date("2026-12-22T02:00:00Z"), now)).toBe(0); // 23h on Dec 21 (still today)
    expect(daysUntil(new Date("2026-12-22T03:30:00Z"), now)).toBe(1); // 0h30 on Dec 22
  });

  it("is negative after the date", () => {
    expect(daysUntil(new Date("2026-12-20T15:00:00Z"), now)).toBe(-1);
  });
});
