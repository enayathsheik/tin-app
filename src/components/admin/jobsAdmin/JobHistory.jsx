// TIN Jobs Admin → one job → "Admin history": what the super admin did to this
// job. Private (firestore.rules) — the business and the public never see it.
import { useEffect, useState } from "react";
import { JOB_LOG_MAX, loadJobLog } from "../../../lib/jobLog";
import { jobLogText } from "../../../utils/jobLog.js";
import { toDate } from "../../../utils/jobsAdmin.js";
import { panel, panelTitle } from "./format";

const when = (v) => toDate(v)?.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) || "—";

// `job` is a new object after every reload, so the list follows each action.
export function JobHistory({ job }) {
  const [log, setLog] = useState({ rows: null, error: "" });
  useEffect(() => {
    let cancelled = false;
    loadJobLog(job.id)
      .then(rows => { if (!cancelled) setLog({ rows, error: "" }); })
      .catch(e => {
        console.error("[jobs-admin] job history failed:", e);
        if (!cancelled) setLog({ rows: null, error: "Couldn't load the admin history: " + (e.message || e) });
      });
    return () => { cancelled = true; };
  }, [job]);
  return (
    <div style={panel}>
      <div style={panelTitle}>Admin history <span style={{ fontWeight: 400, fontSize: 12, color: "var(--t3)" }}>· only you can see this</span></div>
      {log.error ? <div role="alert" style={{ color: "#b91c1c", fontSize: 12 }}>⚠ {log.error}</div>
        : !log.rows ? <div style={{ color: "var(--t3)", fontSize: 13 }}>Loading…</div>
        : !log.rows.length ? <div style={{ color: "var(--t3)", fontSize: 13 }}>No admin actions recorded on this job.</div>
        : (
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: "var(--t1)", lineHeight: 1.7, maxHeight: 220, overflowY: "auto" }}>
            {log.rows.map(e => <li key={e.id}><span style={{ color: "var(--t3)" }}>{when(e.at)}</span> – {jobLogText(e)}</li>)}
            {log.rows.length === JOB_LOG_MAX && <li style={{ color: "var(--t3)" }}>Showing the latest {JOB_LOG_MAX}.</li>}
          </ul>
        )}
    </div>
  );
}
