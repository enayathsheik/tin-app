// Firestore writes for the Post-a-job wizard and reads for the store page's
// "Open jobs". Field shapes come from src/utils/jobDraft.js (unit-tested);
// firestore.rules (jobListings create/update) enforce the same:
//  - create: every job goes live at once, verified account or not (owner
//            decision for beta); "verified_business" only if really verified;
//  - edit:   never changes the status — live stays live, and a job TIN took
//            down stays down.
import { track } from "./analytics";
import { EVENTS } from "../utils/analytics.js";
import {
  collection, doc, getDoc, getDocs, limit, orderBy, query,
  serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from "firebase/firestore";
import { db } from "../firebase/config";
import { markJobRole } from "./jobRoles";
import { addJobLog } from "./jobLog";
import { addEntitlement, loadPricing } from "./pricing";
import { editDetail, formChanges } from "../utils/jobLog.js";
import { feeInForce } from "../utils/pricing.js";
import { normaliseJob } from "../utils/jobModel.js";
import { adminJobOwnerFields, buildJobFields, changedContentKeys, rememberedBusiness, unassignedJobFields } from "../utils/jobDraft.js";

export const isVerifiedAccount = (user) => user?.verificationStatus === "verified";

// The account's admin-set store link (users/{uid}.storeId → stores/{id}).
export async function loadLinkedStore(user) {
  if (!user?.storeId) return null;
  try {
    const snap = await getDoc(doc(db, "stores", user.storeId));
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  } catch (e) {
    console.error("[post-job] Failed to load linked store:", e);
    return null;
  }
}

export async function loadJobForEdit(jobId) {
  const snap = await getDoc(doc(db, "jobListings", jobId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

// Remember the business details on the account for next time. Best-effort:
// a failure here never blocks posting.
async function rememberBusiness(uid, draft) {
  try {
    await setDoc(doc(db, "users", uid), { jobBusiness: rememberedBusiness(draft) }, { merge: true });
  } catch (e) {
    console.warn("[post-job] Could not remember business details:", e);
  }
}

// Returns { id, status }.
export async function createJob(user, draft, store) {
  const verified = isVerifiedAccount(user);
  const status = "approved";
  const fields = buildJobFields(draft, { storeId: store?.id || null });
  // L9: the job and its free-post entitlement (365 days) in one batch.
  const ref = doc(collection(db, "jobListings"));
  const pricing = await loadPricing();
  const batch = writeBatch(db);
  batch.set(ref, {
    ...fields,
    postedByUid: user.uid,
    postedByName: user.name || "",
    postedByType: verified ? "verified_business" : "individual",
    status,
    jobStatus: "live", // live/paused/filled/closed, separate from TIN's status
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  addEntitlement(batch, "job_post", user.uid, ref.id, feeInForce(pricing, "jobPostFee"));
  await batch.commit();
  await rememberBusiness(user.uid, draft);
  markJobRole(user.uid, "employer"); // L3 floating buttons
  track(EVENTS.jobPostCreated, { posted_by: "employer", lane: fields.lane, job_status: "live" });
  return { id: ref.id, status };
}

// Super admin posts for a business account (`target` = users/{uid} data +
// uid). Same fields as the business's own post, plus postedByAdmin*; the
// free-post entitlement is the business's. No consent screen, no "remember
// business" write on anyone's account. Returns { id, status }.
export async function createJobForBusiness(adminUid, target, draft, store) {
  const status = "approved";
  const fields = buildJobFields(draft, { storeId: store?.id || null });
  const ref = doc(collection(db, "jobListings"));
  const pricing = await loadPricing();
  const batch = writeBatch(db);
  batch.set(ref, {
    ...fields,
    ...adminJobOwnerFields(target, adminUid),
    status,
    jobStatus: "live",
    postedByAdminAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  addEntitlement(batch, "job_post", target.uid, ref.id, feeInForce(pricing, "jobPostFee"));
  await batch.commit();
  track(EVENTS.jobPostCreated, { posted_by: "admin_for_business", lane: fields.lane, job_status: "live" });
  return { id: ref.id, status };
}

// Super admin posts with no business yet: mode "live" (public as TIN
// Careers) or "draft" (hidden). No entitlement until it's assigned (it has
// no owner account). Returns { id, status }.
export async function createUnassignedJob(adminUid, draft, mode) {
  const ref = doc(collection(db, "jobListings"));
  const owner = unassignedJobFields(adminUid, mode);
  await setDoc(ref, {
    ...buildJobFields(draft, { storeId: null }),
    ...owner,
    postedByAdminAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  track(EVENTS.jobPostCreated, { posted_by: "admin_tin_careers", lane: draft.lane, job_status: owner.status === "draft" ? "draft" : "live" });
  return { id: ref.id, status: owner.status };
}

// A business account for "Post job for a business": users/{uid} + uid.
export async function loadBusinessAccount(uid) {
  const snap = await getDoc(doc(db, "users", uid));
  return snap.exists() ? { ...snap.data(), uid } : null;
}

// Returns { status, changed } — changed=false means nothing to save.
export async function updateJob(user, before, draft, store) {
  const status = before.status;
  const fields = buildJobFields(draft, { storeId: store?.id || null });
  if (before.storeId && !fields.storeId) delete fields.storeId; // never drop an existing link from the client
  const changed = changedContentKeys(before, fields);
  if (!changed.length) return { status, changed: false };
  const update = { ...Object.fromEntries(changed.map(k => [k, fields[k]])), updatedAt: serverTimestamp() };
  await updateDoc(doc(db, "jobListings", before.id), update);
  await rememberBusiness(user.uid, draft);
  return { status, changed: true };
}

// Super admin edits any job (`before` = the job as the form opened it). Only
// what the admin changed is written; owner, store link, status and everyone's
// saved business details stay as they are. If the business changed the same
// fields meanwhile, nothing is saved. Recorded in the private admin
// history (lib/jobLog.js). Returns { status, changed }.
export async function updateJobAsAdmin(before, draft, adminUid) {
  const edited = formChanges(before, draft);
  if (!edited.length) return { status: before.status, changed: false };
  const fields = buildJobFields(draft);
  const changed = changedContentKeys(before, fields);
  const now = await loadJobForEdit(before.id);
  if (!now) throw new Error("This job no longer exists.");
  if (changedContentKeys(before, Object.fromEntries(changed.map(k => [k, now[k]]))).length) {
    throw new Error("The business changed this job while you were editing. Go back and open Edit again to see the latest version.");
  }
  const batch = writeBatch(db);
  batch.update(doc(db, "jobListings", before.id), { ...Object.fromEntries(changed.map(k => [k, fields[k]])), updatedAt: serverTimestamp() });
  addJobLog(batch, before.id, adminUid, "edited", editDetail(edited));
  await batch.commit();
  return { status: now.status, changed: true };
}

// Live jobs carrying this store's id, newest first (bounded). Needs the
// composite index jobListings: storeId, status, jobStatus, createdAt desc.
export async function fetchStoreOpenJobs(storeId, max = 20) {
  const snap = await getDocs(query(
    collection(db, "jobListings"),
    where("storeId", "==", storeId),
    where("status", "==", "approved"),
    where("jobStatus", "==", "live"),
    orderBy("createdAt", "desc"),
    limit(max),
  ));
  return snap.docs.map(d => normaliseJob({ id: d.id, ...d.data() }));
}
