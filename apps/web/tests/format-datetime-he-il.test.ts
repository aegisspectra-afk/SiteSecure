import { describe, expect, it } from "vitest";
import { formatDatetimeHeIl } from "../src/lib/format-datetime-he-il";

describe("formatDatetimeHeIl", () => {
  it("converts UTC ISO to Asia/Jerusalem display", () => {
    expect(formatDatetimeHeIl("2026-12-04T23:57:49.419827+00:00")).toBe("05.12.2026 | 01:57");
  });

  it("keeps already formatted values", () => {
    expect(formatDatetimeHeIl("05.12.2026 | 01:57")).toBe("05.12.2026 | 01:57");
  });

  it("never returns raw ISO when parse fails softly", () => {
    expect(formatDatetimeHeIl("not-a-date")).toBeNull();
    expect(formatDatetimeHeIl("")).toBeNull();
    expect(formatDatetimeHeIl(null)).toBeNull();
  });
});
