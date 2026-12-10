// Dec 2026 — TIN super admin, step 4: All Applications, stage changes on
// behalf of a business (actionByAdmin / actionByUid / actionAt), and the
// employer-name fix after an assign. Uses the real stageUpdate() /
// withAdminAction() and the same writes as src/lib/applications.js moveApplication.
// Run against the Firestore emulator only — never production: npm run test:rules
import { readFileSync } from "fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { Timestamp, collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from "firebase/firestore";
import { movedByAdmin, withAdminAction } from "../../src/utils/adminAction.js";
import { stageUpdate } from "../../src/utils/applications.js";
import { applicationAssignUpdate, staleEmployerNames } from "../../src/utils/jobDraft.js";
import { seedConsents } from "./consentHelper.js";
import { firstShortlist } from "./shortlistHelper.js";

const ADMIN = "aaAdmin", BIZ = "aaBiz", OTHER = "aaOther", CAND = "aaCand";
const JOB = "aaJob", TINJOB = "aaTin", APP = `${JOB}_${CAND}`, TINAPP = `${TINJOB}_${CAND}`;
let testEnv;
const db = (uid, email) => testEnv.authenticatedContext(uid, { email: email || `${uid}@example.com` }).firestore();
const adminDb = () => db(ADMIN, "enayathsheik@gmail.com");
async function raw(...path) { let v; await testEnv.withSecurityRulesDisabled(async (c) => { v = (await getDoc(doc(c.firestore(), ...path))).data(); }); return v; }
const seed = (fn) => testEnv.withSecurityRulesDisabled((c) => fn(c.firestore()));

// What moveApplication sends (asAdmin or as the business).
function stageWrite(app, stage, byUid, asAdmin) {
  const planned = stageUpdate(app, stage, "employer", byUid, { note: "n" });
  const u = asAdmin ? withAdminAction(planned, byUid) : planned;
  return {
    ...u,
    stageHistory: u.stageHistory.map(e => ({ ...e, at: e.at instanceof Date ? Timestamp.fromDate(e.at) : e.at })),
    ...(u.contactUnlockedAt ? { contactUnlockedAt: serverTimestamp() } : {}),
    ...(asAdmin ? { actionAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  };
}
const adminShortlist = async (d, uid, n = 1, appId = APP, jobId = JOB) =>
  firstShortlist(d, appId, jobId, stageWrite(await raw("jobApplications", appId), "shortlisted", uid, true), n);

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: "tin-admin-applications",
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 },
  });
});
beforeEach(async () => {
  await testEnv.clearFirestore();
  await seed(async (d) => {
    for (const uid of [BIZ, OTHER, CAND]) await setDoc(doc(d, "users", uid), { name: uid, role: "consumer" });
    await setDoc(doc(d, "jobListings", JOB), { postedByUid: BIZ, jobTitle: "Masons", businessName: "HOM Test", status: "approved", jobStatus: "live" });
    await setDoc(doc(d, "jobListings", TINJOB), { postedByUid: null, ownerType: "tin_admin", postedByAdmin: true, businessName: "TIN Careers", status: "approved", jobStatus: "live" });
    for (const [id, jobId, businessName] of [[APP, JOB, "HOM Test"], [TINAPP, TINJOB, "TIN Careers"]]) {
      await setDoc(doc(d, "jobApplications", id), {
        jobId, applicantUid: CAND, stage: "submitted", hasCv: false, jobSnapshot: { title: "T", businessName },
        stageHistory: [{ stage: "submitted", by: "candidate", byUid: CAND, at: new Date("2026-12-01") }],
      });
      await setDoc(doc(d, "jobApplications", id, "private", "contact"), { applicantPhone: "9000000000" });
    }
  });
  await seedConsents(testEnv, [CAND]); // the candidate shares; BIZ has NOT done the employer screen
});
afterAll(async () => { await testEnv.clearFirestore(); await testEnv.cleanup(); });

describe("All Applications", () => {
  it("only the admin can list every application", async () => {
    expect((await assertSucceeds(getDocs(collection(adminDb(), "jobApplications")))).size).toBe(2);
    for (const d of [db(BIZ), db(CAND), db("fake", "enayathsheik@gmail.co"), testEnv.unauthenticatedContext().firestore()]) {
      await assertFails(getDocs(collection(d, "jobApplications")));
    }
  });
});

describe("admin changes a stage for the business", () => {
  it("an ordinary move records who did it; the business and the candidate see the new stage", async () => {
    await assertSucceeds(updateDoc(doc(adminDb(), "jobApplications", APP), stageWrite(await raw("jobApplications", APP), "review", ADMIN, true)));
    const a = await raw("jobApplications", APP);
    expect(a).toMatchObject({ stage: "review", actionByAdmin: true, actionByUid: ADMIN });
    expect(a.actionAt.toDate()).toBeInstanceOf(Date);
    expect(a.stageHistory).toHaveLength(2);
    expect(a.stageHistory[1]).toMatchObject({ stage: "review", by: "employer", byUid: ADMIN, actionByAdmin: true });
    for (const uid of [BIZ, CAND]) expect((await assertSucceeds(getDoc(doc(db(uid), "jobApplications", APP)))).data().stage).toBe("review");
  });

  it("a first shortlist takes a numbered slot, like the business's own", async () => {
    await assertSucceeds(adminShortlist(adminDb(), ADMIN));
    expect(await raw("jobApplications", APP)).toMatchObject({ stage: "shortlisted", shortlistSlot: 1, actionByAdmin: true });
    expect((await raw("jobListings", JOB, "shortlistSlots", "1")).appId).toBe(APP);
    expect((await raw("jobListings", JOB)).shortlistCount).toBe(1);
  });

  it("also on an unassigned TIN Careers job", async () => {
    await assertSucceeds(adminShortlist(adminDb(), ADMIN, 1, TINAPP, TINJOB));
  });

  it("the job's shortlist limit holds for the admin too", async () => {
    await seed(async (d) => {
      await setDoc(doc(d, "config", "pricing"), { betaMode: false, shortlistLimit: 1 });
      await setDoc(doc(d, "jobListings", JOB, "shortlistSlots", "1"), { appId: "x" });
      await updateDoc(doc(d, "jobListings", JOB), { shortlistCount: 1 });
    });
    await assertFails(adminShortlist(adminDb(), ADMIN, 2));
    expect((await raw("jobApplications", APP)).stage).toBe("submitted");
  });

  it("the record must be true: admin's own uid, server time", async () => {
    const good = stageWrite(await raw("jobApplications", APP), "review", ADMIN, true);
    for (const bad of [{ actionByUid: BIZ }, { actionAt: Timestamp.fromDate(new Date("2026-01-01")) }, { actionByAdmin: false }]) {
      await assertFails(updateDoc(doc(adminDb(), "jobApplications", APP), { ...good, ...bad }));
    }
  });

  it("the business carries on afterwards, but can't change the record", async () => {
    await updateDoc(doc(adminDb(), "jobApplications", APP), stageWrite(await raw("jobApplications", APP), "review", ADMIN, true));
    const app = await raw("jobApplications", APP);
    await assertFails(updateDoc(doc(db(BIZ), "jobApplications", APP), { ...stageWrite(app, "not_shortlisted", BIZ, false), actionByAdmin: false }));
    await assertSucceeds(updateDoc(doc(db(BIZ), "jobApplications", APP), stageWrite(app, "not_shortlisted", BIZ, false)));
    const after = await raw("jobApplications", APP);
    expect(after).toMatchObject({ actionByAdmin: true, actionByUid: ADMIN });
    expect(movedByAdmin(after)).toBe(false); // the current stage is the business's own move
  });
});

describe("nobody else can act as TIN admin", () => {
  it("not the business, another business, the candidate or a look-alike email", async () => {
    const app = await raw("jobApplications", APP);
    for (const [uid, email] of [[BIZ], [OTHER], [CAND], ["fake", "enayathsheik@gmail.co"]]) {
      await assertFails(updateDoc(doc(db(uid, email), "jobApplications", APP), stageWrite(app, "review", uid, true)));
      await assertFails(adminShortlist(db(uid, email), uid));
    }
  });
  it("a candidate can't apply with the admin fields filled in", async () => {
    const application = (extra) => ({
      jobId: JOB, applicantUid: OTHER, stage: "submitted", applicantStatus: "new", hasCv: false,
      stageHistory: [{ stage: "submitted", by: "candidate", byUid: OTHER }], createdAt: serverTimestamp(), ...extra,
    });
    for (const extra of [{ actionByAdmin: true }, { actionByUid: ADMIN }, { actionAt: serverTimestamp() }]) {
      await assertFails(setDoc(doc(db(OTHER), "jobApplications", `${JOB}_${OTHER}`), application(extra)));
    }
    await assertSucceeds(setDoc(doc(db(OTHER), "jobApplications", `${JOB}_${OTHER}`), application({})));
  });
});

describe("contact after an admin shortlist", () => {
  const contact = (uid) => getDoc(doc(db(uid), "jobApplications", APP, "private", "contact"));
  it("locked until the business has done the employer screen itself", async () => {
    await adminShortlist(adminDb(), ADMIN);
    await assertFails(contact(BIZ));
    await seedConsents(testEnv, [BIZ]);
    expect((await assertSucceeds(contact(BIZ))).data().applicantPhone).toBe("9000000000");
    await assertFails(contact(OTHER));
  });
  it("and only while the candidate shares their details", async () => {
    await seedConsents(testEnv, [BIZ]);
    await adminShortlist(adminDb(), ADMIN);
    await seed((d) => setDoc(doc(d, "consentState", CAND), { seeker: { boxes: { dataShare: false } } }));
    await assertFails(contact(BIZ));
  });
  it("applications the admin never touched work as before", async () => {
    await seed((d) => updateDoc(doc(d, "jobApplications", APP), { stage: "shortlisted", contactUnlockedAt: new Date() }));
    await assertSucceeds(contact(BIZ));
  });
});

describe("after an assign: applications still saying TIN Careers", () => {
  const names = { [TINAPP]: "HOM Test Store" };
  const fix = (d, stale) => {
    const b = writeBatch(d);
    for (const x of stale) b.update(doc(d, "jobApplications", x.id), applicationAssignUpdate(x.businessName));
    return b.commit();
  };
  it("a late application is found and gets the new name; nothing else on it changes", async () => {
    await seed((d) => updateDoc(doc(d, "jobListings", TINJOB), { postedByUid: BIZ, ownerType: "business", businessName: "HOM Test Store" }));
    const a = adminDb();
    const load = async (name) => (await getDocs(collection(a, name))).docs.map(x => ({ ...x.data(), id: x.id }));
    const stale = staleEmployerNames(await load("jobListings"), await load("jobApplications"));
    expect(Object.fromEntries(stale.map(x => [x.id, x.businessName]))).toEqual(names);
    const before = await raw("jobApplications", TINAPP);
    await assertSucceeds(fix(a, stale));
    expect(await raw("jobApplications", TINAPP)).toEqual({ ...before, jobSnapshot: { title: "T", businessName: "HOM Test Store" } });
    expect(staleEmployerNames(await load("jobListings"), await load("jobApplications"))).toEqual([]);
    const seen = await assertSucceeds(getDocs(query(collection(db(CAND), "jobApplications"), where("applicantUid", "==", CAND))));
    expect(seen.docs.map(x => x.data().jobSnapshot.businessName).sort()).toEqual(["HOM Test", "HOM Test Store"]);
  });
  it("only the admin can do it", async () => {
    for (const uid of [BIZ, CAND]) await assertFails(fix(db(uid), [{ id: TINAPP, businessName: "X" }]));
  });
});
