// Data-sharing consent (Dec 2026): append-only consent records, the
// current-state doc the rules read, the unlock gate on a shortlisted
// candidate's contact (candidate data consent + employer consent), the
// contact-open log, and deletion requests.
// Run against the Firestore emulator only — never production:
//   npm run test:rules
import { readFileSync } from "fs";
import { beforeAll, beforeEach, afterAll, describe, it } from "vitest";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc, writeBatch } from "firebase/firestore";
import { stageUpdate } from "../../src/utils/applications.js";
import { CURRENT_TERMS_VERSION, emptyBoxes } from "../../src/data/consent.js";
import { firstShortlist } from "./shortlistHelper.js";

const PROJECT_ID = "consent-test";
const ADMIN_EMAIL = "enayathsheik@gmail.com";
const JOB = "jobA", CAND = "cand", EMP = "emp", OTHER = "other";
const APP = `${JOB}_${CAND}`;
let testEnv;

const as = (uid, email) => testEnv.authenticatedContext(uid, email ? { email } : {}).firestore();
const contactRef = (db) => doc(db, "jobApplications", APP, "private", "contact");
const SEEKER_ALL = { terms: true, dataShare: true, address: false, salary: true, alerts: false, adult: true };
const EMP_ALL = { terms: true, shareRecruiter: true, undertaking: true, genuine: true, authorised: true };

// What src/lib/consent.js saveConsent() writes.
function consentBatch(db, uid, kind, boxes, { recOverride = {}, entryOverride = {}, withState = true } = {}) {
  const rec = doc(collection(db, "consents"));
  const batch = writeBatch(db);
  batch.set(rec, {
    uid, role: kind === "employer" ? "employer" : "jobseeker",
    ...(kind === "employer" ? { businessId: null, businessName: "Sharma Tiles" } : {}),
    boxes, termsVersion: CURRENT_TERMS_VERSION, language: "en", source: "screen", createdAt: serverTimestamp(),
    ...recOverride,
  });
  if (withState) {
    batch.set(doc(db, "consentState", uid), {
      [kind]: { boxes, termsVersion: CURRENT_TERMS_VERSION, recordId: rec.id, at: serverTimestamp(), ...entryOverride },
      updatedAt: serverTimestamp(),
    }, { merge: true });
  }
  return { batch, rec };
}
const consent = (uid, kind, boxes) => consentBatch(as(uid), uid, kind, boxes).batch.commit();

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, "jobListings", JOB), { postedByUid: EMP, jobTitle: "Masons", status: "approved", jobStatus: "live", createdAt: new Date() });
    await setDoc(doc(db, "jobApplications", APP), {
      jobId: JOB, applicantUid: CAND, applicantName: "Prakash", stage: "submitted",
      stageHistory: [{ stage: "submitted", at: new Date(), by: "candidate", byUid: CAND }], applicantStatus: "new",
    });
    await setDoc(contactRef(db), { applicantPhone: "9769031000", applicantEmail: "p@example.com", createdAt: new Date() });
  });
});

afterAll(async () => { await testEnv.cleanup(); });

const shortlist = async (db = as(EMP)) => {
  let app;
  await testEnv.withSecurityRulesDisabled(async c => { app = (await getDoc(doc(c.firestore(), "jobApplications", APP))).data(); });
  const u = stageUpdate(app, "shortlisted", "employer", EMP, { at: new Date() });
  return firstShortlist(db, APP, JOB, { ...u, contactUnlockedAt: serverTimestamp() }, 1);
};

describe("consent records", () => {
  it("a user records their own consent with the current state", async () => {
    await assertSucceeds(consent(CAND, "seeker", SEEKER_ALL));
    await assertSucceeds(consent(EMP, "employer", EMP_ALL));
  });
  it("a withdrawal (data box off) is just another record", async () => {
    await consent(CAND, "seeker", SEEKER_ALL);
    await assertSucceeds(consent(CAND, "seeker", { ...SEEKER_ALL, dataShare: false }));
  });
  it("no record for someone else, unknown boxes, a fake version or a back-dated time", async () => {
    const db = as(CAND);
    await assertFails(consentBatch(db, OTHER, "seeker", SEEKER_ALL).batch.commit());
    await assertFails(consentBatch(db, CAND, "seeker", { ...SEEKER_ALL, extra: true }).batch.commit());
    await assertFails(consentBatch(db, CAND, "seeker", { ...SEEKER_ALL, dataShare: "yes" }).batch.commit());
    await assertFails(consentBatch(db, CAND, "seeker", emptyBoxes("employer")).batch.commit());
    await assertFails(consentBatch(db, CAND, "seeker", SEEKER_ALL, { recOverride: { termsVersion: 99 }, entryOverride: { termsVersion: 99 } }).batch.commit());
    await assertFails(consentBatch(db, CAND, "seeker", SEEKER_ALL, { recOverride: { createdAt: new Date(2020, 0, 1) } }).batch.commit());
    await assertFails(consentBatch(db, CAND, "seeker", SEEKER_ALL, { recOverride: { language: "fr" } }).batch.commit());
  });
  it("records can never be changed or deleted — not even by the admin", async () => {
    const { batch, rec } = consentBatch(as(CAND), CAND, "seeker", SEEKER_ALL);
    await batch.commit();
    await assertFails(updateDoc(doc(as(CAND), "consents", rec.id), { boxes: { ...SEEKER_ALL, dataShare: false } }));
    await assertFails(deleteDoc(doc(as(CAND), "consents", rec.id)));
    await assertFails(updateDoc(doc(as("admin", ADMIN_EMAIL), "consents", rec.id), { language: "hi" }));
    await assertFails(deleteDoc(doc(as("admin", ADMIN_EMAIL), "consents", rec.id)));
  });
  it("own records readable; others' only by the admin", async () => {
    const { batch, rec } = consentBatch(as(CAND), CAND, "seeker", SEEKER_ALL);
    await batch.commit();
    await assertSucceeds(getDoc(doc(as(CAND), "consents", rec.id)));
    await assertFails(getDoc(doc(as(EMP), "consents", rec.id)));
    await assertSucceeds(getDocs(collection(as("admin", ADMIN_EMAIL), "consents")));
    await assertFails(getDoc(doc(as(EMP), "consentState", CAND)));
  });
});

describe("consent state can't drift from the records", () => {
  it("state alone (no record in the same batch) is refused", async () => {
    const db = as(CAND);
    await assertFails(setDoc(doc(db, "consentState", CAND), {
      seeker: { boxes: SEEKER_ALL, termsVersion: CURRENT_TERMS_VERSION, recordId: "made-up", at: serverTimestamp() }, updatedAt: serverTimestamp(),
    }));
  });
  it("state must carry the same boxes as its record", async () => {
    await assertFails(consentBatch(as(CAND), CAND, "seeker", { ...SEEKER_ALL, dataShare: false }, { entryOverride: { boxes: SEEKER_ALL } }).batch.commit());
  });
  it("state can't point at an older record", async () => {
    const first = consentBatch(as(CAND), CAND, "seeker", SEEKER_ALL);
    await first.batch.commit();
    await consent(CAND, "seeker", { ...SEEKER_ALL, dataShare: false });
    await assertFails(setDoc(doc(as(CAND), "consentState", CAND), {
      seeker: { boxes: SEEKER_ALL, termsVersion: CURRENT_TERMS_VERSION, recordId: first.rec.id, at: serverTimestamp() }, updatedAt: serverTimestamp(),
    }, { merge: true }));
  });
  it("nobody writes another user's state", async () => {
    await assertFails(consentBatch(as(EMP), CAND, "seeker", SEEKER_ALL).batch.commit());
  });
});

describe("unlock gate", () => {
  it("employer without consent can't shortlist (first unlock)", async () => {
    await consent(CAND, "seeker", SEEKER_ALL);
    await assertFails(shortlist());
  });
  it("employer with only some boxes ticked still can't", async () => {
    await consent(CAND, "seeker", SEEKER_ALL);
    await consent(EMP, "employer", { ...EMP_ALL, genuine: false });
    await assertFails(shortlist());
  });
  it("consented employer + consenting candidate → contact readable", async () => {
    await consent(CAND, "seeker", SEEKER_ALL);
    await consent(EMP, "employer", EMP_ALL);
    await assertSucceeds(shortlist());
    await assertSucceeds(getDoc(contactRef(as(EMP))));
  });
  it("shortlisted, but the candidate never consented → hidden", async () => {
    await consent(EMP, "employer", EMP_ALL);
    await assertSucceeds(shortlist());
    await assertFails(getDoc(contactRef(as(EMP))));
  });
  it("candidate turns data sharing off → hidden at once; on again → visible", async () => {
    await consent(CAND, "seeker", SEEKER_ALL);
    await consent(EMP, "employer", EMP_ALL);
    await shortlist();
    await consent(CAND, "seeker", { ...SEEKER_ALL, dataShare: false });
    await assertFails(getDoc(contactRef(as(EMP))));
    await consent(CAND, "seeker", SEEKER_ALL);
    await assertSucceeds(getDoc(contactRef(as(EMP))));
  });
  it("not shortlisted → hidden even with both consents", async () => {
    await consent(CAND, "seeker", SEEKER_ALL);
    await consent(EMP, "employer", EMP_ALL);
    await assertFails(getDoc(contactRef(as(EMP))));
  });
  it("the candidate and the admin still read it", async () => {
    await assertSucceeds(getDoc(contactRef(as(CAND))));
    await assertSucceeds(getDoc(contactRef(as("admin", ADMIN_EMAIL))));
  });
});

describe("contact-open log", () => {
  const log = (db, over = {}) => setDoc(doc(collection(db, "contactUnlocks")), {
    employerUid: EMP, businessId: null, candidateUid: CAND, jobId: JOB, createdAt: serverTimestamp(), ...over,
  });
  it("the job's poster logs an open; admin reads; nobody else reads", async () => {
    await assertSucceeds(log(as(EMP)));
    await assertSucceeds(getDocs(collection(as("admin", ADMIN_EMAIL), "contactUnlocks")));
    await assertFails(getDocs(collection(as(EMP), "contactUnlocks")));
    await assertFails(getDocs(collection(as(CAND), "contactUnlocks")));
  });
  it("can't log for someone else's job or under another uid", async () => {
    await assertFails(log(as(OTHER), { employerUid: OTHER }));
    await assertFails(log(as(OTHER)));
    await assertFails(log(as(EMP), { candidateUid: "nobody" }));
  });
  it("entries can't be changed or deleted", async () => {
    const ref = doc(collection(as(EMP), "contactUnlocks"));
    await setDoc(ref, { employerUid: EMP, businessId: null, candidateUid: CAND, jobId: JOB, createdAt: serverTimestamp() });
    await assertFails(updateDoc(ref, { jobId: "x" }));
    await assertFails(deleteDoc(doc(as("admin", ADMIN_EMAIL), "contactUnlocks", ref.id)));
  });
});

describe("delete-account requests", () => {
  it("own request only; admin reads and closes it", async () => {
    await assertSucceeds(setDoc(doc(as(CAND), "deletionRequests", CAND), { uid: CAND, status: "pending", createdAt: serverTimestamp() }));
    await assertFails(setDoc(doc(as(CAND), "deletionRequests", OTHER), { uid: OTHER, status: "pending", createdAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as(CAND), "deletionRequests", CAND), { status: "done" }));
    await assertSucceeds(updateDoc(doc(as("admin", ADMIN_EMAIL), "deletionRequests", CAND), { status: "done" }));
  });
});
