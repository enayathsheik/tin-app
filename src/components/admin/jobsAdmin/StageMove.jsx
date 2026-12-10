// "Change stage" on one application, by the super admin on behalf of the
// business. Same stages the business itself could pick now (moveOptions), plus
// the interview invite. Not offered: "ask for information / assessment" —
// those also send a chat message from the business's own account.
import { useState } from "react";
import { moveApplicationAsAdmin } from "../../../lib/jobsAdmin";
import { adminUid } from "../../../lib/superAdmin";
import { INTERVIEW_MODES, cleanInterview, currentStage, interviewComplete, isContactUnlocked, isFinal, stageLabel, unlocksContact } from "../../../utils/applications.js";
import { defaultNote } from "../../../utils/employerDesk.js";
import { INTERVIEW_STAGES, adminStageOptions } from "../../../utils/jobsAdmin.js";
import { Sheet } from "../../jobs/desk/Sheet";

export function StageMove({ app, job, onMoved }) {
  const [open, setOpen] = useState(false);
  if (!job || isFinal(currentStage(app))) return null; // job deleted, or application closed
  return (
    <>
      <button type="button" className="btn-sm btn-out" style={{ padding: "4px 10px", whiteSpace: "nowrap" }} onClick={() => setOpen(true)}>Change stage</button>
      {open && <StageSheet app={app} job={job} onClose={() => setOpen(false)} onDone={(updated) => { setOpen(false); onMoved(updated); }} />}
    </>
  );
}

function StageSheet({ app, job, onClose, onDone }) {
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const [iv, setIv] = useState({ date: "", time: "", mode: "In person", where: "", instructions: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const stage = currentStage(app);
  const isInterview = INTERVIEW_STAGES.includes(to);
  const unlocks = !!to && unlocksContact(to) && !isContactUnlocked(app);
  const who = job.unassigned ? "the business this job is later assigned to" : job.employer || "the business";
  const up = (k) => (e) => setIv({ ...iv, [k]: e.target.value });

  const pick = (s) => { setTo(s); setNote(defaultNote(s, job.raw.lane, app)); setError(""); };
  const confirm = async () => {
    const interview = isInterview ? cleanInterview(iv) : null;
    if (isInterview && !interviewComplete(interview)) { setError("Add the date, time and (for in-person) the place."); return; }
    setBusy(true); setError("");
    try { onDone(await moveApplicationAsAdmin(app, to, adminUid(), { note, interview })); } catch (e) {
      console.error("[jobs-admin] stage change failed:", e);
      setError(e?.name === "ShortlistFullError" ? `All ${e.limit} shortlists for this job are used.` : "Not changed. " + (e.message || e));
      setBusy(false);
    }
  };

  return (
    <Sheet title={`${app.applicantName || "Applicant"} – change stage`} onClose={onClose}>
      <div style={{ fontSize: 13, color: "var(--t2)", lineHeight: 1.5 }}>
        {job.title} · {job.employer || "—"}<br />Now: <b>{stageLabel(stage)}</b>. The candidate sees the new stage as from the business; TIN keeps a record that you did it.
      </div>
      <div role="group" aria-label="New stage" style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "12px 0" }}>
        {adminStageOptions(app).map(s => (
          <button key={s} type="button" aria-pressed={to === s} disabled={busy} onClick={() => pick(s)}
            style={{ minHeight: 40, padding: "0 12px", borderRadius: 20, fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
              border: to === s ? "1px solid var(--acc)" : "1px solid var(--b2)", background: to === s ? "#e85a2a14" : "var(--s2)", color: to === s ? "var(--acc)" : "var(--t2)" }}>
            {stageLabel(s)}
          </button>
        ))}
      </div>
      {isInterview && (
        <div style={{ display: "grid", gap: 8, marginBottom: 8 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <input className="fi" type="date" value={iv.date} onChange={up("date")} aria-label="Interview date" style={{ flex: "1 1 140px" }} />
            <input className="fi" type="time" value={iv.time} onChange={up("time")} aria-label="Interview time" style={{ flex: "1 1 110px" }} />
            <select className="fi" value={iv.mode} onChange={up("mode")} aria-label="Interview mode" style={{ flex: "1 1 130px" }}>
              {INTERVIEW_MODES.map(m => <option key={m}>{m}</option>)}
            </select>
          </div>
          <input className="fi" value={iv.where} onChange={up("where")} aria-label="Interview place" placeholder={iv.mode === "In person" ? "Place / address" : "Number or link (optional)"} />
          <input className="fi" value={iv.instructions} onChange={up("instructions")} aria-label="Interview instructions" placeholder="What to bring, who to ask for (optional)" />
        </div>
      )}
      {to && <textarea className="fta" rows={3} value={note} onChange={e => setNote(e.target.value)} aria-label="Note for the candidate" placeholder="Note for the candidate (optional)" />}
      {unlocks && (
        <div style={{ fontSize: 13, color: "#92400e", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 8, padding: "8px 10px", marginTop: 8 }}>
          This unlocks the candidate's phone, email and CV for {who} (if the candidate shares them) and counts as one shortlist on this job.
        </div>
      )}
      {to && isFinal(to) && <div style={{ fontSize: 13, color: "#92400e", marginTop: 8 }}>This closes the application and can't be undone.</div>}
      {error && <div role="alert" style={{ fontSize: 13, color: "#b91c1c", marginTop: 8 }}>⚠ {error}</div>}
      <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
        <button type="button" className="btn-sm" disabled={busy || !to} onClick={confirm} style={{ background: "var(--acc)", color: "#fff", minHeight: 44, flex: 1, opacity: to ? 1 : .5 }}>{busy ? "Saving…" : to ? `Move to ${stageLabel(to)}` : "Pick a stage"}</button>
        <button type="button" className="btn-sm btn-out" disabled={busy} onClick={onClose} style={{ minHeight: 44 }}>Cancel</button>
      </div>
    </Sheet>
  );
}
