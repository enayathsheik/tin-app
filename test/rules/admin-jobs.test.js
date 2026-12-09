// Dec 2026 — TIN super admin full control over Jobs: posting for a business
// (step 2). Uses the real buildJobFields() / adminJobOwnerFields() and the
// same batch as src/lib/jobsPost.js createJobForBusiness.
// Run against the Firestore emulator only — never production: npm run test:rules
import { readFileSync } from "fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import {
  Timestamp, collection, doc, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from "firebase/firestore";
import { adminJobOwnerFields, buildJobFields, emptyDraft } from "../../src/utils/jobDraft.js";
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
      adminJob(ADMIN, BIZ_ACCOUNT, { ownerType: "tin_admin" }), // unassigned comes in step 3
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
