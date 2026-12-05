// Job invites, candidate side (Dec 2026): "[Business] invited you to apply
// for [Job]" with Apply (the normal one-tap apply sheet, behind the
// job-seeker consent screen) or Not interested. Shown on My applications and
// My job profile. Only pending invites are listed.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { answerInvite, loadMyInvites } from "../../lib/jobInvites";
import { useJobApply } from "../../hooks/useJobApply";
import { JobApplyModal } from "../shared/JobApplyModal";
import { card } from "./jobsStyle";

const btn = { minHeight: 44, padding: "0 14px", borderRadius: 10, fontSize: 14, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" };
const primary = { ...btn, background: "#e85a2a", color: "#fff", border: "none" };
const outline = { ...btn, background: "transparent", color: "var(--t1)", border: "1px solid var(--b3)" };
const isLive = (job) => job && job.status === "approved" && job.jobStatus === "live";

export function InvitesBox({ user, style }) {
  const uid = user?.uid;
  const [invites, setInvites] = useState([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const applyState = useJobApply(user, !uid, () => {});

  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    loadMyInvites(uid)
      .then(list => { if (!cancelled) setInvites(list.filter(i => i.status === "pending")); })
      .catch(e => console.warn("[invites] load failed:", e));
    return () => { cancelled = true; };
  }, [uid]);

  const answer = async (inv, status) => {
    setBusy(inv.id); setError("");
    try { await answerInvite(inv, status); setInvites(l => l.filter(i => i.id !== inv.id)); }
    catch (e) { console.error("[invites] answer failed:", e); setError("Couldn't save. Please try again. · सेव नहीं हुआ, फिर कोशिश करें।"); }
    setBusy("");
  };
  // After applying through the sheet, mark the invite as applied.
  const markApplied = (jobId) => {
    applyState.markApplied(jobId);
    const inv = invites.find(i => i.jobId === jobId);
    if (inv) answer(inv, "applied");
  };

  if (!invites.length) return null;
  return (
    <div style={{ ...card, padding: 14, border: "1px solid #bfdbfe", background: "#eff6ff", ...style }}>
      <div style={{ fontSize: 16, fontWeight: 800, color: "var(--t1)", marginBottom: 8 }}>✉ Job invitations <span lang="hi" style={{ fontSize: 14, color: "var(--t3)" }}>· नौकरी के न्योते</span></div>
      <div style={{ display: "grid", gap: 8 }}>
        {invites.map(inv => {
          const live = isLive(inv.job);
          const applied = applyState.appliedJobIds.has(inv.jobId);
          return (
            <div key={inv.id} style={{ background: "#fff", borderRadius: 10, border: "1px solid var(--b2)", padding: 12 }}>
              <div style={{ fontSize: 14, color: "var(--t1)", lineHeight: 1.5 }}>
                <b>{inv.businessName || "An employer"}</b> invited you to apply for <Link to={`/jobs/${inv.jobId}`} style={{ color: "var(--acc)", fontWeight: 700 }}>{inv.jobTitle || "a job"}</Link>
                {inv.job?.city && <span style={{ color: "var(--t3)" }}> · {inv.job.city}</span>}
              </div>
              <div lang="hi" style={{ fontSize: 12, color: "var(--t3)" }}>{inv.businessName || "एक नियोक्ता"} ने आपको {inv.jobTitle || "एक नौकरी"} के लिए आवेदन करने का न्योता दिया है।</div>
              {!live ? (
                <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 13, color: "var(--t3)" }}>This job isn’t open any more. · यह नौकरी अब खुली नहीं है।</span>
                  <button type="button" disabled={busy === inv.id} onClick={() => answer(inv, "not_interested")} style={outline}>Dismiss · हटाएँ</button>
                </div>
              ) : applied ? (
                <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
                  <span style={{ fontSize: 13, color: "#15803d", fontWeight: 700 }}>✓ Applied · आवेदन हो गया</span>
                  <button type="button" disabled={busy === inv.id} onClick={() => answer(inv, "applied")} style={outline}>OK</button>
                </div>
              ) : (
                <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                  <button type="button" disabled={busy === inv.id} onClick={() => applyState.openApply(inv.job)} style={{ ...primary, flex: "1 1 160px" }}>Apply · आवेदन करें</button>
                  <button type="button" disabled={busy === inv.id} onClick={() => answer(inv, "not_interested")} style={{ ...outline, flex: "1 1 160px" }}>Not interested · रुचि नहीं</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {error && <div role="alert" style={{ fontSize: 13, color: "#b91c1c", marginTop: 8 }}>⚠ {error}</div>}
      <JobApplyModal {...applyState} markApplied={markApplied} />
    </div>
  );
}
