// TIN Jobs Admin → "Post job for a business" / "Post job (no business yet)":
// the SAME Post-a-job form employers use (PostJobPage in its onBehalf mode).
// For a business: pick an approved business account first; the job is saved
// with the business as owner (lib/jobsPost.js createJobForBusiness). With no
// business: TIN Careers, live or draft (createUnassignedJob).
// firestore.rules adminJobCreateOk checks both.
import { useState } from "react";
import { PostJobPage } from "../../../pages/PostJobPage";
import { loadBusinessAccount } from "../../../lib/jobsPost";
import { matchesSearch, postableBusinesses } from "../../../utils/jobsAdmin.js";
import { dash } from "./format";

export function AdminPostJob({ user, businesses, unassigned = false, onDone }) {
  const [target, setTarget] = useState(null);
  if (unassigned) return <PostJobPage user={user} onBehalf={{ target: null, unassigned: true, onDone }} />;
  if (target) {
    return (
      <div>
        <button type="button" className="btn-sm btn-out" style={{ marginBottom: 10 }} onClick={() => setTarget(null)}>Change business</button>
        <PostJobPage key={target.uid} user={user} onBehalf={{ target, onDone }} />
      </div>
    );
  }
  return (
    <div style={{ maxWidth: 720 }}>
      <div className="admin-title">Post job for a business</div>
      <div className="admin-sub">The job shows in their Employer Desk as their own, tagged “Posted by TIN Admin”.</div>
      <BusinessPicker businesses={businesses} onPick={setTarget} />
    </div>
  );
}

// Searchable list of approved (verified) businesses with a TIN account.
// onPick gets the account: users/{uid} data + uid + name.
export function BusinessPicker({ businesses, onPick, disabled = false }) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const options = postableBusinesses(businesses);
  const shown = options.filter(b => !q || matchesSearch([b.business, b.contact, b.phone, b.email, b.city].join(" "), q)).slice(0, 30);

  const pick = async (b) => {
    setBusy(b.uid); setError("");
    try {
      const acc = await loadBusinessAccount(b.uid);
      if (!acc) throw new Error("This business account no longer exists.");
      await onPick({ ...acc, name: acc.name || b.contact || b.business, businessLabel: b.business || acc.name || "" });
    } catch (e) {
      console.error("[jobs-admin] load business failed:", e);
      setError("Couldn't open this business: " + (e.message || e));
    }
    setBusy("");
  };

  return (
    <div>
      <div style={{ fontSize: 12, color: "var(--t3)", marginTop: 6 }}>Only approved (verified) businesses with a TIN account are listed.</div>
      <input className="fi" type="search" autoFocus aria-label="Search businesses" placeholder="Search business, owner, mobile, city…" value={q} onChange={e => setQ(e.target.value)} style={{ margin: "10px 0" }} />
      {error && <div role="alert" style={{ color: "#b91c1c", fontSize: 13, marginBottom: 8 }}>⚠ {error}</div>}
      {!options.length ? <div style={{ color: "var(--t3)", padding: 16 }}>No approved businesses yet.</div>
        : !shown.length ? <div style={{ color: "var(--t3)", padding: 16 }}>No business matches “{q}”.</div>
        : (
          <div style={{ display: "grid", gap: 6, maxHeight: 420, overflowY: "auto" }}>
            {shown.map(b => (
              <button key={b.key} type="button" disabled={!!busy || disabled} onClick={() => pick(b)}
                style={{ textAlign: "left", padding: "10px 12px", borderRadius: 8, border: "1px solid var(--b2)", background: "#fff", cursor: "pointer", fontFamily: "inherit" }}>
                <div style={{ fontWeight: 700, fontSize: 14, color: "var(--t1)" }}>{b.business || b.contact || "(no name)"}{busy === b.uid ? " — opening…" : ""}</div>
                <div style={{ fontSize: 12, color: "var(--t3)" }}>{[dash(b.contact), b.city, b.phone].filter(x => x && x !== "—").join(" · ")}</div>
              </button>
            ))}
            {options.length > shown.length && !q && <div style={{ fontSize: 12, color: "var(--t3)" }}>Showing 30 of {options.length}. Type to search.</div>}
          </div>
        )}
    </div>
  );
}
