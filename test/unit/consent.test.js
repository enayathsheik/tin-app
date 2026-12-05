// Consent (Dec 2026): required boxes, version check, who gets which screen.
import { describe, expect, it } from "vitest";
import {
  CURRENT_TERMS_VERSION, EMPLOYER_BOXES, SEEKER_BOXES, businessNameOf, emptyBoxes, loginConsentKind, needsConsent, requiredTicked, sharesData,
} from "../../src/data/consent.js";

const SEEKER_REQ = { terms: true, dataShare: true, adult: true };
const EMP_ALL = { terms: true, shareRecruiter: true, undertaking: true, genuine: true, authorised: true };

describe("boxes", () => {
  it("the seeker screen has 3 required and 3 optional boxes; the employer 5 required", () => {
    expect(SEEKER_BOXES.filter(b => b.required).map(b => b.key)).toEqual(["terms", "dataShare", "adult"]);
    expect(SEEKER_BOXES.filter(b => !b.required).map(b => b.key)).toEqual(["address", "salary", "alerts"]);
    expect(EMPLOYER_BOXES.every(b => b.required)).toBe(true);
  });
  it("everything starts unticked", () => {
    expect(Object.values(emptyBoxes("seeker")).every(v => v === false)).toBe(true);
    expect(Object.values(emptyBoxes("employer")).every(v => v === false)).toBe(true);
  });
  it("the button needs every required box, optional ones don't matter", () => {
    expect(requiredTicked("seeker", emptyBoxes("seeker"))).toBe(false);
    expect(requiredTicked("seeker", { ...SEEKER_REQ, dataShare: false })).toBe(false);
    expect(requiredTicked("seeker", SEEKER_REQ)).toBe(true);
    expect(requiredTicked("employer", { ...EMP_ALL, genuine: false })).toBe(false);
    expect(requiredTicked("employer", EMP_ALL)).toBe(true);
  });
  it("the Hindi data-sharing line is the owner's text", () => {
    expect(SEEKER_BOXES.find(b => b.key === "dataShare").hi).toBe("मैं सहमत हूँ कि TIN मेरा फ़ोन नंबर, ईमेल आईडी और CV सिर्फ़ नौकरी के उद्देश्य से उन नियोक्ताओं के साथ साझा कर सकता है जो मुझे शॉर्टलिस्ट करते हैं।");
  });
  it("the undertaking names the business", () => {
    expect(EMPLOYER_BOXES.find(b => b.key === "undertaking").en("Sharma Tiles")).toContain("on behalf of Sharma Tiles");
    expect(businessNameOf({ jobBusiness: { name: "Sharma Tiles" }, name: "Ravi" })).toBe("Sharma Tiles");
    expect(businessNameOf({ name: "Ravi" })).toBe("Ravi");
  });
});

describe("needsConsent", () => {
  const st = (kind, boxes, termsVersion = CURRENT_TERMS_VERSION) => ({ [kind]: { boxes, termsVersion } });
  it("nothing on file → show the screen", () => {
    expect(needsConsent(null, "seeker")).toBe(true);
    expect(needsConsent({}, "employer")).toBe(true);
  });
  it("current version with the required boxes → no screen", () => {
    expect(needsConsent(st("seeker", SEEKER_REQ), "seeker")).toBe(false);
    expect(needsConsent(st("employer", EMP_ALL), "employer")).toBe(false);
  });
  it("an older version → show it again", () => {
    expect(needsConsent(st("seeker", SEEKER_REQ, CURRENT_TERMS_VERSION - 1), "seeker")).toBe(true);
  });
  it("a required box switched off on the privacy page → show it again", () => {
    expect(needsConsent(st("seeker", { ...SEEKER_REQ, dataShare: false }), "seeker")).toBe(true);
  });
  it("seeker consent doesn't count for employer actions", () => {
    expect(needsConsent(st("seeker", SEEKER_REQ), "employer")).toBe(true);
  });
  it("sharesData follows the data box only", () => {
    expect(sharesData(st("seeker", SEEKER_REQ))).toBe(true);
    expect(sharesData(st("seeker", { ...SEEKER_REQ, dataShare: false }))).toBe(false);
    expect(sharesData(null)).toBe(false);
  });
});

describe("login screen", () => {
  it("business accounts get the employer screen, job seekers the seeker one, others none", () => {
    expect(loginConsentKind("employer", true)).toBe("employer");
    expect(loginConsentKind("retailer", true)).toBe("employer");
    expect(loginConsentKind("jobseeker", false)).toBe("seeker");
    expect(loginConsentKind("consumer", false)).toBe(null);
  });
});
