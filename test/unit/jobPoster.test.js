// Job poster image (Dec 2026): what it says, word wrap, file name.
import { describe, expect, it } from "vitest";
import { posterContent, posterFileName, wrapLines } from "../../src/utils/jobPoster.js";
import { normaliseJob } from "../../src/utils/jobModel.js";

const job = (extra = {}) => normaliseJob({
  id: "abc123", jobTitle: "Site Supervisor", businessName: "Sharma Tiles", city: "Pune", lane: "professional",
  pay: { display: "show_range", period: "month", min: 15000, max: 22000, negotiable: false }, workTypes: ["full_time"],
  status: "approved", jobStatus: "live", ...extra,
});

describe("posterContent", () => {
  it("title, business, pay, place and the short link", () => {
    const c = posterContent(job());
    expect(c.title).toBe("Site Supervisor");
    expect(c.org).toBe("Sharma Tiles");
    expect(c.pay).toMatch(/₹/);
    expect(c.details).toContain("Pune");
    expect(c.url).toBe("tinit.in/jobs/abc123");
    expect(c.lane).toBe("Professional");
    expect(c.note).toMatch(/never asks candidates for money/);
  });
  it("skilled jobs: Skilled Workforce, Hindi line and Hindi trade name", () => {
    const c = posterContent(job({ lane: "skilled", trade: "mason", jobTitle: "Mason" }));
    expect(c.lane).toBe("Skilled Workforce");
    expect(c.titleHi).toBe("राजमिस्त्री");
    expect(c.kickerHi).not.toBe("");
  });
});

describe("wrapLines", () => {
  const m = (t) => t.length; // 1 unit per character
  it("wraps by words within the width", () => {
    expect(wrapLines("one two three four", 9, m)).toEqual(["one two", "three", "four"]);
  });
  it("cuts with … after the last allowed line", () => {
    const lines = wrapLines("aaa bbb ccc ddd eee", 7, m, 2);
    expect(lines).toHaveLength(2);
    expect(lines[1].endsWith("…")).toBe(true);
  });
  it("a single long word still shows", () => {
    expect(wrapLines("Supercalifragilistic", 5, m)).toEqual(["Supercalifragilistic"]);
  });
});

it("file name is safe", () => {
  expect(posterFileName({ title: "Site Supervisor (Pune) — Urgent!" })).toBe("TIN-job-site-supervisor-pune-urgent.png");
});
