// Find candidates (Dec 2026): word search tokens, the search split, the page
// filter, and expected pay on the public card (shownPay).
import { describe, expect, it } from "vitest";
import { MAX_TOKENS, candidateFilters, pageFilter, searchToken, searchTokensOf, splitSearch } from "../../src/utils/candidateSearch.js";
import { emptyProfile, splitProfile } from "../../src/utils/jobProfile.js";

describe("searchTokensOf", () => {
  it("role, trade names (English + Hindi), functions, skills, city and areas — lower case, no repeats", () => {
    const t = searchTokensOf({ role: "Sales Executive", trades: ["mason"], skills: ["Tally", "GST filing", "tally"], city: "Bombay", areas: "Andheri, Bandra" });
    expect(t).toEqual(["sales", "executive", "mason", "राजमिस्त्री", "tally", "gst", "filing", "mumbai", "andheri", "bandra"]);
  });
  it("skips tiny and filler words; caps the list", () => {
    expect(searchTokensOf({ role: "a work of art" })).toEqual(["art"]);
    expect(searchTokensOf({ skills: Array.from({ length: 80 }, (_, i) => `skill${i}`) })).toHaveLength(MAX_TOKENS);
  });
  it("one word: same clean-up as stored words (city aliases too)", () => {
    expect(searchToken("Tally!")).toBe("tally");
    expect(searchToken("Bangalore")).toBe("bengaluru");
    expect(searchToken("of")).toBe("");
  });
});

describe("search split and filters", () => {
  it("the longest word goes to the database, the rest are checked on the page", () => {
    expect(splitSearch("tally sales")).toEqual({ server: "tally", rest: ["sales"] });
    expect(splitSearch("  ")).toEqual({ server: "", rest: [] });
  });
  it("a word takes the one array-contains; a trade chosen too is checked on the page", () => {
    const f = { lane: "skilled", trade: "mason", q: "tiling" };
    expect(candidateFilters(f)).toEqual([["searchable", "==", true], ["lane", "==", "skilled"], ["searchTokens", "array-contains", "tiling"]]);
    const keep = pageFilter(f);
    expect(keep({ trades: ["mason"], searchTokens: ["tiling"] })).toBe(true);
    expect(keep({ trades: ["plumber"], searchTokens: ["tiling"] })).toBe(false);
  });
  it("no word: trade stays in the query as before", () => {
    expect(candidateFilters({ lane: "skilled", trade: "mason" })).toContainEqual(["trades", "array-contains", "mason"]);
  });
  it("extra words match by start of word; old profiles without tokens still work", () => {
    const keep = pageFilter({ q: "tally sal" });
    expect(keep({ searchTokens: ["tally", "sales"] })).toBe(true);
    expect(keep({ role: "Sales", skills: ["Tally"] })).toBe(true);
    expect(keep({ searchTokens: ["tally"] })).toBe(false);
  });
});

describe("shownPay", () => {
  const pr = (extra) => ({ ...emptyProfile(), name: "P", lane: "skilled", expectedPay: "₹900 / day", currentPay: "₹800 / day", ...extra });
  it("on the public doc only when the candidate shows pay — expected pay, never current", () => {
    expect(splitProfile(pr({ showPayToEmployers: true })).pub.shownPay).toBe("₹900 / day");
    expect("shownPay" in splitProfile(pr({ showPayToEmployers: false })).pub).toBe(false);
    expect("shownPay" in splitProfile(pr({ showPayToEmployers: true, expectedPay: "" })).pub).toBe(false);
  });
  it("the public doc gets the search words", () => {
    expect(splitProfile(pr({ trades: ["mason"], city: "Thane" })).pub.searchTokens).toEqual(["mason", "राजमिस्त्री", "thane"]);
  });
});
