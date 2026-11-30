import { describe, it, expect } from "vitest";
import { safeHref, socialHref, socialLinkError, SOCIAL_FIELDS } from "../../src/utils/links.js";

describe("safeHref (http/https only)", () => {
  it("keeps http and https links", () => {
    expect(safeHref("https://shop.in/a?b=1")).toBe("https://shop.in/a?b=1");
    expect(safeHref("http://shop.in")).toBe("http://shop.in/");
  });
  it("adds https:// to a bare address", () => {
    expect(safeHref("www.shop.in")).toBe("https://www.shop.in/");
    expect(safeHref("  shop.in  ")).toBe("https://shop.in/");
  });
  it("refuses every other scheme", () => {
    for (const bad of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", " javascript:alert(1)", "data:text/html,<b>x</b>",
      "vbscript:x", "file:///etc/passwd", "mailto:a@b.c", "tel:123"]) {
      expect(safeHref(bad), bad).toBe("");
    }
  });
  it("refuses junk, empties and non-strings", () => {
    for (const bad of ["", "   ", "not a link", "localhost", null, undefined, 42, {}]) expect(safeHref(bad)).toBe("");
  });
  it("in-app paths only when allowed; //host is not an in-app path (just an outside https link)", () => {
    expect(safeHref("/store/abc", { allowPath: true })).toBe("/store/abc");
    expect(safeHref("//evil.com/x", { allowPath: true })).toBe("https://evil.com/x");
    expect(safeHref("/\\evil.com", { allowPath: true })).toMatch(/^https:\/\//);
    expect(safeHref("/store/abc")).toBe("");
  });
});

describe("socialLinkError", () => {
  it("empty is fine (optional fields)", () => {
    for (const k of SOCIAL_FIELDS) expect(socialLinkError(k, "")).toBe("");
  });
  it("accepts each site's real links", () => {
    expect(socialLinkError("instagram", "https://www.instagram.com/tinshop/")).toBe("");
    expect(socialLinkError("instagram", "https://instagram.com/tinshop")).toBe("");
    expect(socialLinkError("facebook", "https://www.facebook.com/tinshop")).toBe("");
    expect(socialLinkError("facebook", "https://m.facebook.com/profile.php?id=1")).toBe("");
    expect(socialLinkError("facebook", "https://fb.com/tinshop")).toBe("");
    for (const g of ["https://maps.app.goo.gl/AbC123", "https://g.page/tinshop", "https://business.google.com/n/123",
      "https://www.google.com/maps/place/TIN", "https://goo.gl/maps/xyz", "https://maps.google.com/?cid=1"]) {
      expect(socialLinkError("googleBusiness", g), g).toBe("");
    }
  });
  it("needs a full https link", () => {
    expect(socialLinkError("instagram", "@tinshop")).toMatch(/full link/);
    expect(socialLinkError("facebook", "facebook.com/tinshop")).toMatch(/full link/);
    expect(socialLinkError("instagram", "javascript:alert(1)")).toMatch(/full link/);
  });
  it("must be on the right site (no look-alikes)", () => {
    expect(socialLinkError("instagram", "https://facebook.com/x")).toMatch(/isn't a Instagram|isn't an? Instagram/);
    expect(socialLinkError("instagram", "https://instagram.com.evil.io/x")).not.toBe("");
    expect(socialLinkError("instagram", "https://notinstagram.com/x")).not.toBe("");
    expect(socialLinkError("googleBusiness", "https://google.com/search?q=x")).not.toBe("");
    expect(socialLinkError("googleBusiness", "https://goo.gl/other")).not.toBe("");
  });
});

describe("socialHref (display)", () => {
  it("old Instagram handles still link to the profile", () => {
    expect(socialHref("instagram", "@tin.shop")).toBe("https://instagram.com/tin.shop");
    expect(socialHref("instagram", "tinshop")).toBe("https://instagram.com/tinshop");
  });
  it("old values saved without https still show", () => {
    expect(socialHref("facebook", "facebook.com/tinshop")).toBe("https://facebook.com/tinshop");
  });
  it("valid links pass; wrong site or bad scheme give nothing", () => {
    expect(socialHref("googleBusiness", "https://maps.app.goo.gl/AbC")).toBe("https://maps.app.goo.gl/AbC");
    expect(socialHref("facebook", "javascript:alert(1)")).toBe("");
    expect(socialHref("facebook", "https://evil.com/facebook.com")).toBe("");
    expect(socialHref("instagram", "")).toBe("");
    expect(socialHref("unknown", "https://x.com")).toBe("");
  });
});
