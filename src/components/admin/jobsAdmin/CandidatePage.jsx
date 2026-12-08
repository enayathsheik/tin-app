// TIN Jobs Admin → one candidate: everything TIN has saved about them —
// contact, what's missing, resume, full profile, account, consent, every
// other stored field, and every job they applied to (with stage, shortlist
// and the CV sent for that job). Read-only.
import { useEffect, useState } from "react";
import { loadContacts } from "../../../lib/jobsAdmin";
import { adminLoadConsents } from "../../../lib/consent";
import { applicantRow, laneText, otherDetails, seekerConsent, whatsappLink } from "../../../utils/jobsAdmin.js";
import { stageLabel } from "../../../utils/applications.js";
import { tinProfileLines } from "../../../utils/jobProfile.js";
import { VISIBILITY, labelOf } from "../../../data/jobsTaxonomy.js";
import { BoxList } from "./ConsentsTab";
import { DataTable, Email, Facts, Phone, Pill, ResumeButton, WhatsApp } from "./bits";
import { dash, fmtDate, linkBtn, panel, panelTitle } from "./format";

const sub = { fontSize: 12, fontWeight: 700, color: "var(--t3)", margin: "12px 0 6px", textTransform: "uppercase", letterSpacing: 0.3 };
const muted = { color: "var(--t3)", fontSize: 13 };

export function CandidatePage({ seeker, jobsById, onOpenJob }) {
  const [contacts, setContacts] = useState({ uid: null, map: {}, error: "" });
  const [consent, setConsent] = useState({ uid: null, records: [], error: "" });
  useEffect(() => {
    let cancelled = false;
    loadContacts(seeker.applications.map(a => a.id))
      .then(map => { if (!cancelled) setContacts({ uid: seeker.uid, map, error: "" }); })
      .catch(e => {
        console.error("[jobs-admin] contacts failed:", e);
        if (!cancelled) setContacts({ uid: seeker.uid, map: {}, error: "Some resumes sent with applications couldn't be loaded." });
      });
    adminLoadConsents(seeker.uid)
      .then(records => { if (!cancelled) setConsent({ uid: seeker.uid, records, error: "" }); })
      .catch(e => {
        console.error("[jobs-admin] consents failed:", e);
        if (!cancelled) setConsent({ uid: seeker.uid, records: [], error: "Couldn't load consent records: " + (e.message || e) });
      });
    return () => { cancelled = true; };
  }, [seeker]);
  const loaded = contacts.uid === seeker.uid;
  const rows = seeker.applications.map(a => ({
    ...applicantRow(a, null, loaded ? contacts.map[a.id] : null, stageLabel),
    job: jobsById[a.jobId] || null,
  }));
  const pay = (v) => (v ? <>{v}{seeker.payHidden && <span style={{ color: "var(--t3)" }}> · hidden from employers</span>}</> : "");
  // Only "Function" isn't shown by its own row below.
  const functions = tinProfileLines(seeker.snapshot).filter(([k]) => k === "Function");
  const noProfileText = seeker.applications.length ? "No job profile — applied only" : "No job profile yet";
  const sc = consent.uid === seeker.uid ? seekerConsent(consent.records) : undefined;
  const other = otherDetails(seeker.raw);

  return (
    <div style={{ maxWidth: 1000 }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginBottom: 8 }}>
        <div className="admin-title" style={{ marginBottom: 0 }}>{seeker.name}</div>
        <Pill kind={seeker.profile}>{seeker.profile}</Pill>
        <ResumeButton resume={seeker.resume} label="View / Download resume" />
      </div>
      {seeker.missing.length > 0 && (
        <div style={{ color: "#b45309", background: "#fffbeb", borderRadius: 8, padding: "6px 10px", fontSize: 13, marginBottom: 14, display: "inline-block" }}>
          Missing: {seeker.missing.join(", ")}
        </div>
      )}

      <div style={panel}>
        <div style={panelTitle}>Contact</div>
        <Facts rows={[
          ["Mobile", <span key="p"><Phone value={seeker.phone} /><WhatsApp href={whatsappLink(seeker.phone, seeker.name)} /></span>],
          ["Email", <Email key="e" value={seeker.email} />],
          ["City", dash(seeker.city)],
          ["Works in", seeker.areas],
        ]} />
      </div>

      <div style={panel}>
        <div style={panelTitle}>Profile</div>
        {!seeker.hasProfile && <div style={{ ...muted, marginBottom: 8 }}>{noProfileText}</div>}
        <Facts rows={[
          ["Lane", dash(laneText(seeker.lane))],
          ["Role / trade", dash(seeker.roleText)],
          ...functions,
          ["Experience", seeker.experienceYears !== "" ? `${seeker.experienceYears} ${seeker.experienceYears === "1" ? "year" : "years"}` : "—"],
          ["Skills", dash(seeker.skills.join(", "))],
          ["Looking for", dash(seeker.lookingFor.join(", "))],
          ["Availability", dash(seeker.availability)],
          ["Languages", dash(seeker.languages)],
          ["Education", dash(seeker.education)],
          ["Work history", seeker.history.length ? seeker.history.map((h, i) => <div key={i}>{h}</div>) : "—"],
          ["Work done", dash(seeker.projects)],
          ["Expected pay", pay(seeker.expectedPay) || "—"],
          ["Current pay", pay(seeker.currentPay)],
          ["Shown pay to employers", seeker.hasProfile ? (seeker.showPay ? "Yes" : "No") : "—"],
          ["Profile visibility", labelOf(VISIBILITY, seeker.visibility) || (seeker.hasProfile ? "" : "—")],
          ["Employers can find and call", seeker.openToEmployers === null ? (seeker.hasProfile ? "Not asked yet" : "—") : seeker.openToEmployers ? "Yes" : "No"],
          [seeker.hasProfile ? "Profile created" : "Joined", fmtDate(seeker.created)],
          ["Profile last updated", seeker.hasProfile ? fmtDate(seeker.updated) : ""],
        ]} />
      </div>

      <div style={panel}>
        <div style={panelTitle}>Account</div>
        {seeker.raw.user ? (
          <Facts rows={[
            ["Account role", dash(seeker.accountRole)],
            ["Sign-up method", dash(seeker.signUpMethod)],
            ["Account email", seeker.accountEmail ? <Email key="ae" value={seeker.accountEmail} /> : "—"],
            ["TIN handle", seeker.handle
              ? <a key="h" href={`/@${seeker.handle}`} target="_blank" rel="noreferrer" style={{ color: "var(--acc)" }}>@{seeker.handle}</a> : "—"],
            ["Account created", fmtDate(seeker.accountCreated)],
            ["Last login", seeker.lastLogin ? fmtDate(seeker.lastLogin) : ""],
          ]} />
        ) : <div style={muted}>No account record (users doc) found for this person.</div>}
      </div>

      <div style={panel}>
        <div style={panelTitle}>Consent</div>
        {consent.error ? <div role="alert" style={{ color: "#b91c1c", fontSize: 13 }}>⚠ {consent.error}</div>
          : sc === undefined ? <div style={muted}>Loading…</div>
          : sc === null ? <div style={muted}>No consent recorded yet.</div>
          : <>
            <Facts rows={[
              ["Data-sharing consent", sc.dataShare ? <Pill key="d" kind="open">Given</Pill> : <Pill key="d" kind="rejected">Not given</Pill>],
              ["Boxes", <BoxList key="b" role="jobseeker" boxes={sc.boxes} />],
              ["Last saved", fmtDate(sc.at)],
              ["Terms version", sc.termsVersion],
              ["From", sc.source],
              ["Language", sc.language],
            ]} />
            {sc.history.length > 1 && <>
              <div style={sub}>History ({sc.history.length})</div>
              {sc.history.map(h => (
                <div key={h.id} style={{ fontSize: 12, color: "var(--t2)" }}>{fmtDate(h.at)} · {h.source} · data sharing {h.dataShare ? "given" : "not given"}</div>
              ))}
            </>}
          </>}
      </div>

      <div style={panelTitle}>Jobs applied ({seeker.applied}) · shortlisted {seeker.shortlisted} {seeker.shortlisted === 1 ? "time" : "times"}</div>
      {contacts.error && <div role="alert" style={{ color: "#b91c1c", fontSize: 12, marginBottom: 6 }}>⚠ {contacts.error}</div>}
      <DataTable rows={rows} rowKey={r => r.id} empty="Hasn't applied to any job yet." minWidth={760} columns={[
        ["Job", r => (r.job
          ? <button type="button" style={linkBtn} onClick={() => onOpenJob(r.job.id)}>{r.job.title}</button>
          : <>{dash(r.app.jobSnapshot?.title)} <span style={{ color: "var(--t3)" }}>(job removed)</span></>)],
        ["Employer", r => dash(r.job?.employer || r.app.jobSnapshot?.businessName)],
        ["City", r => dash(r.job?.city || r.app.jobSnapshot?.city)],
        ["Applied", r => (r.fromSearch ? <>{fmtDate(r.appliedOn)}<div style={{ fontSize: 11, color: "var(--t3)" }}>found in search</div></> : fmtDate(r.appliedOn))],
        ["Stage", r => r.stageLabel],
        ["Shortlisted", r => (r.isShortlisted ? <Pill kind="open">Yes</Pill> : "No")],
        ["Resume sent", r => (r.app.hasCv && !loaded ? "…" : <ResumeButton resume={r.resume} />)],
      ]} />

      <div style={{ ...panel, marginTop: 14 }}>
        <div style={panelTitle}>Other details</div>
        {other.length ? other.map(g => (
          <div key={g.doc}>
            <div style={sub}>{g.label}</div>
            <Facts rows={g.rows} />
          </div>
        )) : <div style={muted}>Nothing else is stored.</div>}
      </div>
    </div>
  );
}
