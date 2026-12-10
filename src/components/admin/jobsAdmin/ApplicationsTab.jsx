// TIN Jobs Admin → All Applications: every application on TIN, filtered by
// job, business, stage and date, with Excel export of what's shown.
import { loadContacts, resumeLinks } from "../../../lib/jobsAdmin";
import { APPLICATION_FILTER, STAGE_OPTIONS, applicationExport, applicationRow, distinct, filterRows } from "../../../utils/jobsAdmin.js";
import { exportSheets } from "../../../utils/exportExcel";
import { DataTable, Email, FilterBar, Phone, Pill, ResumeButton } from "./bits";
import { StageMove } from "./StageMove";
import { dash, fmtDate, linkBtn } from "./format";

export function ApplicationsTab({ rows: all, f, set, seekersById, onOpenJob, onOpenCandidate, onMoved }) {
  const rows = filterRows(all, f, APPLICATION_FILTER);
  // Jobs to pick from: only the chosen business's, once one is chosen.
  const jobs = [...new Map(filterRows(all, { business: f.business }, APPLICATION_FILTER)
    .map(r => [r.jobId, [r.jobId, f.business ? r.jobTitle : [r.jobTitle, r.business].filter(Boolean).join(" · ")]])).values()]
    .sort((a, b) => a[1].localeCompare(b[1]));
  const change = (next) => set(next.business !== f.business ? { ...next, job: "" } : next);

  // Contacts are read again for the export, so every row has its own.
  const doExport = async () => {
    const contacts = await loadContacts(rows.map(r => r.id));
    const full = rows.map(r => applicationRow(r.app, r.job, seekersById[r.uid], contacts[r.id]));
    const links = await resumeLinks(full.map(r => r.resume));
    exportSheets([{ name: "Applications", rows: full.map((r, i) => applicationExport(r, links[i])) }], "tin-applications");
  };

  return (
    <>
      <FilterBar f={f} set={change} searchHint="Search candidate, mobile, email, job…" businesses={distinct(all.map(r => r.business))} jobs={jobs}
        statuses={STAGE_OPTIONS} statusLabel="All stages" dateLabel="Applied" count={rows.length} total={all.length} onExport={doExport} />
      <DataTable rows={rows} rowKey={r => r.id} empty="No applications found." minWidth={1300} columns={[
        ["Candidate", r => (seekersById[r.uid] ? <button type="button" style={linkBtn} onClick={() => onOpenCandidate(r.uid)}>{r.name}</button> : r.name)],
        ["Job", r => (r.job ? <button type="button" style={linkBtn} onClick={() => onOpenJob(r.jobId)}>{r.jobTitle}</button> : <>{r.jobTitle}<div style={{ fontSize: 11, color: "var(--t3)" }}>job deleted</div></>)],
        ["Business", r => dash(r.business)],
        ["Stage", r => <>{r.stageLabel}{r.byAdmin && <div style={{ fontSize: 11, color: "#7c3aed" }}>by TIN admin, {fmtDate(r.stageAt)}</div>}</>],
        ["Action", r => <StageMove app={r.app} job={r.job} onMoved={onMoved} />],
        ["Applied", r => <>{fmtDate(r.appliedOn)}{r.fromSearch && <div style={{ fontSize: 11, color: "var(--t3)" }}>found in search</div>}</>],
        ["Shortlisted", r => (r.isShortlisted ? <Pill kind="open">Yes</Pill> : "No")],
        ["Mobile", r => <Phone value={r.phone} />],
        ["Email", r => <Email value={r.email} />],
        ["City", r => dash(r.city)],
        ["Role / trade", r => dash(r.roleText)],
        ["Resume", r => <ResumeButton resume={r.resume} />],
      ]} />
    </>
  );
}
