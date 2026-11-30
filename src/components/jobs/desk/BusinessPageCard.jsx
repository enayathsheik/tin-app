// Part D: "Your business page" on the Employer Desk — the store page is the
// business profile now that the old retailer dashboard is off. Shown only
// for an account with a linked store (user.storeId, set by the TIN admin).
// One read: the store doc, for its name and whether this account may edit it.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../../../firebase/config";
import { card } from "../jobsStyle";

export function BusinessPageCard({ user }) {
  const storeId = typeof user?.storeId === "string" ? user.storeId : "";
  const [store, setStore] = useState(null);

  useEffect(() => {
    if (!storeId) return;
    let cancelled = false;
    getDoc(doc(db, "stores", storeId))
      .then(snap => { if (!cancelled && snap.exists()) setStore({ id: snap.id, ...snap.data() }); })
      .catch(e => console.warn("[desk] business page load failed:", e));
    return () => { cancelled = true; };
  }, [storeId]);

  if (!storeId) return null;
  const canEdit = !!store && store.contributorId === user.uid;
  const link = { fontSize: 13, fontWeight: 700, color: "var(--acc)", textDecoration: "none", whiteSpace: "nowrap" };
  return (
    <div style={{ ...card, padding: "12px 14px", marginBottom: 14, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
      <div style={{ fontSize: 22 }}>🏪</div>
      <div style={{ flex: 1, minWidth: 160 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "var(--t3)", textTransform: "uppercase", letterSpacing: ".06em" }}>Your business page</div>
        <div style={{ fontWeight: 700, fontSize: 15, color: "var(--t1)" }}>{store?.storeName || "Your business"}</div>
        <div style={{ fontSize: 12, color: "var(--t3)" }}>Job seekers see this page next to your jobs.</div>
      </div>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
        <Link to={`/store/${storeId}`} style={link}>View page →</Link>
        {canEdit && <Link to={`/store/${storeId}/edit`} style={link}>✎ Edit profile</Link>}
      </div>
    </div>
  );
}
