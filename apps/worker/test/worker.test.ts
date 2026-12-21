import { describe, expect, it } from "vitest";
import { inQuietHours } from "../src/handlers";

describe("quiet hours", () => {
  it("handles same-day windows", () => {
    expect(inQuietHours("13:00:00", "14:00:00", "13:30:00")).toBe(true);
    expect(inQuietHours("13:00:00", "14:00:00", "14:00:00")).toBe(false);
  });
  it("wraps past midnight", () => {
    expect(inQuietHours("23:00:00", "07:00:00", "02:15:00")).toBe(true);
    expect(inQuietHours("23:00:00", "07:00:00", "22:59:00")).toBe(false);
    expect(inQuietHours("23:00:00", "07:00:00", "23:00:00")).toBe(true);
  });
  it("is off when unset", () => {
    expect(inQuietHours(null, null, "03:00:00")).toBe(false);
  });
});
