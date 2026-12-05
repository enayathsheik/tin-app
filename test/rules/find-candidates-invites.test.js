// Find candidates (Dec 2026): word search (searchTokens), expected pay on the
// card (shownPay), job invites and saved candidates.
// Firestore emulator only — never production:  npm run test:rules
import { readFileSync } from "fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import {
  collection, deleteDoc, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from "firebase/firestore";
import { emptyProfile, splitProfile } from "../../src/utils/jobProfile.js";

const ADMIN_EMAIL = "enayathsheik@gmail.com";
const EMP = "fcEmp", EMP2 = "fcEmp2", CAND = "fcCand", HIDDEN = "fcHidden", SEEKER = "fcSeeker";
const JOB = "fcJob", PAUSED = "fcPaused", OTHERJOB = "fcOther";
let testEnv;
const db = (uid, email) => testEnv.authenticatedContext(uid, { email: email || `${uid}@example.com` }).firestore();
const admin = () => db("fcAdmin", ADMIN_EMAIL);

const profile = (extra = {}) => ({ ...emptyProfile(), name: "Prakash", phone: "9000000000", lane: "skilled", trades: ["mason"], skills: "tiling, waterproofing", city: "Thane", visibility: "actively_looking", openToEmployers: true, expectedPay: "₹900 / day", ...extra });
const invite = (over = {}) => ({ employerUid: EMP, businessId: null, businessName: "Sharma Tiles", candidateUid: CAND, jobId: JOB, jobTitle: "Mason", status: "pending", createdAt: serverTimestamp(), ...over });
const inviteRef = (d, jobId = JOB, cand = CAND) => doc(d, "jobInvites", `${jobId}_${cand}`);

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: "tin-find-candidates",
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 },
  });
});
beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (c) => {
    const d = c.firestore();
    await setDoc(doc(d, "users", EMP), { name: "Ravi", role: "employer" });
    await setDoc(doc(d, "users", EMP2), { name: "Other", role: "employer" });
    await setDoc(doc(d, "users", SEEKER), { name: "S", role: "jobseeker" });
    await setDoc(doc(d, "jobProfiles", CAND), { ...splitProfile(profile()).pub, updatedAt: new Date() });
    await setDoc(doc(d, "jobProfiles", HIDDEN), { ...splitProfile(profile({ openToEmployers: false })).pub, updatedAt: new Date() });
    const job = (poster, extra = {}) => ({ postedByUid: poster, jobTitle: "Mason", status: "approved", jobStatus: "live", createdAt: new Date(), ...extra });
    await setDoc(doc(d, "jobListings", JOB), job(EMP));
    await setDoc(doc(d, "jobListings", PAUSED), job(EMP, { jobStatus: "paused" }));
    await setDoc(doc(d, "jobListings", OTHERJOB), job(EMP2));
  });
});
afterAll(async () => { await testEnv.clearFirestore(); await testEnv.cleanup(); });

describe("word search", () => {
  it("an employer searches one word, 20 at a time; job seekers can't", async () => {
    const q = (d) => query(collection(d, "jobProfiles"), where("searchable", "==", true), where("searchTokens", "array-contains", "tiling"), orderBy("updatedAt", "desc"), limit(20));
    await assertSucceeds(getDocs(q(db(EMP))));
    await assertFails(getDocs(q(db(SEEKER))));
  });
  it("the owner saves their words; more than 60 is refused", async () => {
    const noPay = splitProfile(profile()).pub; // pay hidden by default → no shownPay
    await assertSucceeds(setDoc(doc(db(CAND), "jobProfiles", CAND), noPay));
    await assertFails(setDoc(doc(db(CAND), "jobProfiles", CAND), { ...noPay, searchTokens: Array.from({ length: 61 }, (_, i) => `w${i}`) }));
    await assertFails(setDoc(doc(db(CAND), "jobProfiles", CAND), { ...noPay, searchTokens: "tiling" }));
  });
  it("the admin backfill may fill searchTokens, never the consent or the pay", async () => {
    await assertSucceeds(updateDoc(doc(admin(), "jobProfiles", CAND), { searchTokens: ["mason", "thane"] }));
    await assertFails(updateDoc(doc(admin(), "jobProfiles", CAND), { searchTokens: ["x"], openToEmployers: false }));
    await assertFails(updateDoc(doc(admin(), "jobProfiles", CAND), { shownPay: "₹1" }));
  });
});

describe("expected pay on the card (shownPay)", () => {
  const save = (d, pr) => {
    const { pub, priv } = splitProfile(pr);
    const b = writeBatch(d);
    b.set(doc(d, "jobProfiles", CAND), pub);
    b.set(doc(d, "jobProfilesPrivate", CAND), priv);
    return b.commit();
  };
  it("shown when the candidate shows pay, saved in one batch with the private doc", async () => {
    await assertSucceeds(save(db(CAND), profile({ showPayToEmployers: true })));
  });
  it("refused when pay is hidden, or when it isn't exactly the private value", async () => {
    const d = db(CAND);
    const { pub, priv } = splitProfile(profile({ showPayToEmployers: false }));
    const b = writeBatch(d);
    b.set(doc(d, "jobProfiles", CAND), { ...pub, shownPay: "₹900 / day" });
    b.set(doc(d, "jobProfilesPrivate", CAND), priv);
    await assertFails(b.commit());
    const { pub: p2, priv: v2 } = splitProfile(profile({ showPayToEmployers: true }));
    const b2 = writeBatch(d);
    b2.set(doc(d, "jobProfiles", CAND), { ...p2, shownPay: "₹5000 / day" });
    b2.set(doc(d, "jobProfilesPrivate", CAND), v2);
    await assertFails(b2.commit());
  });
  it("refused with no private doc behind it", async () => {
    const { pub } = splitProfile(profile({ showPayToEmployers: true }));
    await assertFails(setDoc(doc(db(CAND), "jobProfiles", CAND), pub));
  });
  it("hidden pay never reaches the public doc from the app's own split", async () => {
    const { pub } = splitProfile(profile({ showPayToEmployers: false }));
    if ("shownPay" in pub) throw new Error("shownPay leaked");
  });
});

describe("job invites", () => {
  it("the poster of a live job invites someone on search", async () => {
    await assertSucceeds(setDoc(inviteRef(db(EMP)), invite()));
  });
  it("not for someone hidden, not for a paused or someone else's job, not under another uid", async () => {
    await assertFails(setDoc(inviteRef(db(EMP), JOB, HIDDEN), invite({ candidateUid: HIDDEN })));
    await assertFails(setDoc(inviteRef(db(EMP), PAUSED), invite({ jobId: PAUSED })));
    await assertFails(setDoc(inviteRef(db(EMP), OTHERJOB), invite({ jobId: OTHERJOB })));
    await assertFails(setDoc(inviteRef(db(EMP2), OTHERJOB), invite({ jobId: OTHERJOB, employerUid: EMP })));
    await assertFails(setDoc(inviteRef(db(SEEKER)), invite({ employerUid: SEEKER })));
  });
  it("fixed shape: right id, pending, server time, own business only", async () => {
    const d = db(EMP);
    await assertFails(setDoc(doc(d, "jobInvites", "made-up"), invite()));
    await assertFails(setDoc(inviteRef(d), invite({ status: "applied" })));
    await assertFails(setDoc(inviteRef(d), invite({ createdAt: new Date(2020, 0, 1) })));
    await assertFails(setDoc(inviteRef(d), invite({ businessId: "someoneElsesStore" })));
    await assertFails(setDoc(inviteRef(d), invite({ extra: 1 })));
  });
  it("one invite per job per person — inviting again is refused", async () => {
    await setDoc(inviteRef(db(EMP)), invite());
    await assertFails(setDoc(inviteRef(db(EMP)), invite()));
  });
  it("that employer and that candidate read it; others can't; the admin reads all", async () => {
    await setDoc(inviteRef(db(EMP)), invite());
    await assertSucceeds(getDoc(inviteRef(db(EMP))));
    await assertSucceeds(getDoc(inviteRef(db(CAND))));
    await assertFails(getDoc(inviteRef(db(EMP2))));
    await assertSucceeds(getDocs(query(collection(db(CAND), "jobInvites"), where("candidateUid", "==", CAND))));
    await assertSucceeds(getDocs(query(collection(db(EMP), "jobInvites"), where("employerUid", "==", EMP))));
    await assertFails(getDocs(query(collection(db(EMP2), "jobInvites"), where("candidateUid", "==", CAND))));
    await assertSucceeds(getDocs(collection(admin(), "jobInvites")));
  });
  it("the candidate answers once: applied or not interested; nothing else changes", async () => {
    await setDoc(inviteRef(db(EMP)), invite());
    await assertFails(updateDoc(inviteRef(db(CAND)), { status: "maybe", respondedAt: serverTimestamp() }));
    await assertFails(updateDoc(inviteRef(db(CAND)), { status: "applied", respondedAt: serverTimestamp(), jobTitle: "CEO" }));
    await assertFails(updateDoc(inviteRef(db(EMP)), { status: "applied", respondedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(inviteRef(db(CAND)), { status: "not_interested", respondedAt: serverTimestamp() }));
    await assertFails(updateDoc(inviteRef(db(CAND)), { status: "applied", respondedAt: serverTimestamp() }));
    await assertFails(deleteDoc(inviteRef(db(CAND))));
  });
});

describe("saved candidates", () => {
  const ref = (d, owner = EMP, cand = CAND) => doc(d, "users", owner, "savedCandidates", cand);
  it("the owner saves, reads and removes; nobody else can", async () => {
    await assertSucceeds(setDoc(ref(db(EMP)), { candidateUid: CAND, savedAt: serverTimestamp() }));
    await assertSucceeds(getDocs(collection(db(EMP), "users", EMP, "savedCandidates")));
    await assertFails(getDocs(collection(db(EMP2), "users", EMP, "savedCandidates")));
    await assertFails(setDoc(ref(db(EMP2), EMP, HIDDEN), { candidateUid: HIDDEN, savedAt: serverTimestamp() }));
    await assertSucceeds(deleteDoc(ref(db(EMP))));
  });
  it("fixed shape", async () => {
    await assertFails(setDoc(ref(db(EMP)), { candidateUid: "someoneElse", savedAt: serverTimestamp() }));
    await assertFails(setDoc(ref(db(EMP)), { candidateUid: CAND, savedAt: serverTimestamp(), note: "x" }));
    await assertFails(setDoc(ref(db(EMP), EMP, EMP), { candidateUid: EMP, savedAt: serverTimestamp() }));
  });
});
