// Consent (Dec 2026): an employer sees a shortlisted candidate's phone,
// email and CV only after confirming this in-app pop-up — every time.
// Confirming logs the open (contactUnlocks), then reads the private contact
// doc; the rules return it only while the candidate shares their data.
import { useState } from "react";
import { loadApplicationContact } from "../../lib/applications";
import { logContactUnlock } from "../../lib/consent";
import { useConsent } from "./consentContext";

const btn = { minHeight: 44, padding: "0 14px", borderRadius: 10, fontSize: 14, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" };

export const NO_CONSENT_TEXT = "Waiting for this candidate’s consent. Their phone, email and CV will show here once they agree to share them. You can still message them on TIN.";

// revealed[appId] = contact object, or "none" when not readable (no consent
// yet / nothing on file). reveal(app, jobTitle) opens the pop-up.
export function useContactReveal(employer) {
  const [ask, setAsk] = useState(null); // { app, jobTitle }
  const [revealed, setRevealed] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const { ensure } = useConsent();

  // Normally the employer screen was done when they shortlisted. If TIN admin
  // acted on this application for them, it may not be — ask now (the rules
  // need it too).
  const reveal = async (app, jobTitle) => {
    if (app.actionByAdmin && !(await ensure("employer"))) return;
    setError(""); setAsk({ app, jobTitle });
  };
  const close = () => { if (!busy) setAsk(null); };
  const confirm = async () => {
    const { app } = ask;
    setBusy(true); setError("");
    try {
      await logContactUnlock(employer, app);
      const c = await loadApplicationContact(app);
      setRevealed(r => ({ ...r, [app.id]: c && (c.applicantPhone || c.applicantEmail || c.resumePath || c.resumeUrl) ? c : "none" }));
      setAsk(null);
    } catch (e) {
      console.error("[contact] open failed:", e);
      setError("Couldn't open the contact details. Please try again.");
    }
    setBusy(false);
  };

  const modal = ask && (
    <div role="dialog" aria-modal="true" aria-labelledby="cr-title" onClick={close}
      style={{ position: "fixed", inset: 0, background: "#00000070", zIndex: 900, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 16, padding: 20, maxWidth: 420, width: "100%", boxShadow: "0 8px 32px rgba(0,0,0,.18)" }}>
        <div id="cr-title" style={{ fontSize: 17, fontWeight: 800, color: "var(--t1)", marginBottom: 8 }}>🔒 Contact details</div>
        <p style={{ fontSize: 14, color: "var(--t2)", lineHeight: 1.55, margin: "0 0 14px" }}>
          You are viewing <b>{ask.app.applicantName || "this candidate"}</b>’s contact details. Use them only to contact this candidate about <b>{ask.jobTitle || ask.app.jobSnapshot?.title || "this job"}</b>. Misuse leads to account suspension.
        </p>
        {error && <div role="alert" style={{ fontSize: 13, color: "#b91c1c", marginBottom: 10 }}>⚠ {error}</div>}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
          <button type="button" onClick={close} disabled={busy} style={{ ...btn, background: "transparent", color: "var(--t1)", border: "1px solid var(--b3)" }}>Cancel</button>
          <button type="button" onClick={confirm} disabled={busy} style={{ ...btn, background: "#e85a2a", color: "#fff", border: "none" }}>{busy ? "Opening…" : "I understand — show details"}</button>
        </div>
      </div>
    </div>
  );

  return { revealed, reveal, modal };
}
