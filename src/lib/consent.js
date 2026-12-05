// Data-sharing consent records (Dec 2026). Rules: firestore.rules consents /
// consentState / contactUnlocks / deletionRequests. Texts and the terms
// version: src/data/consent.js.
//
// consents/{autoId}       append-only history — never updated or deleted.
// consentState/{uid}      the user's CURRENT choices per kind ("seeker" /
//                         "employer"), written in the same batch as the
//                         record it points to (recordId). The rules read
//                         this doc to decide whether an employer may see a
//                         candidate's contact details.
import {
  collection, deleteField, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, where, writeBatch,
} from "firebase/firestore";
import { db } from "../firebase/config";
import { BOXES, CURRENT_TERMS_VERSION } from "../data/consent";

export const consentStateRef = (uid) => doc(db, "consentState", uid);

export async function loadConsentState(uid) {
  if (!uid) return null;
  const snap = await getDoc(consentStateRef(uid));
  return snap.exists() ? snap.data() : null;
}

// Only the known boxes, as true/false.
const cleanBoxes = (kind, boxes = {}) => Object.fromEntries(BOXES[kind].map(b => [b.key, boxes[b.key] === true]));

// Write a new consent record + move the current state to it. Returns the
// new consentState (for the UI). `source`: "screen" | "privacy_page".
export async function saveConsent(user, kind, boxes, { language = "en", source = "screen", businessName = "" } = {}) {
  const uid = user.uid;
  const clean = cleanBoxes(kind, boxes);
  const recRef = doc(collection(db, "consents"));
  const role = kind === "employer" ? "employer" : "jobseeker";
  const batch = writeBatch(db);
  batch.set(recRef, {
    uid, role,
    ...(kind === "employer" ? { businessId: user.storeId || null, businessName: (businessName || "").slice(0, 200) } : {}),
    boxes: clean,
    termsVersion: CURRENT_TERMS_VERSION,
    language: language === "hi" ? "hi" : "en",
    source: source === "privacy_page" ? "privacy_page" : "screen",
    createdAt: serverTimestamp(),
  });
  const entry = { boxes: clean, termsVersion: CURRENT_TERMS_VERSION, recordId: recRef.id, at: serverTimestamp() };
  batch.set(consentStateRef(uid), { [kind]: entry, updatedAt: serverTimestamp() }, { merge: true });
  await batch.commit();
  // "Show my expected salary" is the same switch as the job profile's
  // "Show my pay to employers" — and the pay on the employer search card
  // (jobProfiles.shownPay) follows it in the same batch. Only on an existing
  // job profile.
  if (kind === "seeker") {
    try { await syncShownPay(uid, clean.salary); }
    catch (e) { console.warn("[consent] pay setting not synced:", e); }
  }
  return { kind, entry: { ...entry, at: new Date() } };
}

async function syncShownPay(uid, show) {
  const [pub, priv] = await Promise.all([getDoc(doc(db, "jobProfiles", uid)), getDoc(doc(db, "jobProfilesPrivate", uid))]);
  if (!priv.exists()) return;
  const pay = String(priv.data().expectedPay || "");
  const batch = writeBatch(db);
  batch.update(priv.ref, { showPayToEmployers: show, updatedAt: serverTimestamp() });
  if (pub.exists()) batch.update(pub.ref, { shownPay: show && pay ? pay : deleteField() });
  await batch.commit();
}

// Every time an employer opens a candidate's contact details (after the
// confirm pop-up). Must succeed before the details are shown.
export async function logContactUnlock(user, app) {
  const batch = writeBatch(db);
  batch.set(doc(collection(db, "contactUnlocks")), {
    employerUid: user.uid,
    businessId: user.storeId || null,
    candidateUid: app.applicantUid,
    jobId: app.jobId,
    createdAt: serverTimestamp(),
  });
  await batch.commit();
}

// Profile → Privacy & Consent → "Delete my account".
export async function requestAccountDeletion(user) {
  const batch = writeBatch(db);
  batch.set(doc(db, "deletionRequests", user.uid), { uid: user.uid, status: "pending", createdAt: serverTimestamp() });
  await batch.commit();
}
export async function loadMyDeletionRequest(uid) {
  try {
    const snap = await getDoc(doc(db, "deletionRequests", uid));
    return snap.exists() ? snap.data() : null;
  } catch { return null; }
}

// ── Super admin (Admin → TIN Jobs Admin → Consents) ──
// Filtered by one uid: no orderBy (sorted here), so no composite index.
const rows = (snap) => snap.docs.map(d => ({ id: d.id, ...d.data() }));
const newestFirst = (a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0);

export async function adminLoadConsents(uid = "") {
  const q = uid
    ? query(collection(db, "consents"), where("uid", "==", uid))
    : query(collection(db, "consents"), orderBy("createdAt", "desc"), limit(300));
  return rows(await getDocs(q)).sort(newestFirst);
}

export async function adminLoadUnlocks(uid = "") {
  if (!uid) return rows(await getDocs(query(collection(db, "contactUnlocks"), orderBy("createdAt", "desc"), limit(300)))).sort(newestFirst);
  const [asEmployer, asCandidate] = await Promise.all([
    getDocs(query(collection(db, "contactUnlocks"), where("employerUid", "==", uid))),
    getDocs(query(collection(db, "contactUnlocks"), where("candidateUid", "==", uid))),
  ]);
  return [...rows(asEmployer), ...rows(asCandidate)].sort(newestFirst);
}

export async function adminLoadDeletionRequests() {
  return rows(await getDocs(query(collection(db, "deletionRequests"), orderBy("createdAt", "desc"), limit(200))));
}
