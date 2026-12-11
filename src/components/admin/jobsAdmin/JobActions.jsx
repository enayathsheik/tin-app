// Super admin actions on any job: edit (the employers' own form), pause /
// resume / filled / close / reopen (the Employer Desk's own logic), delete (admin only in firestore.rules), and for TIN's own jobs
// "Go live" (drafts) and "Assign to business" (unassigned). Live jobs: Share
// / poster (the same ShareJobButton employers use; drafts never get it).
import { useState } from "react";
import { loadApplicants } from "../../../lib/applications";
import { setJobStatusAsAdmin } from "../../../lib/jobLog";
import { assignJob, deleteJob, publishDraft } from "../../../lib/jobsAdmin";
import { BusinessPicker } from "./AdminPostJob";
import { adminUid } from "../../../lib/superAdmin";
import { closePlan, defaultNote } from "../../../utils/employerDesk.js";
import { normaliseJob } from "../../../utils/jobModel.js";
import { adminJobActions } from "../../../utils/jobsAdmin.js";
import { CloseVacancySheet } from "../../jobs/desk/CloseVacancySheet";
import { Sheet } from "../../jobs/desk/Sheet";
import { ShareJobButton } from "../../jobs/ShareJobButton";

const btn = { padding: "4px 10px" };
const danger = { ...btn, color: "#b91c1c", borderColor: "#fecaca" };

export function JobActions({ job, businesses = [], onEdit, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sheet, setSheet] = useState(null); // { kind: "filled" | "closed" | "delete" | "assign", apps }
  const can = adminJobActions(job.state);

  const run = async (fn) => {
    setBusy(true); setError("");
    try { await fn(); } catch (e) {
      console.error("[jobs-admin] job action failed:", e);
      setError("Didn't work: " + (e.message || e));
    }
    setBusy(false);
  };
  const status = (s, action) => run(async () => { await setJobStatusAsAdmin(job.id, s, adminUid(), action); onChanged(false); });
  // Applicants are read again so nobody who applied a minute ago is missed.
  const open = (kind) => run(async () => setSheet({ kind, apps: await loadApplicants(job.id) }));
  const done = (deleted) => { setSheet(null); onChanged(deleted); };

  return (
    <div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button type="button" className="btn-sm btn-out" style={btn} disabled={busy} onClick={() => onEdit(job.id)}>Edit</button>
        {job.state === "draft" && <button type="button" className="btn-sm btn-out" style={{ ...btn, color: "#15803d" }} disabled={busy} onClick={() => run(async () => { await publishDraft(job.id); onChanged(false); })}>{job.unassigned ? "Go live as TIN Careers" : "Go live"}</button>}
        {job.unassigned && <button type="button" className="btn-sm btn-out" style={{ ...btn, color: "#7c3aed" }} disabled={busy} onClick={() => open("assign")}>Assign to business</button>}
        {can.pause && <button type="button" className="btn-sm btn-out" style={btn} disabled={busy} onClick={() => status("paused", "paused")}>Pause</button>}
        {can.resume && <button type="button" className="btn-sm btn-out" style={btn} disabled={busy} onClick={() => status("live", "resumed")}>Resume</button>}
        {can.close && <button type="button" className="btn-sm btn-out" style={{ ...btn, color: "#1d4ed8" }} disabled={busy} onClick={() => open("filled")}>Filled</button>}
        {can.close && <button type="button" className="btn-sm btn-out" style={{ ...btn, color: "#b45309" }} disabled={busy} onClick={() => open("closed")}>Close</button>}
        {can.reopen && <button type="button" className="btn-sm btn-out" style={btn} disabled={busy} onClick={() => status("live", "reopened")}>Reopen</button>}
        {job.state === "open" && <ShareJobButton job={normaliseJob(job.raw)} label="Share / poster" className="btn-sm btn-out" style={btn} />}
        <button type="button" className="btn-sm btn-out" style={danger} disabled={busy} onClick={() => open("delete")}>Delete</button>
      </div>
      {error && <div role="alert" style={{ color: "#b91c1c", fontSize: 11, marginTop: 4 }}>⚠ {error}</div>}
      {(sheet?.kind === "filled" || sheet?.kind === "closed") && <CloseVacancySheet startAs={sheet.kind} job={normaliseJob(job.raw)} apps={sheet.apps} employerUid={adminUid()} asAdmin onClose={() => setSheet(null)} onDone={() => done(false)} />}
      {sheet?.kind === "delete" && <DeleteSheet job={job} apps={sheet.apps} onClose={() => setSheet(null)} onDone={() => done(true)} />}
      {sheet?.kind === "assign" && <AssignSheet job={job} apps={sheet.apps} businesses={businesses} onClose={() => setSheet(null)} onDone={() => done(false)} />}
    </div>
  );
}

// Unassigned TIN job → a business. One all-or-nothing batch (lib/jobsAdmin.js
// assignJob): on any error nothing has moved, and the error is shown.
function AssignSheet({ job, apps, businesses, onClose, onDone }) {
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const confirm = async () => {
    setBusy(true); setError("");
    try { setResult(await assignJob(job.id, target, adminUid())); } catch (e) {
      console.error("[jobs-admin] assign failed:", e);
      setError("Not assigned — nothing was changed. " + (e.message || e));
    }
    setBusy(false);
  };
  const name = target?.businessLabel || target?.name || "this business";
  return (
    <Sheet title={`Assign “${job.title}”`} onClose={result ? onDone : onClose}>
      {result ? (
        <>
          <div style={{ fontSize: 14, color: "var(--t1)", lineHeight: 1.5 }}>
            ✅ Assigned to <b>{result.businessName || name}</b>, with {result.moved} application{result.moved === 1 ? "" : "s"}. It now shows in their Employer Desk, tagged “Posted by TIN Admin”{job.state === "draft" ? ", still as a draft (“Not live yet”) until you make it live" : ""}.
          </div>
          <button type="button" className="btn-sm" onClick={onDone} style={{ background: "var(--acc)", color: "#fff", minHeight: 44, marginTop: 14, width: "100%" }}>Done</button>
        </>
      ) : !target ? (
        <BusinessPicker businesses={businesses} onPick={setTarget} />
      ) : (
        <>
          <div style={{ fontSize: 14, color: "var(--t1)", lineHeight: 1.5 }}>
            Move this job to <b>{name}</b>? It keeps the same job link{job.state === "draft" ? " and stays a draft" : " and stays live"}.
            {" "}{apps.length} application{apps.length === 1 ? "" : "s"} move{apps.length === 1 ? "s" : ""} with it; candidates will see {name} as the employer.
          </div>
          {error && <div role="alert" style={{ fontSize: 13, color: "#b91c1c", background: "#fff0f0", border: "1px solid #fecaca", borderRadius: 8, padding: "8px 10px", marginTop: 10 }}>⚠ {error}</div>}
          <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
            <button type="button" className="btn-sm" disabled={busy} onClick={confirm} style={{ background: "#7c3aed", color: "#fff", minHeight: 44, flex: 1 }}>{busy ? "Assigning…" : `Assign to ${name}`}</button>
            <button type="button" className="btn-sm btn-out" disabled={busy} onClick={() => { setTarget(null); setError(""); }} style={{ minHeight: 44 }}>Change</button>
          </div>
        </>
      )}
    </Sheet>
  );
}

function DeleteSheet({ job, apps, onClose, onDone }) {
  const [note, setNote] = useState(defaultNote("closed", job.raw.lane));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const n = closePlan(apps, "closed").close.length;
  const confirm = async () => {
    setBusy(true); setError("");
    try { await deleteJob(job.id, adminUid(), note); onDone(); } catch (e) {
      console.error("[jobs-admin] delete failed:", e);
      setError("Couldn't delete the job: " + (e.message || e));
      setBusy(false);
    }
  };
  return (
    <Sheet title={`Delete “${job.title}”`} onClose={onClose}>
      <div style={{ fontSize: 14, color: "var(--t1)", lineHeight: 1.5 }}>
        The job is removed for good. <b>This can't be undone.</b> {job.employer || "The employer"} will no longer see it or
        its {apps.length} application{apps.length === 1 ? "" : "s"}, including contacts already unlocked. Applicants keep it in their own list.
      </div>
      {n > 0 && (
        <>
          <div style={{ fontSize: 14, color: "var(--t1)", fontWeight: 700, marginTop: 12 }}>{n} open application{n === 1 ? "" : "s"} will be closed with this message:</div>
          <textarea className="fta" rows={4} value={note} onChange={e => setNote(e.target.value)} style={{ marginTop: 8 }} aria-label="Message to applicants" />
        </>
      )}
      <div style={{ fontSize: 12, color: "var(--t3)", marginTop: 10 }}>To stop applications but keep the records, use Close instead.</div>
      {error && <div role="alert" style={{ fontSize: 13, color: "#b91c1c", marginTop: 8 }}>⚠ {error}</div>}
      <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
        <button type="button" className="btn-sm" disabled={busy} onClick={confirm} style={{ background: "#b91c1c", color: "#fff", minHeight: 44, flex: 1 }}>{busy ? "Deleting…" : "Delete job for good"}</button>
        <button type="button" className="btn-sm btn-out" disabled={busy} onClick={onClose} style={{ minHeight: 44 }}>Cancel</button>
      </div>
    </Sheet>
  );
}
