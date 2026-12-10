// Private record of what the TIN super admin did to a job (Admin → TIN Jobs
// Admin → the job → Admin history). Plain functions, unit-tested in
// test/unit/jobLog.test.js. Reads / writes: src/lib/jobLog.js.
// Not on the job itself: job documents are public.

import { buildJobFields, changedContentKeys, draftFromJob } from "./jobDraft.js";

// Mirrored in firestore.rules (jobListings/{id}/private/adminLog).
export const JOB_LOG_ACTIONS = { edited: "Edited", paused: "Paused", resumed: "Resumed", filled: "Marked as filled", closed: "Closed", reopened: "Reopened" };

// Saved field → what the admin changed on the form. The older fields
// (category, jobType, salaryRange, description) are rewritten from the new
// ones, so they count as the same thing.
const FIELD_LABEL = {
  jobTitle: "title", businessName: "business name", industry: "industry", lane: "lane", trade: "trade", headcount: "number of people",
  functions: "function", category: "function", workTypes: "work type", jobType: "work type", city: "city", state: "state", pincode: "pincode",
  experience: "experience", education: "education", workingHours: "working hours", responsibilities: "duties", description: "duties",
  skills: "skills", shortAssignment: "assignment details", pay: "pay", salaryRange: "pay", benefits: "benefits", evpText: "benefits",
  contactPhone: "contact phone", notAgencyDeclaration: "direct-hiring tick",
};
// The fields the admin really changed on the form (`before` = the job as it was
// opened). Not simply stored vs saved: the form also tidies how older jobs are
// stored, and that isn't an edit.
export const formChanges = (before, draft) => changedContentKeys(buildJobFields(draftFromJob(before)), buildJobFields(draft));
// ["city", "pay", "salaryRange"] → "city, pay"
export const editDetail = (keys) => [...new Set(keys.map(k => FIELD_LABEL[k] || k))].join(", ");
export const closeDetail = (n) => (n ? `${n} application${n === 1 ? "" : "s"} closed` : "");

// "Edited: city, pay"
export const jobLogText = (e) => [JOB_LOG_ACTIONS[e.action] || e.action, e.detail].filter(Boolean).join(": ");
