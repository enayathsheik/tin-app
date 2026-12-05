// /account/privacy — Profile → Privacy & Consent (Dec 2026). Shows the
// user's current choices; each switch writes a NEW consent record (the old
// ones are kept). Turning off "share phone, email, CV" hides them from
// employers at once (firestore.rules candidateSharesData). Also: "Delete my
// account" request.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { JobsStyles } from "../components/jobs/jobsUi";
import { card, heading } from "../components/jobs/jobsStyle";
import { useConsent } from "../components/consent/consentContext";
import { EMPLOYER_BOXES, SEEKER_BOXES, businessNameOf, needsConsent } from "../data/consent";
import { usesEmployerMenus } from "../data/features";
import { loadMyDeletionRequest, requestAccountDeletion } from "../lib/consent";

const fmt = (ts) => (ts?.toDate ? ts.toDate() : ts instanceof Date ? ts : null)?.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) || "";
const btn = { minHeight: 44, padding: "0 14px", borderRadius: 10, fontSize: 14, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" };

const NOTE_OFF = {
  dataShare: "Off: employers can't see your phone, email or CV, even if they shortlist you. You can't apply for jobs until you turn it back on.",
  terms: "Off: you can't apply for jobs or keep a live profile until you agree again.",
  adult: "Off: you can't apply for jobs until you confirm again.",
};

function Toggle({ on, onClick, disabled, label }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onClick}
      style={{ width: 50, height: 28, borderRadius: 14, border: "none", padding: 3, cursor: disabled ? "wait" : "pointer", background: on ? "#16a34a" : "#d4d4d4", flexShrink: 0, display: "flex", justifyContent: on ? "flex-end" : "flex-start" }}>
      <span style={{ width: 22, height: 22, borderRadius: 11, background: "#fff", boxShadow: "0 1px 3px rgba(0,0,0,.3)" }} />
    </button>
  );
}

function KindSection({ kind, title, boxes, user }) {
  const { state, save, ensure } = useConsent();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const cur = state?.[kind];
  const biz = businessNameOf(user);

  const flip = async (key) => {
    setBusy(key); setError("");
    try { await save(kind, { ...cur.boxes, [key]: !cur.boxes[key] }, { source: "privacy_page" }); }
    catch (e) { console.error("[privacy] save failed:", e); setError("Couldn't save. Please try again."); }
    setBusy("");
  };

  return (
    <div style={{ ...card, padding: 16, marginTop: 12 }}>
      <h2 style={{ ...heading, fontSize: 18, margin: "0 0 4px" }}>{title}</h2>
      {!cur ? (
        <>
          <p style={{ fontSize: 14, color: "var(--t2)", margin: "0 0 10px" }}>You haven't given consent yet.</p>
          <button type="button" onClick={() => ensure(kind)} style={{ ...btn, background: "#e85a2a", color: "#fff", border: "none" }}>Review and give consent</button>
        </>
      ) : (
        <>
          <div style={{ fontSize: 12, color: "var(--t3)", marginBottom: 8 }}>Last changed {fmt(cur.at)} · Terms version {cur.termsVersion}{needsConsent(state, kind) ? " · ⚠ needs your consent again" : ""}</div>
          <div style={{ display: "grid", gap: 8 }}>
            {boxes.map(b => {
              const on = cur.boxes?.[b.key] === true;
              return (
                <div key={b.key} style={{ display: "flex", gap: 12, alignItems: "flex-start", justifyContent: "space-between", padding: "10px 0", borderTop: "1px solid var(--b1)" }}>
                  <div style={{ fontSize: 14, color: "var(--t1)", lineHeight: 1.5 }}>
                    {typeof b.en === "function" ? b.en(biz) : b.en}
                    {b.key === "terms" && <> (<Link to="/terms" style={{ color: "var(--acc)" }}>Terms</Link> · <Link to="/privacy" style={{ color: "var(--acc)" }}>Privacy Policy</Link>)</>}
                    <div style={{ fontSize: 11, color: b.required ? "#b91c1c" : "var(--t3)", fontWeight: 700 }}>{b.required ? "Required to use TIN" : "Optional"}</div>
                    {!on && kind === "seeker" && NOTE_OFF[b.key] && <div style={{ fontSize: 12, color: "#b45309", marginTop: 2 }}>{NOTE_OFF[b.key]}</div>}
                    {!on && kind === "employer" && <div style={{ fontSize: 12, color: "#b45309", marginTop: 2 }}>Off: you can't post jobs or shortlist candidates until you agree again.</div>}
                  </div>
                  <Toggle on={on} disabled={!!busy} onClick={() => flip(b.key)} label={typeof b.en === "function" ? "Undertaking" : b.en} />
                </div>
              );
            })}
          </div>
          {error && <div role="alert" style={{ fontSize: 13, color: "#b91c1c", marginTop: 8 }}>⚠ {error}</div>}
        </>
      )}
    </div>
  );
}

function DeleteAccount({ user }) {
  const [req, setReq] = useState(undefined); // undefined = loading
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { loadMyDeletionRequest(user.uid).then(setReq); }, [user.uid]);

  const send = async () => {
    setBusy(true); setError("");
    try { await requestAccountDeletion(user); setReq({ status: "pending", createdAt: new Date() }); setConfirming(false); }
    catch (e) { console.error("[privacy] delete request failed:", e); setError("Couldn't send the request. Please try again."); }
    setBusy(false);
  };

  return (
    <div style={{ ...card, padding: 16, marginTop: 12 }}>
      <h2 style={{ ...heading, fontSize: 18, margin: "0 0 4px" }}>Delete my account</h2>
      {req ? (
        <p style={{ fontSize: 14, color: "var(--t2)", margin: 0 }}>✓ Request sent on {fmt(req.createdAt)}. The TIN team will delete your account and data and let you know.</p>
      ) : confirming ? (
        <>
          <p style={{ fontSize: 14, color: "var(--t2)", margin: "0 0 10px" }}>This asks the TIN team to delete your account, profile, CV and applications. It can't be undone. Send the request?</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" disabled={busy} onClick={send} style={{ ...btn, background: "#b91c1c", color: "#fff", border: "none" }}>{busy ? "Sending…" : "Yes, delete my account"}</button>
            <button type="button" disabled={busy} onClick={() => setConfirming(false)} style={{ ...btn, background: "transparent", color: "var(--t1)", border: "1px solid var(--b3)" }}>Cancel</button>
          </div>
        </>
      ) : (
        <>
          <p style={{ fontSize: 14, color: "var(--t2)", margin: "0 0 10px" }}>Ask TIN to delete your account and the data that goes with it.</p>
          <button type="button" disabled={req === undefined} onClick={() => setConfirming(true)} style={{ ...btn, background: "transparent", color: "#b91c1c", border: "1px solid #fca5a5" }}>Delete my account</button>
        </>
      )}
      {error && <div role="alert" style={{ fontSize: 13, color: "#b91c1c", marginTop: 8 }}>⚠ {error}</div>}
    </div>
  );
}

export function PrivacyConsentPage({ user, isGuest, onRequireLogin }) {
  const { state, loaded } = useConsent();
  useEffect(() => { if (isGuest) onRequireLogin(); }, [isGuest]); // eslint-disable-line react-hooks/exhaustive-deps
  if (isGuest || !user) return null;
  const employer = usesEmployerMenus(user.role) || !!state?.employer;
  const seeker = !usesEmployerMenus(user.role) || !!state?.seeker;
  return (
    <div className="tj-scroll"><div className="tj-wrap" style={{ maxWidth: 720 }}>
      <JobsStyles />
      <Helmet><title>Privacy &amp; Consent | TIN Jobs</title></Helmet>
      <h1 style={{ ...heading, fontSize: 26, margin: "0 0 4px" }}>Privacy &amp; Consent</h1>
      <p style={{ fontSize: 14, color: "var(--t2)", margin: 0 }}>Your current choices. Each change is saved as a new record. TIN will never sell your data.</p>
      {!loaded ? <div style={{ padding: 24, color: "var(--t3)" }}>Loading…</div> : <>
        {seeker && <KindSection kind="seeker" title="As a job seeker" boxes={SEEKER_BOXES} user={user} />}
        {employer && <KindSection kind="employer" title="As an employer" boxes={EMPLOYER_BOXES} user={user} />}
        {user.role !== "admin" && <DeleteAccount user={user} />}
      </>}
    </div></div>
  );
}
