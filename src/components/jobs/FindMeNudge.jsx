// My job profile (Dec 2026): a friendly card when employers can't find the
// person ("Let employers find and call me" off, or profile hidden), with a
// one-tap switch to turn it on. Not a nag: closing it hides it for 7 days
// (this device). Bilingual, like the consent screen.
import { useState } from "react";
import { saveEmployerChoice } from "../../lib/jobProfiles";
import { LOOKING, isSearchable } from "../../utils/candidateSearch.js";
import { DEFAULT_VISIBILITY } from "../../utils/jobProfile.js";

const DAYS_HIDDEN = 7;
const keyOf = (uid) => `tin.findMeNudge.closedAt.${uid}`;
const closedRecently = (uid) => {
  try { const t = Number(localStorage.getItem(keyOf(uid)) || 0); return Date.now() - t < DAYS_HIDDEN * 86400000; } catch { return false; }
};

export function FindMeNudge({ uid, profile, onSaved, style }) {
  const [hidden, setHidden] = useState(() => closedRecently(uid));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (hidden || !profile?.exists || isSearchable(profile)) return null;

  const close = () => { try { localStorage.setItem(keyOf(uid), String(Date.now())); } catch { /* private mode */ } setHidden(true); };
  const turnOn = async () => {
    setBusy(true); setError("");
    // Turning this on also makes a hidden profile findable again.
    const visibility = LOOKING.includes(profile.visibility) ? profile.visibility : DEFAULT_VISIBILITY;
    try { await saveEmployerChoice(uid, true, { ...profile, visibility }); onSaved({ openToEmployers: true, visibility }); }
    catch (e) { console.error("[find-me] not saved:", e); setError("Couldn't save. Please try again. · सेव नहीं हुआ, फिर कोशिश करें।"); }
    setBusy(false);
  };

  return (
    <div role="region" aria-label="Get noticed by employers" style={{ position: "relative", border: "1px solid #fed7aa", background: "#fff7ed", borderRadius: 12, padding: "14px 44px 14px 14px", ...style }}>
      <button type="button" onClick={close} aria-label="Close for 7 days · 7 दिन के लिए बंद करें"
        style={{ position: "absolute", top: 6, right: 6, width: 36, height: 36, border: "none", background: "none", fontSize: 18, color: "var(--t3)", cursor: "pointer" }}>✕</button>
      <div style={{ fontSize: 15, fontWeight: 800, color: "var(--t1)" }}>👀 Employers can’t find you right now.</div>
      <div lang="hi" style={{ fontSize: 14, fontWeight: 700, color: "var(--t2)" }}>अभी नौकरी देने वाले आपको ढूँढ नहीं सकते।</div>
      <div style={{ fontSize: 13, color: "var(--t2)", margin: "4px 0 10px", lineHeight: 1.5 }}>
        Turn on to get noticed and get job invites.
        <span lang="hi" style={{ display: "block" }}>चालू करें — नौकरी देने वाले आपको देखेंगे और काम के न्योते भेज सकेंगे।</span>
      </div>
      <label style={{ display: "inline-flex", alignItems: "center", gap: 10, cursor: busy ? "wait" : "pointer", fontSize: 14, fontWeight: 700, color: "var(--t1)" }}>
        <button type="button" role="switch" aria-checked="false" disabled={busy} onClick={turnOn}
          style={{ width: 50, height: 28, borderRadius: 14, border: "none", padding: 3, background: "#d4d4d4", display: "flex", justifyContent: "flex-start", cursor: "inherit" }}>
          <span style={{ width: 22, height: 22, borderRadius: 11, background: "#fff", boxShadow: "0 1px 3px rgba(0,0,0,.3)" }} />
        </button>
        {busy ? "…" : <span>Let employers find me <span lang="hi" style={{ fontWeight: 600, color: "var(--t3)" }}>· मुझे ढूँढने दें</span></span>}
      </label>
      {error && <div role="alert" style={{ fontSize: 13, color: "#b91c1c", marginTop: 8 }}>⚠ {error}</div>}
    </div>
  );
}
