// Reads for Admin → TIN Jobs Admin (client SDK as the TIN super admin;
// firestore.rules / storage.rules let only isAdmin() do these reads).
// Writes: deleteJob, assignJob, publishDraft, moveApplicationAsAdmin and the
// employer-name fix after an assign (admin-only in firestore.rules). Approvals
// and pause / close reuse storeClaims, storeVerification and employerDesk.
// Shapes: src/utils/jobsAdmin.js.
import { Timestamp, collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, updateDoc, where, writeBatch } from "firebase/firestore";
import { getDownloadURL, ref } from "firebase/storage";
import { db, storage } from "../firebase/config";
import { contactDocRef, loadApplicants, moveApplication } from "./applications";
import { closeVacancy } from "./employerDesk";
import { loadLinkedStore } from "./jobsPost";
import { addEntitlement, loadPricing } from "./pricing";
import { loadShortlistLimit } from "./shortlist";
import { currentStage, stageLabel } from "../utils/applications.js";
import { closePlan } from "../utils/employerDesk.js";
import { applicationAssignUpdate, assignmentUpdate, staleEmployerNames } from "../utils/jobDraft.js";
import { feeInForce } from "../utils/pricing.js";
import { bulkUploaderIds, contactsNeeded, isBusinessStore } from "../utils/jobsAdmin.js";
import { adminUid } from "./superAdmin";

const all = async (name) => {
  try {
    const snap = await getDocs(collection(db, name));
    return snap.docs.map(d => ({ ...d.data(), id: d.id }));
  } catch (e) {
    throw new Error(`Couldn't read ${name}: ${e.message || e}`, { cause: e });
  }
};

// Run `fn` over items, `size` at a time.
async function inChunks(items, size, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(...await Promise.all(items.slice(i, i + size).map(fn)));
  return out;
}

// { [applicationId]: contact doc } — missing docs are left out.
export async function loadContacts(appIds) {
  const pairs = await inChunks(appIds, 50, async (id) => {
    const snap = await getDoc(contactDocRef(id));
    return [id, snap.exists() ? snap.data() : null];
  });
  return Object.fromEntries(pairs.filter(([, c]) => c));
}

// Ids of the stores that count as businesses, without reading the whole
// directory (L5): the thousands of imported stores all carry the uploader
// (the admin) as contributorId, so read the stores anyone else added, plus
// the verified ones. Claimed and account-linked stores are read by id below.
// (Single-field queries — automatic indexes, no composite index needed.)
async function businessStoreIds() {
  const rowsOf = async (q, what) => {
    try { return (await getDocs(q)).docs.map(d => ({ ...d.data(), id: d.id })); }
    catch (e) { throw new Error(`Couldn't read ${what}: ${e.message || e}`, { cause: e }); }
  };
  const stores = collection(db, "stores");
  const [added, verified] = await Promise.all([
    rowsOf(query(stores, where("contributorId", "not-in", bulkUploaderIds(adminUid()))), "added stores"),
    rowsOf(query(stores, where("verificationStatus", "==", "verified")), "verified stores"),
  ]);
  return [...new Set([...added, ...verified].filter(isBusinessStore).map(x => x.id))];
}

export async function loadJobsAdmin() {
  const [users, profiles, privates, jobs, applications, claims, ownIds, limit] = await Promise.all([
    all("users"), all("jobProfiles"), all("jobProfilesPrivate"), all("jobListings"), all("jobApplications"),
    all("claims"), businessStoreIds(),
    loadShortlistLimit({ fresh: true }),
  ]);
  const storeIds = [...new Set([...ownIds, ...users.map(u => u.storeId), ...claims.map(c => c.storeId)].filter(id => typeof id === "string" && id))];
  const [contacts, storeList] = await Promise.all([
    loadContacts(contactsNeeded({ privates, applications })),
    inChunks(storeIds, 50, async (id) => {
      const snap = await getDoc(doc(db, "stores", id));
      return snap.exists() ? { ...snap.data(), id } : null;
    }),
  ]);
  const stores = Object.fromEntries(storeList.filter(Boolean).map(x => [x.id, x]));
  return { users, profiles, privates, jobs, applications: await withEmployerNamesFixed(jobs, applications), claims, limit, contacts, stores };
}

// Delete a job for good. Its open applications are closed first, with the
// note, exactly like closing the job — so nobody waits on a job that's gone.
// The applications themselves stay (candidates still see them in their list).
export async function deleteJob(jobId, adminUid, note) {
  const { close } = closePlan(await loadApplicants(jobId), "closed");
  if (close.length) await closeVacancy(jobId, "closed", close, adminUid, note, { asAdmin: true });
  await deleteDoc(doc(db, "jobListings", jobId));
}

// Firestore's limit on writes in one batch.
export const MAX_BATCH_WRITES = 500;

// "Assign to business" (unassigned TIN job → a business account). ONE batch:
// the job (same id, owner + assignmentHistory), every application's
// jobSnapshot.businessName, and the business's free-post entitlement. A batch
// is all-or-nothing, so on any error nothing has moved. Throws on failure.
export async function assignJob(jobId, target, adminUid) {
  const jobRef = doc(db, "jobListings", jobId);
  const snap = await getDoc(jobRef);
  if (!snap.exists()) throw new Error("This job no longer exists.");
  const job = snap.data();
  if (job.postedByUid) throw new Error("This job already belongs to a business.");
  const store = await loadLinkedStore(target);
  const businessName = store?.storeName || target.jobBusiness?.name || target.name || "";
  const apps = await loadApplicants(jobId);
  if (apps.length + 2 > MAX_BATCH_WRITES) {
    throw new Error(`This job has ${apps.length} applications — too many to move in one safe step (limit ${MAX_BATCH_WRITES - 2}). Nothing was changed.`);
  }
  const batch = writeBatch(db);
  batch.update(jobRef, {
    ...assignmentUpdate(job, target, { businessName, storeId: store?.id || null, adminUid, at: Timestamp.fromDate(new Date()) }),
    updatedAt: serverTimestamp(),
  });
  for (const a of apps) batch.update(doc(db, "jobApplications", a.id), applicationAssignUpdate(businessName));
  const pricing = await loadPricing();
  addEntitlement(batch, "job_post", target.uid, jobId, feeInForce(pricing, "jobPostFee"));
  await batch.commit();
  // Assigned. Anyone who applied while that ran still says "TIN Careers": fix
  // them now. A failure here isn't a failed assign — the next load retries.
  let moved = apps.length;
  try {
    const now = await loadApplicants(jobId);
    moved = now.length;
    await saveEmployerNames(staleEmployerNames([{ ...job, id: jobId, postedByUid: target.uid, businessName }], now));
  } catch (e) { console.warn("[jobs-admin] employer name on late applications not updated yet:", e); }
  return { moved, businessName };
}

// `stale` = staleEmployerNames(...): [{ id, businessName }].
async function saveEmployerNames(stale) {
  for (let i = 0; i < stale.length; i += MAX_BATCH_WRITES) {
    const batch = writeBatch(db);
    for (const x of stale.slice(i, i + MAX_BATCH_WRITES)) batch.update(doc(db, "jobApplications", x.id), applicationAssignUpdate(x.businessName));
    await batch.commit();
  }
}

// A candidate who had the job page open before the assign and applied after it
// saves the old name, however late. So every time this dashboard loads, put
// right any that are left. Never blocks the dashboard.
async function withEmployerNamesFixed(jobs, applications) {
  const stale = staleEmployerNames(jobs, applications);
  if (!stale.length) return applications;
  try { await saveEmployerNames(stale); } catch (e) {
    console.warn("[jobs-admin] employer names not updated:", e);
    return applications;
  }
  const names = new Map(stale.map(x => [x.id, x.businessName]));
  return applications.map(a => (names.has(a.id) ? { ...a, jobSnapshot: { ...a.jobSnapshot, businessName: names.get(a.id) } } : a));
}

// Stage change for the business. The rules let the admin write anything, so
// read the application again first: never overwrite a move the candidate or
// the business made since this page was loaded.
export async function moveApplicationAsAdmin(app, stage, adminUid, { note = "", interview = null } = {}) {
  const snap = await getDoc(doc(db, "jobApplications", app.id));
  if (!snap.exists()) throw new Error("This application no longer exists.");
  const fresh = { ...snap.data(), id: app.id };
  if (currentStage(fresh) !== currentStage(app)) throw new Error(`It has moved to “${stageLabel(currentStage(fresh))}” since you opened this page. Refresh and try again.`);
  return moveApplication(fresh, stage, "employer", adminUid, { note, interview, asAdmin: true });
}

// A draft goes public (as TIN Careers, or as its business if assigned).
export const publishDraft = (jobId) => updateDoc(doc(db, "jobListings", jobId), { status: "approved", jobStatus: "live", updatedAt: serverTimestamp() });

// Firebase Storage download URL for a resume ({ path } or an old saved
// { url }, both already checked by resumeSource). storage.rules give it to
// the owner, the admin, and an employer who shortlisted — nobody else.
export const resumeUrl = (r) => (r.path ? getDownloadURL(ref(storage, r.path)) : Promise.resolve(r.url));

// Links for an export, in the same order; "" when there's no resume, or a
// note when the file can't be opened (e.g. it was deleted).
export function resumeLinks(resumes) {
  return inChunks(resumes, 10, async (r) => {
    if (!r) return "";
    try { return await resumeUrl(r); } catch (e) { console.warn("[jobs-admin] resume link failed:", e); return "File not available"; }
  });
}
