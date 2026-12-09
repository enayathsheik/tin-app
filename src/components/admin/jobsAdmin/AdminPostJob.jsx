// TIN Jobs Admin → "Post job for a business": pick an approved business
// account, then the SAME Post-a-job form employers use (PostJobPage in its
// onBehalf mode). The job is saved with the business as owner
// (lib/jobsPost.js createJobForBusiness; firestore.rules adminJobCreateOk).
import { useState } from "react";
import { PostJobPage } from "../../../pages/PostJobPage";
import { loadBusinessAccount } from "../../../lib/jobsPost";
import { matchesSearch, postableBusinesses } from "../../../utils/jobsAdmin.js";
import { dash } from "./format";

export function AdminPostJob({ user, businesses, onDone }) {
  const [q, setQ] = useState("");
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const options = postableBusinesses(businesses);
  const shown = options.filter(b => !q || matchesSearch([b.business, b.contact, b.phone, b.email, b.city].join(" "), q)).slice(0, 30);

  const pick = async (b) => {
    setBusy(b.uid); setError("");
    try {
      const acc = await loadBusinessAccount(b.uid);
      if (!acc) throw new Error("This business account no longer exists.");
      setTarget({ ...acc, name: acc.name || b.contact || b.business });
    } catch (e) {
      console.error("[jobs-admin] load business failed:", e);
      setError("Couldn't open this business: " + (e.message || e));
    }
    setBusy("");
  };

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
      <div className="admin-sub">Only approved (verified) businesses with a TIN account are listed. The job shows in their Employer Desk as their own, tagged “Posted by TIN Admin”.</div>
      <input className="fi" type="search" autoFocus aria-label="Search businesses" placeholder="Search business, owner, mobile, city…" value={q} onChange={e => setQ(e.target.value)} style={{ margin: "10px 0" }} />
      {error && <div role="alert" style={{ color: "#b91c1c", fontSize: 13, marginBottom: 8 }}>⚠ {error}</div>}
      {!options.length ? <div style={{ color: "var(--t3)", padding: 16 }}>No approved businesses yet.</div>
        : !shown.length ? <div style={{ color: "var(--t3)", padding: 16 }}>No business matches “{q}”.</div>
        : (
          <div style={{ display: "grid", gap: 6 }}>
            {shown.map(b => (
              <button key={b.key} type="button" disabled={!!busy} onClick={() => pick(b)}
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
