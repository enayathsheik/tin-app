// Private admin history of a job: wording, and that the rules know every action.
import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { buildJobFields, draftFromJob, emptyDraft } from "../../src/utils/jobDraft.js";
import { JOB_LOG_ACTIONS, closeDetail, editDetail, formChanges, jobLogText } from "../../src/utils/jobLog.js";

describe("admin history of a job", () => {
  it("an edit lists what changed, once each, in plain words", () => {
    expect(editDetail(["city", "pay", "salaryRange"])).toBe("city, pay");
    expect(editDetail(["functions", "category", "jobTitle"])).toBe("function, title");
    // Every field the form can save has a plain name.
    for (const k of Object.keys(buildJobFields(emptyDraft({})))) expect(editDetail([k]), k).not.toMatch(/[A-Z]/);
  });
  it("only real changes count, not how an older job happens to be stored", () => {
    const job = {
      jobTitle: "Sales", businessName: "HOM", industry: "retail_distribution", lane: "professional", functions: ["sales_bd"], workTypes: ["full_time"],
      city: "Mumbai", responsibilities: ["Visit dealers"], contactPhone: "98", pay: { max: 25000, display: "show_range", min: 20000, period: "month" }, // no negotiable / salaryRange
    };
    const old = { jobTitle: "Helper", category: "Other", jobType: "Full-time", salaryRange: "35000", description: "Help in the shop", city: "Pune" };
    for (const j of [job, old]) {
      expect(formChanges(j, draftFromJob(j))).toEqual([]);
      expect(editDetail(formChanges(j, { ...draftFromJob(j), city: "Thane" }))).toBe("city");
    }
    const d = draftFromJob(job);
    expect(editDetail(formChanges(job, { ...d, title: "Lead", pay: { ...d.pay, max: "30000" } }))).toBe("title, pay");
  });
  it("one line per action", () => {
    expect(jobLogText({ action: "edited", detail: "city, pay" })).toBe("Edited: city, pay");
    expect(jobLogText({ action: "closed", detail: closeDetail(1) })).toBe("Closed: 1 application closed");
    expect(jobLogText({ action: "filled", detail: closeDetail(0) })).toBe("Marked as filled");
    expect(jobLogText({ action: "paused", detail: "" })).toBe("Paused");
  });
  it("firestore.rules accept exactly these actions", () => {
    const listed = readFileSync("firestore.rules", "utf8").match(/get\("action", ""\) in \[([^\]]+)\]/)[1];
    expect(JSON.parse(`[${listed}]`).sort()).toEqual(Object.keys(JOB_LOG_ACTIONS).sort());
  });
});
