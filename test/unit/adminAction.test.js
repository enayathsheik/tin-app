// Admin → TIN Jobs Admin → All Applications: rows, filters, export, stages the
// admin may set, the record of admin actions, and the employer-name fix.
import { describe, expect, it } from "vitest";
import { movedByAdmin, withAdminAction } from "../../src/utils/adminAction.js";
import { stageUpdate } from "../../src/utils/applications.js";
import { staleEmployerNames } from "../../src/utils/jobDraft.js";
import { APPLICATION_FILTER, EMPTY_FILTERS, adminJobActions, adminStageOptions, applicationExport, buildApplications, buildJobs, filterRows } from "../../src/utils/jobsAdmin.js";

const at = new Date("2026-12-10T10:00:00");

describe("record of an admin stage change", () => {
  it("on the application and on its new timeline entry only", () => {
    const first = { stage: "submitted", by: "candidate" };
    const u = withAdminAction(stageUpdate({ stage: "submitted", stageHistory: [first] }, "shortlisted", "employer", "adm", { at }), "adm");
    expect(u).toMatchObject({ stage: "shortlisted", actionByAdmin: true, actionByUid: "adm", actionAt: at, contactUnlockedAt: at });
    expect(u.stageHistory).toEqual([first, { stage: "shortlisted", at, by: "employer", byUid: "adm", actionByAdmin: true }]);
    expect(movedByAdmin(u)).toBe(true);
  });
  it("movedByAdmin is about the current stage", () => {
    expect(movedByAdmin({ actionByAdmin: true, stageHistory: [{ actionByAdmin: true }, { stage: "selected" }] })).toBe(false);
    expect(movedByAdmin({})).toBe(false);
    expect(movedByAdmin(null)).toBe(false);
  });
});

describe("stages the admin may set", () => {
  it("what the business could pick, plus the interview invite, without the two that send a chat", () => {
    const o = adminStageOptions({ stage: "submitted" });
    expect(o).toEqual(expect.arrayContaining(["review", "shortlisted", "not_shortlisted", "int_invited"]));
    for (const x of ["info_req", "assess_req", "hired", "submitted"]) expect(o).not.toContain(x);
    expect(adminStageOptions({ stage: "int_invited" })).toContain("int_rescheduled");
    expect(adminStageOptions({ stage: "offer_sent" })).toContain("hired");
  });
  it("none once the application is closed", () => {
    for (const stage of ["withdrawn", "closed", "hired", "offer_accepted"]) expect(adminStageOptions({ stage })).toEqual([]);
  });
});

describe("All Applications", () => {
  const jobs = [
    { id: "j1", jobTitle: "Masons", businessName: "One Co", postedByUid: "e1", city: "Thane", status: "approved", jobStatus: "live" },
    { id: "j2", jobTitle: "Sales", businessName: "TIN Careers", postedByUid: null, ownerType: "tin_admin", postedByAdmin: true, status: "approved", jobStatus: "paused" },
  ];
  const applications = [
    { id: "j1_a", jobId: "j1", applicantUid: "a", applicantName: "Asha", stage: "submitted", createdAt: "2026-12-01T10:00:00" },
    { id: "j2_a", jobId: "j2", applicantUid: "a", applicantName: "Asha", stage: "review", createdAt: "2026-12-05T10:00:00", stageHistory: [{ stage: "review", at, actionByAdmin: true }] },
    { id: "gone_b", jobId: "gone", applicantUid: "b", applicantName: "Bala", applicantStatus: "rejected", createdAt: "2026-12-03T10:00:00", jobSnapshot: { title: "Old job", businessName: "Two Co", city: "Pune" } },
  ];
  const jobsById = Object.fromEntries(buildJobs({ jobs, applications, users: [], limit: 10 }).map(j => [j.id, j]));
  const rows = buildApplications({ applications, jobsById, seekersById: {}, contacts: { j1_a: { applicantPhone: "9811111111" } } });
  const ids = (f) => filterRows(rows, { ...EMPTY_FILTERS, ...f }, APPLICATION_FILTER).map(r => r.id);

  it("every application, newest first; a deleted job keeps its saved title and business", () => {
    expect(rows.map(r => r.id)).toEqual(["j2_a", "gone_b", "j1_a"]);
    expect(rows[1]).toMatchObject({ job: null, jobTitle: "Old job", business: "Two Co", stage: "not_shortlisted" });
    expect(rows[0]).toMatchObject({ byAdmin: true, business: "Unassigned – TIN Careers" });
  });
  it("filters: job, business, stage, date, search", () => {
    expect(ids({ job: "j1" })).toEqual(["j1_a"]);
    expect(ids({ business: "two co" })).toEqual(["gone_b"]);
    expect(ids({ status: "review" })).toEqual(["j2_a"]);
    expect(ids({ from: "2026-12-02", to: "2026-12-04" })).toEqual(["gone_b"]);
    expect(ids({ q: "asha masons" })).toEqual(["j1_a"]);
    expect(ids({ q: "98111 11111" })).toEqual(["j1_a"]);
    expect(ids({ business: "One Co", status: "review" })).toEqual([]);
  });
  it("export: job, candidate, stage, link, and whether the admin did it", () => {
    expect(applicationExport(rows[2], "https://x")).toMatchObject({
      Job: "Masons", Employer: "One Co", "Job city": "Thane", Name: "Asha", Mobile: "9811111111", Applied: "2026-12-01",
      "Job status": "Live", "Changed by TIN admin": "", "Resume link": "https://x",
    });
    expect(applicationExport(rows[0])).toMatchObject({ "Job status": "Paused", "Stage changed": "2026-12-10", "Changed by TIN admin": "Yes" });
    expect(applicationExport(rows[1])).toMatchObject({ "Job status": "Deleted", "Job city": "Pune" });
  });
});

describe("applications still saying TIN Careers after an assign", () => {
  const app = (id, jobId, businessName) => ({ id, jobId, jobSnapshot: { businessName } });
  it("only on assigned jobs, with the business's name", () => {
    const jobs = [
      { id: "assigned", postedByAdmin: true, postedByUid: "b1", businessName: " HOM " },
      { id: "unassigned", postedByAdmin: true, postedByUid: null, businessName: "TIN Careers" },
    ];
    expect(staleEmployerNames(jobs, [
      app("a1", "assigned", "TIN Careers"), app("a2", "assigned", "HOM"), app("a3", "unassigned", "TIN Careers"), app("a4", "deleted", "TIN Careers"), { id: "a5", jobId: "assigned" },
    ])).toEqual([{ id: "a1", businessName: "HOM" }]);
  });
});

describe("what the admin can do to a job in each state", () => {
  const on = (state) => Object.entries(adminJobActions(state)).filter(([, v]) => v).map(([k]) => k);
  it("pause, resume, filled / close, reopen only where they make sense", () => {
    expect(on("open")).toEqual(["pause", "close"]);
    expect(on("paused")).toEqual(["resume", "close"]);
    expect(on("pending")).toEqual(["close"]);
    expect(on("filled")).toEqual(["reopen"]);
    expect(on("closed")).toEqual(["reopen"]);
    for (const s of ["draft", "rejected"]) expect(on(s)).toEqual([]); // Go live / Jobs Review
  });
});
