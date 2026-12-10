// Dec 2026 — TIN super admin, step 5: edit, pause, filled, close and reopen
// any job; delete stays super-admin-only. Uses the real draftFromJob() /
// buildJobFields() and the same writes as src/lib/jobsPost.js updateJobAsAdmin
// and src/lib/employerDesk.js setJobStatus.
// Run against the Firestore emulator only — never production: npm run test:rules
import { readFileSync } from "fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { buildJobFields, changedContentKeys, draftFromJob, emptyDraft } from "../../src/utils/jobDraft.js";

const ADMIN = "aeAdmin", BIZ = "aeBiz", OTHER = "aeOther", CAND = "aeCand";
let testEnv;
const db = (uid, email) => testEnv.authenticatedContext(uid, { email: email || `${uid}@example.com` }).firestore();
const adminDb = () => db(ADMIN, "enayathsheik@gmail.com");
const NOT_ADMIN = [[BIZ], [OTHER], [CAND], ["fake", "enayathsheik@gmail.co"]];

const content = buildJobFields({
  ...emptyDraft({}),
  business: { name: "HOM Test Co", industry: "retail_distribution", city: "Mumbai" },
  lane: "professional", title: "TEST – do not apply", headcount: "1", functions: ["sales_bd"], workTypes: ["full_time"], city: "Mumbai", duties: "Visit dealers",
  pay: { period: "month", min: "22000", max: "28000", display: "show_range", incentives: "" }, contactPhone: "9800000000", notAgencyDeclaration: true,
}, { storeId: "aeStore" });
const OWNER = { postedByUid: BIZ, postedByName: "Biz", postedByType: "verified_business" };
const JOBS = {
  live: { ...content, ...OWNER, status: "approved", jobStatus: "live", shortlistCount: 2 },
  paused: { ...content, ...OWNER, status: "approved", jobStatus: "paused" },
  closed: { ...content, ...OWNER, status: "approved", jobStatus: "closed" },
  down: { ...content, ...OWNER, status: "taken_down", jobStatus: "live", takedown: { reason: "x" } },
  draft: { ...content, storeId: null, businessName: "TIN Careers", postedByUid: null, ownerType: "tin_admin", postedByAdmin: true, status: "draft", jobStatus: "draft" },
};
async function raw(id) { let v; await testEnv.withSecurityRulesDisabled(async (c) => { v = (await getDoc(doc(c.firestore(), "jobListings", id))).data(); }); return v; }
// What updateJobAsAdmin writes when the form is opened, changed and saved.
async function edit(d, id, change) {
  const before = { ...(await raw(id)), id };
  const fields = buildJobFields({ ...draftFromJob(before), ...change });
  const changed = changedContentKeys(before, fields);
  await updateDoc(doc(d, "jobListings", id), { ...Object.fromEntries(changed.map(k => [k, fields[k]])), updatedAt: serverTimestamp() });
  return changed;
}

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: "tin-admin-job-edit",
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 },
  });
});
beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (c) => {
    const d = c.firestore();
    for (const uid of [BIZ, OTHER, CAND]) await setDoc(doc(d, "users", uid), { name: uid, role: "consumer" });
    for (const [id, j] of Object.entries(JOBS)) await setDoc(doc(d, "jobListings", id), j);
  });
});
afterAll(async () => { await testEnv.clearFirestore(); await testEnv.cleanup(); });

describe("admin edits any job", () => {
  it("live, paused, closed, taken down or draft: only the changed fields move", async () => {
    for (const id of Object.keys(JOBS)) {
      const before = await raw(id);
      expect(await edit(adminDb(), id, { city: "Pune" })).toEqual(["city"]);
      const { updatedAt, ...after } = await raw(id);
      expect(updatedAt).toBeTruthy();
      expect(after).toEqual({ ...before, city: "Pune" }); // same owner, store link, name, status, shortlists
    }
  });
  it("nobody else can, except the business on its own job", async () => {
    for (const [uid, email] of NOT_ADMIN.slice(1)) await assertFails(edit(db(uid, email), "live", { city: "Pune" }));
    for (const [uid, email] of NOT_ADMIN) await assertFails(edit(db(uid, email), "draft", { city: "Pune" }));
    await assertSucceeds(edit(db(BIZ), "live", { city: "Pune" }));
  });
});

describe("pause / filled / close / reopen", () => {
  const to = (d, id, jobStatus) => updateDoc(doc(d, "jobListings", id), { jobStatus, updatedAt: serverTimestamp() });
  it("the admin, on any business's job", async () => {
    for (const s of ["paused", "live", "filled", "live", "closed", "live"]) {
      await assertSucceeds(to(adminDb(), "live", s));
      expect(await raw("live")).toMatchObject({ jobStatus: s, status: "approved", postedByUid: BIZ });
    }
  });
  it("not another business, a candidate or a look-alike email", async () => {
    for (const [uid, email] of NOT_ADMIN.slice(1)) for (const s of ["paused", "filled", "closed"]) await assertFails(to(db(uid, email), "live", s));
  });
});

describe("delete stays super-admin-only", () => {
  it("not even the business that owns the job", async () => {
    for (const id of Object.keys(JOBS)) for (const [uid, email] of NOT_ADMIN) await assertFails(deleteDoc(doc(db(uid, email), "jobListings", id)));
    for (const id of Object.keys(JOBS)) await assertSucceeds(deleteDoc(doc(adminDb(), "jobListings", id)));
  });
});
