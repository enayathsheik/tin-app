import { describe, it, expect } from "vitest";
import { authErrorMessage } from "../../src/utils/loginErrors.js";
import { FEATURES, usesEmployerMenus } from "../../src/data/features.js";

describe("authErrorMessage", () => {
  it("wrong email/password (all the codes Firebase uses for it)", () => {
    for (const c of ["auth/invalid-credential", "auth/wrong-password", "auth/invalid-login-credentials"]) {
      expect(authErrorMessage(c)).toBe("Wrong email or password.");
      expect(authErrorMessage(c, { phone: true })).toBe("Wrong mobile number or password.");
    }
  });
  it("mobile wording never mentions email", () => {
    for (const c of ["auth/invalid-credential", "auth/user-not-found", "auth/email-already-in-use"]) {
      expect(authErrorMessage(c, { phone: true })).not.toMatch(/email/i);
    }
  });
  it("other known codes", () => {
    expect(authErrorMessage("auth/too-many-requests")).toMatch(/wait a minute/);
    expect(authErrorMessage("auth/network-request-failed")).toMatch(/internet/);
    expect(authErrorMessage("auth/weak-password")).toMatch(/6 characters/);
    expect(authErrorMessage("auth/email-already-in-use")).toMatch(/Log in instead/);
  });
  it("unknown code → fallback, never the raw Firebase text", () => {
    expect(authErrorMessage("auth/something-new")).toBe("Something went wrong. Please try again.");
    expect(authErrorMessage(undefined, { fallback: "X" })).toBe("X");
  });
});

describe("usesEmployerMenus (retailers land on the Employer Desk)", () => {
  it("launch flags: employers and retailers", () => {
    expect(FEATURES.retailerHome).toBe(false);
    expect(usesEmployerMenus("employer")).toBe(true);
    expect(usesEmployerMenus("retailer")).toBe(true);
    for (const r of ["jobseeker", "admin", "hom_admin", "contributor", undefined]) expect(usesEmployerMenus(r)).toBe(false);
  });
  it("retailerHome on: retailers get the old dashboard again", () => {
    expect(usesEmployerMenus("retailer", { retailerHome: true })).toBe(false);
    expect(usesEmployerMenus("employer", { retailerHome: true })).toBe(true);
  });
  it("events stay off at launch", () => {
    expect(FEATURES.events).toBe(false);
  });
});
