import { describe, expect, it } from "vitest";
import { distanceMeters, isFiniteCoord } from "../src/lib/geo";

describe("geo helpers", () => {
  it("measures short distances in meters", () => {
    // ~111m north of equator at lng 0
    const meters = distanceMeters({ lat: 0, lng: 0 }, { lat: 0.001, lng: 0 });
    expect(meters).toBeGreaterThan(100);
    expect(meters).toBeLessThan(120);
  });

  it("guards finite coordinates", () => {
    expect(isFiniteCoord(32.1)).toBe(true);
    expect(isFiniteCoord(null)).toBe(false);
    expect(isFiniteCoord(Number.NaN)).toBe(false);
  });
});
