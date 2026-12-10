// Dec 2026 — private history of super admin actions on a job:
// jobListings/{id}/private/adminLog (+ /history). Same batch as
// src/lib/jobLog.js setJobStatusAsAdmin.
// Run against the Firestore emulator only — never production: npm run test:rules
import { readFileSync } from "fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { Timestamp, collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, updateDoc, writeBatch } from "firebase/firestore";
import { JOB_LOG_ACTIONS } from "../../src/utils/jobLog.js";

const ADMIN = "jlAdmin", BIZ = "jlBiz", CAND = "jlCand", JOB = "jlJob";
const LOG = ["jobListings", JOB, "private", "adminLog"];
let testEnv;
const db = (uid, email) => testEnv.authenticatedContext(uid, { email: email || `${uid}@example.com` }).firestore();
const adminDb = () => db(ADMIN, "enayathsheik@gmail.com");
const others = () => [db(BIZ), db(CAND), db("fake", "enayathsheik@gmail.co"), testEnv.unauthenticatedContext().firestore()];
const job = async () => (await getDoc(doc(adminDb(), "jobListings", JOB))).data();
const history = (d) => getDocs(query(collection(doc(d, ...LOG), "history"), orderBy("at", "desc"), limit(100)));

function act(d, { uid = ADMIN, jobStatus = "paused", log = {}, entry = {}, skipLog = false, id = null } = {}) {
  const b = writeBatch(d);
  b.update(doc(d, "jobListings", JOB), { jobStatus, updatedAt: serverTimestamp() });
  if (!skipLog) b.set(doc(d, ...LOG), { lastAdminActionBy: uid, lastAdminActionAt: serverTimestamp(), ...log });
  const h = collection(doc(d, ...LOG), "history");
  b.set(id ? doc(h, id) : doc(h), { action: "paused", detail: "", byUid: uid, at: serverTimestamp(), ...entry });
  return b.commit();
}

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: "tin-admin-job-log",
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 },
  });
});
beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (c) => {
    await setDoc(doc(c.firestore(), "jobListings", JOB), { postedByUid: BIZ, jobTitle: "T", status: "approved", jobStatus: "live" });
  });
});
afterAll(async () => { await testEnv.clearFirestore(); await testEnv.cleanup(); });

describe("the admin's actions are recorded", () => {
  it("every action, with the job change, newest first; nothing lands on the public job", async () => {
    for (const action of Object.keys(JOB_LOG_ACTIONS)) await assertSucceeds(act(adminDb(), { entry: { action, detail: "city, pay" } }));
    const rows = (await assertSucceeds(history(adminDb()))).docs.map(x => x.data());
    expect(rows.map(x => x.action)).toEqual(Object.keys(JOB_LOG_ACTIONS).reverse());
    expect(rows[0]).toMatchObject({ byUid: ADMIN, detail: "city, pay" });
    const last = (await getDoc(doc(adminDb(), ...LOG))).data();
    expect(last.lastAdminActionBy).toBe(ADMIN);
    expect(last.lastAdminActionAt.isEqual(rows[0].at)).toBe(true);
    expect(Object.keys(await job()).sort()).toEqual(["jobStatus", "jobTitle", "postedByUid", "status", "updatedAt"]);
  });

  it("an untrue or odd record is refused, and then the job doesn't change either", async () => {
    const old = Timestamp.fromDate(new Date("2026-01-01"));
    for (const bad of [
      { log: { lastAdminActionBy: BIZ } }, { log: { lastAdminActionAt: old } }, { log: { extra: 1 } },
      { entry: { byUid: BIZ } }, { entry: { at: old } }, { entry: { action: "hacked" } }, { entry: { detail: "x".repeat(501) } }, { entry: { detail: 5 } }, { entry: { extra: 1 } },
      { skipLog: true },
    ]) await assertFails(act(adminDb(), bad));
    expect((await job()).jobStatus).toBe("live");
  });

  it("entries can't be changed or deleted, even by the admin", async () => {
    await act(adminDb(), { id: "e1" });
    const e1 = doc(adminDb(), ...LOG, "history", "e1");
    await assertFails(updateDoc(e1, { detail: "other" }));
    await assertFails(act(adminDb(), { id: "e1", entry: { action: "closed" } })); // overwrite
    await assertFails(deleteDoc(e1));
    await assertFails(deleteDoc(doc(adminDb(), ...LOG)));
  });
});

describe("private", () => {
  it("the business, candidates, look-alike emails and the public can't read it, though the job is public", async () => {
    await act(adminDb(), { id: "e1", jobStatus: "live" });
    for (const d of others()) {
      await assertSucceeds(getDoc(doc(d, "jobListings", JOB)));
      await assertFails(getDoc(doc(d, ...LOG)));
      await assertFails(getDoc(doc(d, ...LOG, "history", "e1")));
      await assertFails(history(d));
      await assertFails(getDocs(collectionGroup(d, "history")));
      await assertFails(getDocs(collection(d, "jobListings", JOB, "private")));
    }
  });
  it("nor write it — not even the business on its own job", async () => {
    await act(adminDb(), { id: "e1", jobStatus: "live" });
    await assertFails(act(db(BIZ), { uid: BIZ }));
    await assertFails(setDoc(doc(db(BIZ), ...LOG), { lastAdminActionBy: BIZ, lastAdminActionAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(db(BIZ), ...LOG, "history", "e1")));
    await assertSucceeds(updateDoc(doc(db(BIZ), "jobListings", JOB), { jobStatus: "paused", updatedAt: serverTimestamp() })); // its own pause still works
  });
});
