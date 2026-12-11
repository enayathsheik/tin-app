// Google Analytics (GA4 via Firebase Analytics, Dec 2026): the pure parts —
// when analytics may run, the page address that is sent, and which event
// details are allowed. No React/Firebase imports — unit-tested
// (test/unit/analytics.test.js). Sending: src/lib/analytics.js.
//
// Privacy: no phone numbers, emails, names or other personal data are sent.
//  - Page addresses lose their ?query and #hash; public profile addresses
//    (tinit.in/<handle>, often a person's name) become "/[profile]", and
//    conversation addresses (they hold account ids) become "/conversations".
//  - The page title sent is built from that cleaned address, never the
//    browser tab title (a profile page's tab title is the person's name).
//  - Event details pass a fixed allow-list, and any value that looks like an
//    email or a phone number is dropped.

// Only the real site, in a production build.
export const ANALYTICS_HOSTS = [
  "tinit.in",
  "www.tinit.in",
  "trade-intelligence-netwo-97997.web.app",
  "trade-intelligence-netwo-97997.firebaseapp.com",
];
export const analyticsAllowed = ({ prod, hostname }) => prod === true && ANALYTICS_HOSTS.includes(String(hostname || "").toLowerCase());

// First path segments that are app pages; any other single segment is a
// public profile (App.jsx route "/:handleSeg").
const APP_SEGMENTS = new Set(["jobs", "signup", "login", "store", "conversations", "privacy", "terms", "account"]);

// "/jobs/abc123?x=1#y" → "/jobs/abc123". `screen` = App.jsx in-page screen
// on "/" (discover, admin, profile…) or "login" for the sign-in screen.
export function cleanPagePath(pathname, screen = "") {
  const path = `/${String(pathname || "/").split(/[?#]/)[0].split("/").filter(Boolean).join("/")}`;
  const first = path.split("/")[1] || "";
  let clean = path;
  if (first === "conversations") clean = "/conversations";
  else if (first && !APP_SEGMENTS.has(first)) clean = "/[profile]";
  if (screen && screen !== "home") return clean === "/" ? `/~${screen}` : `${clean}/~${screen}`;
  return clean;
}

// What a page_view (and every later event) says about the page.
export function pageParams(origin, pathname, screen = "") {
  const path = cleanPagePath(pathname, screen);
  return { page_location: `${origin}${path}`, page_path: path, page_title: `TIN ${path}` };
}

// Event details: only these keys, only short plain values, never an email
// or anything with a phone-number-like run of digits.
export const ALLOWED_PARAMS = ["method", "account_type", "lane", "posted_by", "by", "job_status", "job_id", "cv", "source", "count"];
const EMAIL = /@/;
const PHONE = /\d[\d\s-]{6,}\d/;
export function safeParams(params = {}) {
  const out = {};
  for (const k of ALLOWED_PARAMS) {
    const v = params[k];
    if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    else if (typeof v === "boolean") out[k] = v;
    else if (typeof v === "string" && v && v.length <= 60 && !EMAIL.test(v) && !PHONE.test(v)) out[k] = v;
  }
  return out;
}

// The key events (owner list, Dec 2026). GA4's recommended names for sign_up / login.
export const EVENTS = {
  jobPostCreated: "job_post_created",
  jobseekerProfileRegistered: "jobseeker_profile_registered",
  jobApplied: "job_applied",
  shortlistMade: "shortlist_made",
  signUp: "sign_up",
  login: "login",
};
