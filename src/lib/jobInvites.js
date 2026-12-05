// Job invites (Dec 2026): Find candidates → "Invite to apply". One per job
// per person (jobInvites/{jobId}_{candidateUid}). Rules: firestore.rules
// jobInvites. Queries filter on one field only (no composite index).
import { collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from "firebase/firestore";
import { db } from "../firebase/config";

export const inviteId = (jobId, candidateUid) => `${jobId}_${candidateUid}`;
const rows = (snap) => snap.docs.map(d => ({ id: d.id, ...d.data() }));
const newestFirst = (a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0);

// `job` = a normalised live job of this employer.
export async function sendInvite(employer, job, candidateUid) {
  const data = {
    employerUid: employer.uid,
    businessId: employer.storeId || null,
    businessName: (job.businessName || employer.jobBusiness?.name || employer.name || "").slice(0, 200),
    candidateUid,
    jobId: job.id,
    jobTitle: (job.title || job.jobTitle || "").slice(0, 200),
    status: "pending",
    createdAt: serverTimestamp(),
  };
  await setDoc(doc(db, "jobInvites", inviteId(job.id, candidateUid)), data);
  return { id: inviteId(job.id, candidateUid), ...data, createdAt: new Date() };
}

// Everyone this employer has invited: { candidateUid: [jobId] }.
export async function loadMyInvitesSent(uid) {
  const out = {};
  for (const r of rows(await getDocs(query(collection(db, "jobInvites"), where("employerUid", "==", uid))))) {
    (out[r.candidateUid] ||= []).push(r.jobId);
  }
  return out;
}

// The candidate's invites, newest first, each with its raw job doc (null if
// the job is no longer readable).
export async function loadMyInvites(uid) {
  const list = rows(await getDocs(query(collection(db, "jobInvites"), where("candidateUid", "==", uid)))).sort(newestFirst);
  const jobs = await Promise.all(list.map(i => getDoc(doc(db, "jobListings", i.jobId))
    .then(s => (s.exists() ? { id: s.id, ...s.data() } : null)).catch(() => null)));
  return list.map((i, n) => ({ ...i, job: jobs[n] }));
}

export async function answerInvite(invite, status) {
  await updateDoc(doc(db, "jobInvites", invite.id), { status, respondedAt: serverTimestamp() });
  return { ...invite, status };
}
