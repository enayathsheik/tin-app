// Admin → TIN Jobs Admin → Consents (Dec 2026): consent records (append-only
// history), the contact-open log and delete-account requests, with a filter
// by user. Super admin only (firestore.rules). `users` = users docs from the
// admin load, for names.
import { useEffect, useMemo, useState } from "react";
import { adminLoadConsents, adminLoadDeletionRequests, adminLoadUnlocks } from "../../../lib/consent";
import { BOXES } from "../../../data/consent";
import { DataTable } from "./bits";

const fmtTime = (ts) => (ts?.toDate ? ts.toDate() : null)?.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) || "—";
const h3 = { fontSize: 15, fontWeight: 800, margin: "18px 0 8px", color: "var(--t1)" };
const SHORT = { terms: "Terms", dataShare: "Share contact", address: "Address", salary: "Salary", alerts: "Alerts", adult: "18+",
  shareRecruiter: "Share recruiter", undertaking: "Undertaking", genuine: "Genuine", authorised: "Authorised" };

export function BoxList({ role, boxes = {} }) {
  const kind = role === "employer" ? "employer" : "seeker";
  return (
    <span style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
      {BOXES[kind].map(b => (
        <span key={b.key} style={{ fontSize: 11, padding: "1px 6px", borderRadius: 6, background: boxes[b.key] ? "#dcfce7" : "#fee2e2", color: boxes[b.key] ? "#15803d" : "#b91c1c" }}>
          {boxes[b.key] ? "✓" : "✗"} {SHORT[b.key]}
        </span>
      ))}
    </span>
  );
}

export function ConsentsTab({ users = [] }) {
  const [input, setInput] = useState("");
  const [uid, setUid] = useState("");
  const [data, setData] = useState({ key: null, consents: [], unlocks: [], deletions: [], error: "" });

  const byUid = useMemo(() => Object.fromEntries(users.map(u => [u.id, u])), [users]);
  const who = (id) => {
    const u = byUid[id];
    return u ? <><b>{u.name || "—"}</b><div style={{ fontSize: 11, color: "var(--t3)" }}>{u.email || u.phone || id}</div></> : <span style={{ fontSize: 11 }}>{id}</span>;
  };

  useEffect(() => {
    let cancelled = false;
    Promise.all([adminLoadConsents(uid), adminLoadUnlocks(uid), adminLoadDeletionRequests()])
      .then(([consents, unlocks, deletions]) => { if (!cancelled) setData({ key: uid, consents, unlocks, deletions, error: "" }); })
      .catch(e => { console.error("[admin] consents load failed:", e); if (!cancelled) setData(d => ({ ...d, key: uid, error: "Couldn't load: " + (e.message || e) })); });
    return () => { cancelled = true; };
  }, [uid]);

  // Filter: a uid, or an email / phone / name of a known user.
  const apply = () => {
    const q = input.trim().toLowerCase();
    if (!q) { setUid(""); return; }
    const hit = users.find(u => u.id === input.trim() || (u.email || "").toLowerCase() === q || (u.phone || "").replace(/\D/g, "").endsWith(q.replace(/\D/g, "") || "_") || (u.name || "").toLowerCase() === q);
    setUid(hit ? hit.id : input.trim());
  };
  const loading = data.key !== uid;
  const deletions = uid ? data.deletions.filter(d => d.uid === uid) : data.deletions;

  return (
    <div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <input value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === "Enter") apply(); }}
          placeholder="Filter by user: email, phone, exact name or uid" style={{ flex: "1 1 260px", padding: "8px 10px", fontSize: 13 }} />
        <button type="button" className="btn-sm btn-out" onClick={apply}>Filter</button>
        {uid && <button type="button" className="btn-sm btn-out" onClick={() => { setInput(""); setUid(""); }}>Clear</button>}
        <span style={{ fontSize: 12, color: "var(--t3)" }}>{uid ? <>Showing: {who(uid)}</> : "Latest 300 of each"}</span>
      </div>
      {data.error && <div role="alert" style={{ color: "#b91c1c", fontSize: 13, marginTop: 8 }}>⚠ {data.error}</div>}
      {loading ? <div style={{ padding: 16, color: "var(--t3)" }}>Loading…</div> : <>
        <div style={h3}>Delete-account requests ({deletions.length})</div>
        <DataTable rowKey={r => r.id} rows={deletions} minWidth={500} empty="No requests."
          columns={[["User", r => who(r.uid)], ["Asked", r => fmtTime(r.createdAt)], ["Status", r => r.status]]} />

        <div style={h3}>Consent records ({data.consents.length})</div>
        <DataTable rowKey={r => r.id} rows={data.consents} minWidth={900} empty="No consent records."
          columns={[
            ["When", r => fmtTime(r.createdAt)],
            ["User", r => who(r.uid)],
            ["Role", r => <>{r.role}{r.businessName ? <div style={{ fontSize: 11, color: "var(--t3)" }}>{r.businessName}</div> : null}</>],
            ["Boxes", r => <BoxList role={r.role} boxes={r.boxes} />],
            ["Terms v.", r => r.termsVersion],
            ["Lang", r => r.language],
            ["From", r => (r.source === "privacy_page" ? "Privacy page" : "Consent screen")],
          ]} />

        <div style={h3}>Contact-details opened ({data.unlocks.length})</div>
        <DataTable rowKey={r => r.id} rows={data.unlocks} minWidth={800} empty="No contact details opened yet."
          columns={[
            ["When", r => fmtTime(r.createdAt)],
            ["Employer", r => who(r.employerUid)],
            ["Candidate", r => who(r.candidateUid)],
            ["Job", r => <a href={`/jobs/${r.jobId}`} target="_blank" rel="noreferrer" style={{ color: "var(--acc)" }}>{r.jobId}</a>],
            ["Business", r => (r.businessId ? <a href={`/store/${r.businessId}`} target="_blank" rel="noreferrer" style={{ color: "var(--acc)" }}>{r.businessId}</a> : "—")],
          ]} />
      </>}
    </div>
  );
}
