// Job poster (Dec 2026): the one standard design — what it says, and that
// the layout never overflows (long title, long city, 0 / 6 chips).
import { describe, expect, it } from "vitest";
import {
  ANTON, FALLBACK_BRING, FALLBACK_GET, POSTER_H, POSTER_W,
  fitText, isShareableJob, posterContent, posterFileName, posterLayout, wrapText,
} from "../../src/utils/jobPoster.js";
import { normaliseJob } from "../../src/utils/jobModel.js";

const job = (extra = {}) => normaliseJob({
  id: "abc123", jobTitle: "Sales Executive", businessName: "Sharma Tiles", city: "Mumbai", lane: "professional",
  industry: "manufacturers", functions: ["sales_bd"], workTypes: ["full_time"],
  pay: { display: "show_range", period: "month", min: 15000, max: 22000, negotiable: false },
  status: "approved", jobStatus: "live", ...extra,
});

// Fake fonts: Anton is condensed, Inter wider; bold a bit wider still.
const m = {
  width(font, text, spacing = 0) {
    const px = Number(/(\d+)px/.exec(font)[1]);
    const weight = Number(font.split(" ")[0]);
    const per = font.includes(ANTON) ? 0.46 : weight >= 700 ? 0.6 : 0.55;
    return [...String(text)].length * px * per + spacing * Math.max(0, [...String(text)].length - 1);
  },
  cap: (font) => Number(/(\d+)px/.exec(font)[1]) * 0.72,
};

// Every text item's left/right edge, using the same measure.
function edges(it) {
  const w = m.width(it.font, it.text, it.spacing || 0);
  const left = it.align === "right" ? it.x - w : it.align === "center" ? it.x - w / 2 : it.x;
  return { left, right: left + w };
}
function expectInside(layout) {
  expect(layout.fits).toBe(true);
  expect(layout.contentBottom).toBeLessThanOrEqual(layout.footerTop);
  for (const it of layout.items.filter(i => i.type === "text")) {
    const { left, right } = edges(it);
    expect(left, it.text).toBeGreaterThanOrEqual(72 - 0.5);
    expect(right, it.text).toBeLessThanOrEqual(POSTER_W - 72 + 0.5);
    expect(it.y).toBeLessThanOrEqual(POSTER_H - 72);
  }
  for (const r of layout.items.filter(i => i.type === "rect" && i.w < POSTER_W)) {
    expect(r.x).toBeGreaterThanOrEqual(72);
    expect(r.x + r.w).toBeLessThanOrEqual(POSTER_W - 72 + 0.5);
    expect(r.y + r.h).toBeLessThanOrEqual(POSTER_H - 72 + 0.5);
  }
}
const texts = (layout) => layout.items.filter(i => i.type === "text").map(i => i.text);
const chipRects = (layout) => layout.items.filter(i => i.type === "rect" && i.r === 10);
const titleLines = (layout) => layout.items.filter(i => i.type === "text" && i.font.includes(ANTON) && i.font.match(/(\d+)px/)[1] >= 64);

describe("posterContent", () => {
  it("city, title, industry, subtitle without the employer name, short link", () => {
    const c = posterContent(job());
    expect(c.city).toBe("Mumbai");
    expect(c.title).toBe("Sales Executive");
    expect(c.industry).toBe("Manufacturers");
    expect(c.subtitle).toBe("Full-time role with a growing company in Mumbai.");
    expect(JSON.stringify(c)).not.toContain("Sharma");
    expect(c.url).toBe("tinit.in/jobs/abc123");
  });
  it("TIN Careers jobs say so", () => {
    expect(posterContent(job({ businessName: "TIN Careers", postedByName: "TIN Careers" })).subtitle).toBe("Full-time role with TIN Careers in Mumbai.");
  });
  it("no pay on the poster", () => {
    expect(JSON.stringify(posterContent(job()))).not.toMatch(/₹|15,000/);
  });
  it("industry falls back to the job function, then the old category", () => {
    expect(posterContent(job({ industry: null })).industry).toBe("Sales & Business Development");
    expect(posterContent(normaliseJob({ id: "x", jobTitle: "A", category: "Wood Panel Industry" })).industry).toBe("Wood Panel Industry");
  });
  it("chips = first 4 skills, none when the job has none", () => {
    expect(posterContent(job({ skills: ["A", "B", "C", "D", "E", "F"] })).chips).toEqual(["A", "B", "C", "D"]);
    expect(posterContent(job()).chips).toEqual([]);
  });
  it("YOU BRING = experience, education, tools; fallbacks fill to 3", () => {
    expect(posterContent(job()).bring).toEqual(FALLBACK_BRING);
    expect(posterContent(job({ experience: "2–4 yrs", education: "Any graduate" })).bring)
      .toEqual(["2–4 yrs experience", "Any graduate", FALLBACK_BRING[0]]);
    expect(posterContent(job({ experience: "3+ years experience" })).bring[0]).toBe("3+ years experience");
    expect(posterContent(job({ experience: "1 to 3 years" })).bring[0]).toBe("1 to 3 years experience");
    expect(posterContent(job({ experience: "8+ years in hardware sales" })).bring[0]).toBe("8+ years in hardware sales");
    expect(posterContent(job({ experience: "Fresher" })).bring[0]).toBe("Fresher");
  });
  it("YOU GET = first 3 benefits; fallbacks fill to 3", () => {
    expect(posterContent(job()).get).toEqual(FALLBACK_GET);
    const c = posterContent(job({ benefits: { medical: "", travel_allowance: "₹2,000", sales_incentives: "", training: "" } }));
    expect(c.get).toEqual(["Sales incentives", "Travel allowance", "Medical benefits"]);
    expect(posterContent(job({ benefits: { other_benefits: "Free lunch" } })).get[0]).toBe("Free lunch");
    expect(posterContent(job({ evpText: "Great team.\nFast growth" })).get).toEqual(["Great team", "Fast growth", FALLBACK_GET[0]]);
  });
});

describe("posterLayout never overflows", () => {
  it("short title: one big line, all inside", () => {
    const l = posterLayout(posterContent(job({ skills: ["Plywood", "Laminates", "Veneers", "Field sales"] })), m);
    expectInside(l);
    expect(titleLines(l)).toHaveLength(1);
    expect(texts(l)).toEqual(expect.arrayContaining(["MUMBAI", "HIRING NOW", "SALES EXECUTIVE", "MANUFACTURERS", "APPLY VIA TIN", "tinit.in", "tinit.in/jobs/abc123"]));
  });
  it("very long title: at most 2 lines, shrunk or cut with …", () => {
    const l = posterLayout(posterContent(job({ jobTitle: "Senior Regional Business Development and Key Accounts Manager for Architectural Hardware and Modular Kitchens West India" })), m);
    expectInside(l);
    expect(titleLines(l).length).toBeLessThanOrEqual(2);
    expect(titleLines(l).at(-1).text.endsWith("…")).toBe(true);
  });
  it("one huge word in the title still fits", () => {
    expectInside(posterLayout(posterContent(job({ jobTitle: "Supercalifragilisticexpialidociousmanagerial" })), m));
  });
  it("long city name: shrunk / cut, never past the edge", () => {
    const l = posterLayout(posterContent(job({ city: "Thiruvananthapuram Greater Metropolitan Region Outskirts" })), m);
    expectInside(l);
    // The subtitle drops "in <city>" rather than cutting it.
    expect(texts(l)).toContain("Full-time role with a growing company.");
  });
  it("0 chips: no chip row", () => {
    const l = posterLayout(posterContent(job()), m);
    expectInside(l);
    expect(chipRects(l)).toHaveLength(0);
  });
  it("6 skills: 4 chips, long ones cut", () => {
    const l = posterLayout(posterContent(job({ skills: ["Architectural specification selling", "B2B channel partner management", "CRM", "AutoCAD", "E", "F"] })), m);
    expectInside(l);
    expect(chipRects(l)).toHaveLength(4);
  });
  it("everything long at once still fits", () => {
    const long = "Very long requirement text that goes on and on about what is needed for this role";
    const l = posterLayout(posterContent(job({
      jobTitle: "Senior Regional Business Development Manager Architectural Hardware",
      city: "Thiruvananthapuram Greater Metropolitan Region",
      experience: long, education: long, shortAssignment: { certTools: long, duration: "2 months" },
      benefits: { other_benefits: long, medical: "", training: "" },
      skills: ["Architectural specification selling", "B2B channel partner management", "Retail", "AutoCAD", "E", "F"],
    })), m);
    expectInside(l);
  });
});

describe("text fitting", () => {
  const w = (t) => t.length;
  it("wrapText wraps by words and cuts with …", () => {
    expect(wrapText("one two three", 9, w, 2)).toEqual({ lines: ["one two", "three"], cut: false });
    const r = wrapText("aaa bbb ccc ddd eee", 7, w, 2);
    expect(r.cut).toBe(true);
    expect(r.lines).toHaveLength(2);
    expect(r.lines[1].endsWith("…")).toBe(true);
    expect(r.lines.every(l => l.length <= 7)).toBe(true);
  });
  it("fitText cuts a single line", () => {
    expect(fitText("Supercalifragilistic", 6, w)).toBe("Super…");
    expect(fitText("short", 6, w)).toBe("short");
  });
});

it("drafts can't be shared", () => {
  expect(isShareableJob(job())).toBe(true);
  expect(isShareableJob(job({ status: "draft", jobStatus: "draft" }))).toBe(false);
});

it("file name is safe", () => {
  expect(posterFileName({ title: "Site Supervisor (Pune) — Urgent!" })).toBe("TIN-job-site-supervisor-pune-urgent.png");
});
