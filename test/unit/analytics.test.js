// Google Analytics (Dec 2026): only on the real site in production, clean
// page addresses, and no personal data in event details.
import { describe, expect, it } from "vitest";
import { ALLOWED_PARAMS, EVENTS, analyticsAllowed, cleanPagePath, pageParams, safeParams } from "../../src/utils/analytics.js";

describe("analyticsAllowed", () => {
  it("only production builds on the real site", () => {
    expect(analyticsAllowed({ prod: true, hostname: "tinit.in" })).toBe(true);
    expect(analyticsAllowed({ prod: true, hostname: "www.tinit.in" })).toBe(true);
    expect(analyticsAllowed({ prod: true, hostname: "trade-intelligence-netwo-97997.web.app" })).toBe(true);
    expect(analyticsAllowed({ prod: false, hostname: "tinit.in" })).toBe(false);
    for (const h of ["localhost", "127.0.0.1", "192.168.1.5", "trade-intelligence-netwo-97997--preview-abc.web.app", ""]) {
      expect(analyticsAllowed({ prod: true, hostname: h })).toBe(false);
    }
  });
});

describe("cleanPagePath", () => {
  it("keeps app pages, drops query and hash", () => {
    expect(cleanPagePath("/jobs/abc123")).toBe("/jobs/abc123");
    expect(cleanPagePath("/jobs/desk?job=1&tab=x#top")).toBe("/jobs/desk");
    expect(cleanPagePath("/")).toBe("/");
    expect(cleanPagePath("")).toBe("/");
    expect(cleanPagePath("/jobs/")).toBe("/jobs");
  });
  it("public profiles (often a person's name) and conversations are masked", () => {
    expect(cleanPagePath("/rahul-sharma")).toBe("/[profile]");
    expect(cleanPagePath("/@rahul.sharma")).toBe("/[profile]");
    expect(cleanPagePath("/conversations/uid123/abc")).toBe("/conversations");
  });
  it("in-page screens on the home address", () => {
    expect(cleanPagePath("/", "home")).toBe("/");
    expect(cleanPagePath("/", "discover")).toBe("/~discover");
    expect(cleanPagePath("/jobs/post", "login")).toBe("/jobs/post/~login");
  });
  it("page params never use the tab title", () => {
    expect(pageParams("https://tinit.in", "/priya-k?ref=wa")).toEqual({
      page_location: "https://tinit.in/[profile]", page_path: "/[profile]", page_title: "TIN /[profile]",
    });
  });
});

describe("safeParams", () => {
  it("keeps only allowed keys with plain short values", () => {
    expect(safeParams({ method: "email", lane: "skilled", count: 3, job_id: "Xk3pQ9rT2mLb7Vw1aZcD", name: "Priya", phone: "9876543210", email: "a@b.com" }))
      .toEqual({ method: "email", lane: "skilled", count: 3, job_id: "Xk3pQ9rT2mLb7Vw1aZcD" });
  });
  it("drops emails and phone numbers even under allowed keys", () => {
    expect(safeParams({ source: "priya@example.com", method: "98765 43210", lane: "+91-98765-43210", by: "employer" })).toEqual({ by: "employer" });
  });
  it("drops long text, objects and empty values", () => {
    expect(safeParams({ source: "x".repeat(61), lane: { a: 1 }, method: "", count: NaN })).toEqual({});
  });
  it("allow-list has no personal fields", () => {
    for (const k of ALLOWED_PARAMS) expect(k).not.toMatch(/name|phone|email|mobile|uid|user/i);
  });
});

it("the six key events", () => {
  expect(Object.values(EVENTS).sort()).toEqual(["job_applied", "job_post_created", "jobseeker_profile_registered", "login", "shortlist_made", "sign_up"]);
});
