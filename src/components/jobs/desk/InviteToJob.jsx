// Find candidates → "Invite to apply" (Dec 2026): pick one of your live jobs;
// the candidate sees "[Business] invited you to apply for [Job]" in My
// applications / My job profile. One invite per job per person.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { loadMyLiveJobs } from "../../../lib/findCandidates";
import { sendInvite } from "../../../lib/jobInvites";
import { useConsent } from "../../consent/consentContext";

const btn = { minHeight: 44, padding: "0 14px", borderRadius: 10, fontSize: 14, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" };
const primary = { ...btn, background: "#e85a2a", color: "#fff", border: "none" };
const warn = { fontSize: 13, color: "#92400e", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 8, padding: "10px 12px" };

// `invitedJobIds` = jobs this person was already invited to.
export function InviteToJob({ user, person, invitedJobIds = [], onInvited }) {
  const navigate = useNavigate();
  const { ensure } = useConsent();
  const [live, setLive] = useState(null);
  const [jobId, setJobId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(null);

  useEffect(() => {
    let cancelled = false;
    loadMyLiveJobs(user.uid).then(list => {
      if (cancelled) return;
      setLive(list);
      const open = list.filter(j => !invitedJobIds.includes(j.id));
      if (open.length === 1) setJobId(open[0].id);
    }).catch(e => { console.error("[invite] jobs failed:", e); if (!cancelled) { setLive([]); setError("Couldn't load your jobs. Please try again."); } });
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once per person
  }, [user.uid]);

  const job = live?.find(j => j.id === jobId) || null;
  const go = async () => {
    if (!job) return;
    if (!(await ensure("employer"))) return; // Consent (Dec 2026)
    setBusy(true); setError("");
    try {
      const inv = await sendInvite(user, job, person.uid);
      setDone(job);
      onInvited?.(inv);
    } catch (e) {
      console.error("[invite] send failed:", e);
      setError(e?.code === "permission-denied"
        ? "Couldn't invite: they may already be invited to this job, or are no longer on employer search."
        : "Couldn't send the invite. Please try again.");
    }
    setBusy(false);
  };

  if (done) {
    return <div role="status" style={{ fontSize: 14, color: "#15803d", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 8, padding: "10px 12px" }}>
      ✓ {person.name || "They"} will see your invite to apply for <b>{done.title}</b> in their TIN account.
    </div>;
  }
  if (live === null) return <div style={{ padding: 20, textAlign: "center", color: "var(--t3)" }}>Loading your jobs…</div>;
  if (!live.length) {
    return <div style={warn}>{error || "You need a live job to invite someone."}
      <div><button type="button" onClick={() => navigate("/jobs/post")} style={{ ...primary, marginTop: 10 }}>+ Post a Job</button></div></div>;
  }
  return (
    <div>
      <label style={{ display: "block", fontSize: 13, color: "var(--t2)", marginBottom: 6 }} htmlFor="inv-job">Which job should {person.name || "they"} apply for?</label>
      <select id="inv-job" className="fi" value={jobId} onChange={e => { setJobId(e.target.value); setError(""); }} style={{ width: "100%" }}>
        <option value="">Choose a job…</option>
        {live.map(j => {
          const already = invitedJobIds.includes(j.id);
          return <option key={j.id} value={j.id} disabled={already}>{j.title}{j.city ? ` · ${j.city}` : ""}{already ? " (already invited)" : ""}</option>;
        })}
      </select>
      <div style={{ fontSize: 12, color: "var(--t3)", margin: "10px 0" }}>They’ll see “{job?.businessName || user.jobBusiness?.name || "Your business"} invited you to apply for {job?.title || "this job"}” and can apply in one tap. Your contact details aren’t shared by an invite.</div>
      {error && <div role="alert" style={{ fontSize: 13, color: "#b91c1c", marginBottom: 8 }}>⚠ {error}</div>}
      <button type="button" disabled={!job || busy} onClick={go} style={{ ...primary, width: "100%", opacity: job ? 1 : 0.5 }}>{busy ? "Sending…" : "✉ Send invite"}</button>
    </div>
  );
}
