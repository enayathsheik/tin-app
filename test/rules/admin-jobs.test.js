// Dec 2026 — TIN super admin full control over Jobs: posting for a business
// (step 2) and unassigned TIN Careers jobs + assign (step 3). Uses the real buildJobFields() / adminJobOwnerFields() and the
// same batch as src/lib/jobsPost.js createJobForBusiness.
// Run against the Firestore emulator only — never production: npm run test:rules
import { readFileSync } from "fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import {
  Timestamp, collection, doc, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from "firebase/firestore";
import { adminJobOwnerFields, applicationAssignUpdate, assignmentUpdate, buildJobFields, emptyDraft, unassignedJobFields } from "../../src/utils/jobDraft.js";
import { ENTITLEMENT_DAYS, entitlementDoc, entitlementId, feeInForce, pricingFrom, validUntilFrom } from "../../src/utils/pricing.js";

const ADMIN_EMAIL = "enayathsheik@gmail.com";
const ADMIN = "ajAdmin", BIZ = "ajBiz", OTHER = "ajOther", CAND = "ajCand";
let testEnv;
const db = (uid, email) => testEnv.authenticatedContext(uid, { email: email || `${uid}@example.com` }).firestore();
const adminDb = () => db(ADMIN, ADMIN_EMAIL);
const publicDb = () => testEnv.unauthenticatedContext().firestore();

const draft = () => ({
  ...emptyDraft({}),
  business: { name: "HOM Test Co", industry: "retail_distribution", city: "Mumbai" },
  lane: "professional", title: "TEST – do not apply", headcount: "1",
  functions: ["sales_bd"], workTypes: ["full_time"], city: "Mumbai", duties: "Visit dealers",
  pay: { period: "month", min: "22000", max: "28000", display: "show_range", incentives: "" },
  contactPhone: "9800000000", notAgencyDeclaration: true,
});
const BIZ_ACCOUNT = { uid: BIZ, name: "Biz Owner", verificationStatus: "verified", storeId: "ajStore" };

// Exactly what createJobForBusiness writes.
function adminJob(adminUid = ADMIN, target = BIZ_ACCOUNT, extra = {}) {
  return {
    ...buildJobFields(draft(), { storeId: target.storeId || null }),
    ...adminJobOwnerFields(target, adminUid),
    status: "approved", jobStatus: "live",
    postedByAdminAt: serverTimestamp(), createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    ...extra,
  };
}
function postForBusiness(d, id, data, entUid = BIZ) {
  const b = writeBatch(d);
  b.set(doc(d, "jobListings", id), data);
  b.set(doc(d, "entitlements", entitlementId("job_post", id)), {
    ...entitlementDoc("job_post", entUid, id, feeInForce(pricingFrom(null), "jobPostFee")),
    grantedAt: serverTimestamp(), validDays: ENTITLEMENT_DAYS, validUntil: Timestamp.fromDate(validUntilFrom(new Date())),
  });
  return b.commit();
}

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: "tin-admin-jobs",
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 },
  });
});
beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (c) => {
    const d = c.firestore();
    await setDoc(doc(d, "users", BIZ), { name: "Biz Owner", role: "retailer", verificationStatus: "verified", storeId: "ajStore" });
    await setDoc(doc(d, "users", OTHER), { name: "Other Biz", role: "retailer", verificationStatus: "verified", storeId: "ajStore2" });
    await setDoc(doc(d, "users", CAND), { name: "Cand", role: "jobseeker" });
  });
});
afterAll(async () => { await testEnv.clearFirestore(); await testEnv.cleanup(); });

describe("admin posts a job for a business", () => {
  it("the admin can post it, with the business's free-post entitlement", async () => {
    await assertSucceeds(postForBusiness(adminDb(), "j1", adminJob()));
  });

  it("the business sees it in its Employer Desk query and can read it", async () => {
    await postForBusiness(adminDb(), "j1", adminJob());
    const snap = await assertSucceeds(getDocs(query(collection(db(BIZ), "jobListings"), where("postedByUid", "==", BIZ), orderBy("createdAt", "desc"))));
    expect(snap.docs.map(x => x.id)).toEqual(["j1"]);
    expect(snap.docs[0].data()).toMatchObject({ postedByAdmin: true, postedByAdminUid: ADMIN, ownerType: "business", postedByType: "verified_business" });
  });

  it("the business manages it like its own: edit, pause, reopen", async () => {
    await postForBusiness(adminDb(), "j1", adminJob());
    const ref = doc(db(BIZ), "jobListings", "j1");
    await assertSucceeds(updateDoc(ref, { jobTitle: "Sales lead", updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(ref, { jobStatus: "paused", updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(ref, { jobStatus: "live", updatedAt: serverTimestamp() }));
  });

  it("the business can't remove or fake the admin fields", async () => {
    await postForBusiness(adminDb(), "j1", adminJob());
    const ref = doc(db(BIZ), "jobListings", "j1");
    for (const change of [{ postedByAdmin: false }, { postedByAdminUid: BIZ }, { ownerType: "tin_admin" }, { postedByUid: OTHER }]) {
      await assertFails(updateDoc(ref, change));
    }
  });

  it("another business can't edit it; the public can read it (live)", async () => {
    await postForBusiness(adminDb(), "j1", adminJob());
    await assertFails(updateDoc(doc(db(OTHER), "jobListings", "j1"), { jobTitle: "Mine now" }));
    await assertFails(updateDoc(doc(db(OTHER), "jobListings", "j1"), { jobStatus: "closed" }));
    expect((await assertSucceeds(getDoc(doc(publicDb(), "jobListings", "j1")))).exists()).toBe(true);
  });

  it("a candidate can apply to it", async () => {
    await postForBusiness(adminDb(), "j1", adminJob());
    const c = db(CAND);
    await assertSucceeds(setDoc(doc(c, "jobApplications", `j1_${CAND}`), {
      jobId: "j1", applicantUid: CAND, stage: "submitted", applicantStatus: "new", hasCv: false,
      stageHistory: [{ stage: "submitted", by: "candidate", byUid: CAND }], createdAt: serverTimestamp(),
    }));
  });

  it("the admin's create must have the right shape", async () => {
    const bad = [
      adminJob(ADMIN, BIZ_ACCOUNT, { postedByAdmin: false }),
      adminJob(ADMIN, BIZ_ACCOUNT, { postedByAdminUid: "someoneElse" }),
      adminJob(ADMIN, BIZ_ACCOUNT, { postedByAdminAt: Timestamp.fromDate(new Date("2026-01-01")) }),
      adminJob(ADMIN, BIZ_ACCOUNT, { ownerType: "tin_admin" }), // unassigned must have no owner
      adminJob(ADMIN, { ...BIZ_ACCOUNT, uid: "ajNobody" }), // no such account
      adminJob(ADMIN, BIZ_ACCOUNT, { storeId: "ajStore2" }), // not this business's store
      adminJob(ADMIN, { ...BIZ_ACCOUNT, uid: CAND, storeId: null }), // CAND isn't verified…
      adminJob(ADMIN, BIZ_ACCOUNT, { status: "pending" }),
      adminJob(ADMIN, BIZ_ACCOUNT, { jobStatus: "paused" }),
      adminJob(ADMIN, BIZ_ACCOUNT, { shortlistCount: 3 }),
      adminJob(ADMIN, BIZ_ACCOUNT, { assignmentHistory: [] }),
      adminJob(ADMIN, BIZ_ACCOUNT, { pay: { period: "month", min: null, max: null, display: "negotiable" } }),
    ];
    for (const [i, data] of bad.entries()) await assertFails(setDoc(doc(adminDb(), "jobListings", `bad${i}`), data));
    // …but posting for an unverified account as "individual" is fine.
    await assertSucceeds(setDoc(doc(adminDb(), "jobListings", "ok"), adminJob(ADMIN, { uid: CAND, name: "Cand" })));
  });
});

describe("nobody else can post as TIN Admin", () => {
  it("a business can't post for another account, even with the admin fields", async () => {
    await assertFails(setDoc(doc(db(OTHER), "jobListings", "x1"), adminJob(OTHER)));
  });

  it("a business's own post can't carry the admin fields", async () => {
    const own = {
      ...buildJobFields(draft()), postedByUid: OTHER, postedByName: "Other", postedByType: "individual",
      status: "approved", jobStatus: "live", createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    };
    await assertSucceeds(setDoc(doc(db(OTHER), "jobListings", "own"), own));
    for (const extra of [{ postedByAdmin: true }, { postedByAdminUid: ADMIN }, { ownerType: "business" }, { assignmentHistory: [] }]) {
      await assertFails(setDoc(doc(db(OTHER), "jobListings", `own_${Object.keys(extra)[0]}`), { ...own, ...extra }));
    }
  });

  it("a look-alike admin email gets nothing", async () => {
    await assertFails(setDoc(doc(db("fake", "enayathsheik@gmail.co"), "jobListings", "x2"), adminJob("fake")));
  });
});

// ── Step 3: unassigned TIN Careers jobs, and assigning them ──────────────
// Exactly what createUnassignedJob writes.
function tinJob(mode, extra = {}) {
  return {
    ...buildJobFields({ ...draft(), business: { ...draft().business, name: "TIN Careers" } }),
    ...unassignedJobFields(ADMIN, mode),
    postedByAdminAt: serverTimestamp(), createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    ...extra,
  };
}
const apply = (d, uid, jobId) => setDoc(doc(d, "jobApplications", `${jobId}_${uid}`), {
  jobId, applicantUid: uid, stage: "submitted", applicantStatus: "new", hasCv: false,
  jobSnapshot: { title: "TEST – do not apply", businessName: "TIN Careers", city: "Mumbai" },
  stageHistory: [{ stage: "submitted", by: "candidate", byUid: uid }], createdAt: serverTimestamp(),
});
// Exactly the batch lib/jobsAdmin.js assignJob commits.
async function assign(d, jobId, appIds, target = BIZ_ACCOUNT, businessName = "HOM Test Store") {
  const before = await raw(["jobListings", jobId]);
  const b = writeBatch(d);
  b.update(doc(d, "jobListings", jobId), {
    ...assignmentUpdate(before, target, { businessName, storeId: target.storeId || null, adminUid: ADMIN, at: Timestamp.fromDate(new Date()) }),
    updatedAt: serverTimestamp(),
  });
  for (const id of appIds) b.update(doc(d, "jobApplications", id), applicationAssignUpdate(businessName));
  b.set(doc(d, "entitlements", entitlementId("job_post", jobId)), {
    ...entitlementDoc("job_post", target.uid, jobId, feeInForce(pricingFrom(null), "jobPostFee")),
    grantedAt: serverTimestamp(), validDays: ENTITLEMENT_DAYS, validUntil: Timestamp.fromDate(validUntilFrom(new Date())),
  });
  return b.commit();
}
// withSecurityRulesDisabled resolves to nothing, so the value is passed out by hand.
async function raw(path) { let v; await testEnv.withSecurityRulesDisabled(async (c) => { v = (await getDoc(doc(c.firestore(), ...path))).data(); }); return v; }

describe("unassigned job (no business yet)", () => {
  it("the admin can post it live as TIN Careers, or as a draft", async () => {
    await assertSucceeds(setDoc(doc(adminDb(), "jobListings", "u1"), tinJob("live")));
    await assertSucceeds(setDoc(doc(adminDb(), "jobListings", "u2"), tinJob("draft")));
  });

  it("a draft is hidden: the public, candidates and businesses can't read it; the admin can", async () => {
    await setDoc(doc(adminDb(), "jobListings", "u2"), tinJob("draft"));
    for (const d of [publicDb(), db(CAND), db(BIZ)]) await assertFails(getDoc(doc(d, "jobListings", "u2")));
    await assertSucceeds(getDoc(doc(adminDb(), "jobListings", "u2")));
    // …nor show up in the public feed query.
    const feed = await assertSucceeds(getDocs(query(collection(publicDb(), "jobListings"), where("status", "==", "approved"), where("jobStatus", "==", "live"))));
    expect(feed.docs.map(x => x.id)).toEqual([]);
  });

  it("nobody can apply to a draft; anyone can apply to the live TIN Careers job", async () => {
    await setDoc(doc(adminDb(), "jobListings", "u1"), tinJob("live"));
    await setDoc(doc(adminDb(), "jobListings", "u2"), tinJob("draft"));
    await assertFails(apply(db(CAND), CAND, "u2"));
    await assertSucceeds(apply(db(CAND), CAND, "u1"));
    expect((await assertSucceeds(getDoc(doc(publicDb(), "jobListings", "u1")))).data().businessName).toBe("TIN Careers");
  });

  it("only the super admin can edit it — no business, no candidate", async () => {
    await setDoc(doc(adminDb(), "jobListings", "u1"), tinJob("live"));
    for (const d of [db(BIZ), db(OTHER), db(CAND)]) {
      await assertFails(updateDoc(doc(d, "jobListings", "u1"), { jobTitle: "Mine" }));
      await assertFails(updateDoc(doc(d, "jobListings", "u1"), { jobStatus: "closed" }));
      await assertFails(updateDoc(doc(d, "jobListings", "u1"), { postedByUid: BIZ, ownerType: "business" })); // self-assign
    }
    await assertSucceeds(updateDoc(doc(adminDb(), "jobListings", "u1"), { jobStatus: "paused" }));
  });

  it("the admin's unassigned create must have the right shape", async () => {
    const bad = [
      tinJob("live", { postedByUid: BIZ }),
      tinJob("live", { storeId: "ajStore" }),
      tinJob("live", { status: "draft" }), // half draft
      tinJob("draft", { jobStatus: "live" }),
      tinJob("live", { status: "pending" }),
      tinJob("live", { postedByAdmin: false }),
      tinJob("live", { postedByAdminUid: BIZ }),
      tinJob("live", { assignmentHistory: [] }),
    ];
    for (const [i, data] of bad.entries()) await assertFails(setDoc(doc(adminDb(), "jobListings", `ubad${i}`), data));
    const { postedByUid, ...noOwnerKey } = tinJob("live"); // postedByUid must be there, as null
    expect(postedByUid).toBeNull();
    await assertFails(setDoc(doc(adminDb(), "jobListings", "ubadKey"), noOwnerKey));
    await assertFails(setDoc(doc(db(BIZ), "jobListings", "ubiz"), tinJob("live")));
    await assertFails(setDoc(doc(db(BIZ), "jobListings", "ubiz2"), { ...tinJob("live"), postedByAdminUid: BIZ }));
  });

  it("the admin can make a draft live", async () => {
    await setDoc(doc(adminDb(), "jobListings", "u2"), tinJob("draft"));
    await assertSucceeds(updateDoc(doc(adminDb(), "jobListings", "u2"), { status: "approved", jobStatus: "live", updatedAt: serverTimestamp() }));
    await assertSucceeds(getDoc(doc(publicDb(), "jobListings", "u2")));
  });
});

describe("assign to business", () => {
  it("moves the job and all its applications together; the business then manages them", async () => {
    await setDoc(doc(adminDb(), "jobListings", "u1"), tinJob("live"));
    await apply(db(CAND), CAND, "u1");
    await testEnv.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), "users", "ajCand2"), { name: "C2" }); });
    await apply(db("ajCand2"), "ajCand2", "u1");
    // Before: the business can't see the applications.
    await assertFails(getDoc(doc(db(BIZ), "jobApplications", `u1_${CAND}`)));

    await assertSucceeds(assign(adminDb(), "u1", [`u1_${CAND}`, "u1_ajCand2"]));

    const job = await raw(["jobListings", "u1"]);
    expect(job).toMatchObject({ postedByUid: BIZ, ownerType: "business", businessName: "HOM Test Store", storeId: "ajStore", postedByAdmin: true, status: "approved", jobStatus: "live" });
    expect(job.assignmentHistory).toHaveLength(1);
    expect(job.assignmentHistory[0]).toMatchObject({ from: null, to: BIZ, byUid: ADMIN });
    for (const id of [`u1_${CAND}`, "u1_ajCand2"]) expect((await raw(["jobApplications", id])).jobSnapshot.businessName).toBe("HOM Test Store");
    expect((await raw(["entitlements", "job_post_u1"])).uid).toBe(BIZ);

    // After: in their Employer Desk, with its applications, and editable by them.
    const desk = await assertSucceeds(getDocs(query(collection(db(BIZ), "jobListings"), where("postedByUid", "==", BIZ), orderBy("createdAt", "desc"))));
    expect(desk.docs.map(x => x.id)).toEqual(["u1"]);
    const apps = await assertSucceeds(getDocs(query(collection(db(BIZ), "jobApplications"), where("jobId", "==", "u1"))));
    expect(apps.size).toBe(2);
    await assertSucceeds(updateDoc(doc(db(BIZ), "jobListings", "u1"), { jobTitle: "Sales lead", updatedAt: serverTimestamp() }));
    // Another business still can't touch it.
    await assertFails(updateDoc(doc(db(OTHER), "jobListings", "u1"), { jobTitle: "Mine" }));
  });

  it("a draft stays a draft after assigning; the business can see it but the public can't", async () => {
    await setDoc(doc(adminDb(), "jobListings", "u2"), tinJob("draft"));
    await assertSucceeds(assign(adminDb(), "u2", []));
    expect(await raw(["jobListings", "u2"])).toMatchObject({ status: "draft", jobStatus: "draft", postedByUid: BIZ });
    await assertSucceeds(getDoc(doc(db(BIZ), "jobListings", "u2")));
    await assertFails(getDoc(doc(publicDb(), "jobListings", "u2")));
  });

  it("all or nothing: if one write fails, the job and applications stay as they were", async () => {
    await setDoc(doc(adminDb(), "jobListings", "u1"), tinJob("live"));
    await apply(db(CAND), CAND, "u1");
    // One application id that doesn't exist → update fails → whole batch fails.
    await expect(assign(adminDb(), "u1", [`u1_${CAND}`, "u1_missing"])).rejects.toThrow();
    expect(await raw(["jobListings", "u1"])).toMatchObject({ postedByUid: null, ownerType: "tin_admin", businessName: "TIN Careers" });
    expect((await raw(["jobApplications", `u1_${CAND}`])).jobSnapshot.businessName).toBe("TIN Careers");
    expect(await raw(["entitlements", "job_post_u1"])).toBeUndefined();
  });

  it("nobody but the super admin can assign", async () => {
    await setDoc(doc(adminDb(), "jobListings", "u1"), tinJob("live"));
    await apply(db(CAND), CAND, "u1");
    for (const d of [db(BIZ), db(CAND), db("fake", "enayathsheik@gmail.co")]) await assertFails(assign(d, "u1", [`u1_${CAND}`]));
  });
});
