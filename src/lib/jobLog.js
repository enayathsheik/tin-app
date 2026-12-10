// Private record of super admin actions on a job. firestore.rules: only the
// super admin reads or writes it; entries can't be changed or deleted.
//   jobListings/{id}/private/adminLog                 lastAdminActionBy / lastAdminActionAt
//   jobListings/{id}/private/adminLog/history/{auto}  { action, detail, byUid, at }
import { collection, doc, getDocs, limit, orderBy, query, serverTimestamp, writeBatch } from "firebase/firestore";
import { db } from "../firebase/config";

const logRef = (jobId) => doc(db, "jobListings", jobId, "private", "adminLog");

// Adds the record to the batch that makes the change, so neither is ever
// saved without the other.
export function addJobLog(batch, jobId, adminUid, action, detail = "") {
  batch.set(logRef(jobId), { lastAdminActionBy: adminUid, lastAdminActionAt: serverTimestamp() });
  batch.set(doc(collection(logRef(jobId), "history")), { action, detail: detail.slice(0, 500), byUid: adminUid, at: serverTimestamp() });
}

// Pause, resume, reopen by the admin. (Filled / close: lib/employerDesk.js
// closeVacancy; edit: lib/jobsPost.js updateJobAsAdmin.)
export async function setJobStatusAsAdmin(jobId, jobStatus, adminUid, action) {
  const batch = writeBatch(db);
  batch.update(doc(db, "jobListings", jobId), { jobStatus, updatedAt: serverTimestamp() });
  addJobLog(batch, jobId, adminUid, action);
  await batch.commit();
}

// Newest first.
export const JOB_LOG_MAX = 100;
export async function loadJobLog(jobId) {
  const snap = await getDocs(query(collection(logRef(jobId), "history"), orderBy("at", "desc"), limit(JOB_LOG_MAX)));
  return snap.docs.map(d => ({ ...d.data(), id: d.id }));
}
