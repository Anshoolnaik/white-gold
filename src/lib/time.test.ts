import { describe, expect, it } from "vitest";
import { addDays, formatClock, formatDateLabel, friendlyDay, torontoNow, torontoToday } from "./time";

describe("torontoNow", () => {
  it("converts a UTC instant to Toronto time in winter (UTC-5)", () => {
    // 03:30 UTC on Dec 1 is still 10:30 PM on Nov 30 in Toronto.
    const instant = new Date("2026-12-01T03:30:00Z");
    expect(torontoNow(instant)).toBe("2026-11-30T22:30");
    expect(torontoToday(instant)).toBe("2026-11-30");
  });

  it("handles daylight saving time in summer (UTC-4)", () => {
    expect(torontoNow(new Date("2026-07-01T16:00:00Z"))).toBe("2026-07-01T12:00");
  });

  it("formats midnight as 00, not 24", () => {
    expect(torontoNow(new Date("2026-12-01T05:00:00Z"))).toBe("2026-12-01T00:00");
  });
});

describe("date formatting", () => {
  it("does not shift the day when formatting a date-only string", () => {
    expect(formatDateLabel("2026-12-01")).toBe("Tue, Dec 1");
  });

  it("labels today and tomorrow", () => {
    expect(friendlyDay("2026-12-01", "2026-12-01")).toBe("Today");
    expect(friendlyDay("2026-12-02", "2026-12-01")).toBe("Tomorrow");
    expect(friendlyDay("2026-12-03", "2026-12-01")).toBe("Thu, Dec 3");
  });

  it("adds days across a month boundary", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
  });

  it("formats 24-hour times as 12-hour clock", () => {
    expect(formatClock("2026-12-01T16:43")).toBe("4:43 PM");
    expect(formatClock("2026-12-01T00:05")).toBe("12:05 AM");
    expect(formatClock("2026-12-01T12:00")).toBe("12:00 PM");
  });
});
