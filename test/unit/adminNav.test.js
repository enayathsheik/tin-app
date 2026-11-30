import { describe, it, expect } from "vitest";
import { ADMIN_NAV, adminNavItems, defaultAdminSection } from "../../src/utils/adminNav.js";
import { FEATURES, needsDirectory } from "../../src/data/features.js";
import { bulkUploaderIds } from "../../src/utils/jobsAdmin.js";

const ids = (items) => items.map(n => n.id);
const KEEP = ["tinjobs", "jobs", "reports", "claims", "users", "pricing", "launch"];
const OLD = ["dashboard", "validation", "duplicates", "enrichment", "suggestions", "members", "records", "bulk"];
const allOn = { ...FEATURES, oldAdmin: true, inspi: true };

describe("admin menu (L5 TIN Jobs only)", () => {
  it("launch flags: only the Jobs screens, TIN Jobs Admin first", () => {
    const items = adminNavItems({ superAdmin: true, features: FEATURES });
    expect(ids(items)).toEqual(KEEP);
    expect(defaultAdminSection(items)).toBe("tinjobs");
  });

  it("not the super admin: no TIN Jobs Admin, opens on Jobs Review", () => {
    const items = adminNavItems({ superAdmin: false, features: FEATURES });
    expect(ids(items)).not.toContain("tinjobs");
    expect(defaultAdminSection(items)).toBe("jobs");
  });

  it("oldAdmin on brings back the old screens; Inspi Review follows inspi", () => {
    const old = ids(adminNavItems({ superAdmin: true, features: { ...FEATURES, oldAdmin: true } }));
    for (const id of OLD) expect(old).toContain(id);
    expect(old).not.toContain("inspi");
    expect(ids(adminNavItems({ superAdmin: true, features: allOn }))).toEqual(ids(ADMIN_NAV));
  });

  it("an unknown or missing flag counts as off", () => {
    expect(ids(adminNavItems({ superAdmin: true, features: {} }))).toEqual(KEEP);
  });

  it("empty menu still has a default", () => {
    expect(defaultAdminSection([])).toBe("jobs");
  });
});

describe("needsDirectory (full stores + contributors load)", () => {
  it("launch flags: nobody loads it", () => {
    for (const role of [undefined, "admin", "contributor", "retailer", "employer", "jobseeker", "hom_admin"]) {
      expect(needsDirectory(role)).toBeFalsy();
    }
  });
  it("each flag turns it on only for its own users", () => {
    const off = { home: false, discover: false, oldAdmin: false, marketChampion: false };
    expect(needsDirectory("admin", { ...off, oldAdmin: true })).toBe(true);
    expect(needsDirectory("contributor", { ...off, oldAdmin: true })).toBe(false);
    expect(needsDirectory("contributor", { ...off, marketChampion: true })).toBe(true);
    expect(needsDirectory("admin", { ...off, marketChampion: true })).toBe(false);
    expect(needsDirectory(undefined, { ...off, home: true })).toBe(true);
    expect(needsDirectory("employer", { ...off, discover: true })).toBe(true);
  });
});

describe("bulkUploaderIds", () => {
  it("the admin uid and the 'admin' fallback, no blanks or repeats", () => {
    expect(bulkUploaderIds("u1")).toEqual(["u1", "admin"]);
    expect(bulkUploaderIds("admin")).toEqual(["admin"]);
    expect(bulkUploaderIds(undefined)).toEqual(["admin"]);
    expect(bulkUploaderIds("")).toEqual(["admin"]);
  });
});
