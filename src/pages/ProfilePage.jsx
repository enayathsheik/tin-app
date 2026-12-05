import { useEffect, useState } from "react";
import { collection, doc, getDocs, query, updateDoc, where } from "firebase/firestore";
import { db } from "../firebase/config";
import { CONTRIBUTOR_LEVELS, ROLES } from "../data/constants";
import { getLevel } from "../utils/helpers";
import { canChangeHandle, checkHandleAvailable, claimHandle, isReservedHandle, isValidHandleFormat } from "../utils/handles";
import { CreateOrganizationSection } from "../components/profile/CreateOrganizationSection";
import { Link } from "react-router-dom";
import { isTakenDown, jobBadge } from "../utils/jobModeration.js";
import { safeHref, socialHref } from "../utils/links.js";

export function ProfilePage({ user, onUpdateUser, showJobPosts = true }) {
  const lv = getLevel(user.points);
  const nextLv = CONTRIBUTOR_LEVELS.find(l => l.min > user.points);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [myJobs, setMyJobs] = useState(null); // null = loading

  // A short summary only — applicants are managed in the Employer Desk.
  useEffect(() => {
    if (!showJobPosts) { setMyJobs([]); return; }
    if (!user?.uid) { setMyJobs([]); return; }
    const load = async () => {
      try {
        const snap = await getDocs(query(collection(db, "jobListings"), where("postedByUid", "==", user.uid)));
        const listings = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        listings.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        setMyJobs(listings);
      } catch (e) {
        console.error("[profile] Failed to load job posts:", e);
        setMyJobs([]);
      }
    };
    load();
  }, [user?.uid]);
  const [profileForm, setProfileForm] = useState({
    linkedin: user.linkedin || "",
    youtube: user.youtube || "",
    instagram: user.instagram || "",
    bio: user.bio || "",
    city: user.city || "",
    phone: user.phone || "",
    company: user.company || "",
    specialization: user.specialization || "",
  });

  const upd = (k, v) => setProfileForm(f => ({ ...f, [k]: v }));

  const [showHandleEdit, setShowHandleEdit] = useState(false);
  const [newHandle, setNewHandle] = useState(user.handle || "");
  const [newHandleStatus, setNewHandleStatus] = useState("idle"); // idle|checking|available|taken|invalid|reserved
  const [handleSaving, setHandleSaving] = useState(false);
  const [handleSaved, setHandleSaved] = useState(false);
  const [handleError, setHandleError] = useState(""); // Part D: shown inline, not alert()

  useEffect(() => {
    if (!showHandleEdit) return;
    const h = newHandle.trim().toLowerCase();
    if (!h || h === user.handle) { setNewHandleStatus("idle"); return; }
    if (!isValidHandleFormat(h)) { setNewHandleStatus("invalid"); return; }
    if (isReservedHandle(h)) { setNewHandleStatus("reserved"); return; }
    setNewHandleStatus("checking");
    const t = setTimeout(async () => {
      try {
        const ok = await checkHandleAvailable(h);
        setNewHandleStatus(ok ? "available" : "taken");
      } catch {
        setNewHandleStatus("invalid");
      }
    }, 400);
    return () => clearTimeout(t);
  }, [newHandle, showHandleEdit]);

  const handleChangeGate = canChangeHandle(user);

  const handleSaveHandle = async () => {
    if (newHandleStatus !== "available") return;
    setHandleSaving(true);
    setHandleError("");
    try {
      await claimHandle(user.uid, newHandle, {
        role: user.role, displayName: user.name, city: user.city || "", photoUrl: user.photoUrl || null,
        points: user.points, storesAdded: user.storesAdded, specialization: profileForm.specialization, categories: user.categories,
      }, user.handle);
      const changedAt = new Date().toISOString();
      await updateDoc(doc(db, "users", user.uid), { handle: newHandle, handleChangedAt: changedAt });
      if (onUpdateUser) onUpdateUser({ ...user, handle: newHandle, handleChangedAt: changedAt });
      setHandleSaved(true);
      setShowHandleEdit(false);
      setTimeout(() => setHandleSaved(false), 3000);
    } catch (e) {
      setHandleError(e.message || "Could not change handle. Please try again.");
    }
    setHandleSaving(false);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      if (user.uid) {
        await updateDoc(doc(db, "users", user.uid), profileForm);
      }
      if (onUpdateUser) onUpdateUser({ ...user, ...profileForm });
      setSaved(true);
      setEditing(false);
      setTimeout(() => setSaved(false), 3000);
    } catch(e) { console.log("Profile save error:", e); }
    setSaving(false);
  };

  const acts = [
    { text: `Added ${user.storesAdded || 1} store${(user.storesAdded || 1) > 1 ? "s" : ""} recently`, pts: `+${(user.storesAdded || 1) * 10} pts`, time: "Today" },
    { text: "Joined Trade Interface Network", pts: "Welcome!", time: "Account created" },
  ];

  return (
    <div className="prof-pg">
      <div className="prof-wrap">
        {/* L8: Privacy page link from the account screen. */}
        {/* Consent (Dec 2026): Profile → Privacy & Consent. */}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 12, fontSize: 12, marginBottom: 6 }}>
          <Link to="/account/privacy" style={{ color: "var(--acc)", fontWeight: 700 }}>🔒 Privacy &amp; Consent</Link>
          <Link to="/privacy" style={{ color: "var(--acc)", fontWeight: 700 }}>Privacy Policy</Link>
        </div>
        <div className="prof-hero">
          <div className="prof-top">
            <div className="prof-av">{user.name.charAt(0).toUpperCase()}</div>
            <div style={{flex:1}}>
              <div className="prof-name">{user.name}</div>
              <div className="prof-role">{ROLES.find(r => r.id === user.role)?.label || { jobseeker: "Job seeker", employer: "Business" }[user.role] || user.role}</div>
              <div className="prof-lbadge" style={{ background: lv.bg, color: lv.color, border: `1px solid ${lv.color}30` }}>◆ {lv.name} Contributor</div>
            </div>
            <button onClick={() => setEditing(!editing)} style={{padding:"6px 14px",borderRadius:8,background: editing?"#f5f5f5":"#080808",border:"1px solid #e0e0e0",color:editing?"#080808":"white",fontSize:12,fontWeight:700,cursor:"pointer",flexShrink:0}}>
              {editing ? "Cancel" : "✏️ Edit Profile"}
            </button>
          </div>

          {/* SOCIAL LINKS DISPLAY */}
          {!editing && (
            <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:16}}>
              {safeHref(user.linkedin||profileForm.linkedin) && <a href={safeHref(user.linkedin||profileForm.linkedin)} target="_blank" rel="noreferrer" style={{display:"flex",alignItems:"center",gap:5,padding:"5px 12px",borderRadius:20,background:"#EFF6FF",border:"1px solid #BFDBFE",color:"#1D4ED8",fontSize:12,fontWeight:700,textDecoration:"none"}}>🔗 LinkedIn</a>}
              {socialHref("instagram", user.instagram||profileForm.instagram) && <a href={socialHref("instagram", user.instagram||profileForm.instagram)} target="_blank" rel="noreferrer" style={{display:"flex",alignItems:"center",gap:5,padding:"5px 12px",borderRadius:20,background:"#FDF4FF",border:"1px solid #E9D5FF",color:"#7C3AED",fontSize:12,fontWeight:700,textDecoration:"none"}}>📸 Instagram</a>}
              {safeHref(user.youtube||profileForm.youtube) && <a href={safeHref(user.youtube||profileForm.youtube)} target="_blank" rel="noreferrer" style={{display:"flex",alignItems:"center",gap:5,padding:"5px 12px",borderRadius:20,background:"#FFF1F2",border:"1px solid #FECDD3",color:"#BE123C",fontSize:12,fontWeight:700,textDecoration:"none"}}>▶ YouTube</a>}
            </div>
          )}

          <CreateOrganizationSection user={user} />

          {/* EDIT FORM */}
          {editing && (
            <div style={{background:"#f8f8f8",borderRadius:12,padding:16,marginBottom:16,border:"1px solid #e0e0e0"}}>
              <div style={{fontFamily:"'Barlow Condensed',sans-serif",fontWeight:700,fontSize:15,color:"#080808",marginBottom:12}}>Edit Profile</div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:12}}>
                {[
                  ["Phone","phone","Your mobile number"],
                  ["City","city","Your city"],
                  ["Company / Firm","company","Company name"],
                  ["Specialization","specialization","e.g. Tiles, Plywood"],
                ].map(([label,key,ph]) => (
                  <div key={key}>
                    <div style={{fontSize:10,fontWeight:700,color:"#555",textTransform:"uppercase",letterSpacing:".06em",marginBottom:3}}>{label}</div>
                    <input className="fi" style={{fontSize:12}} placeholder={ph} value={profileForm[key]||""} onChange={e=>upd(key,e.target.value)} />
                  </div>
                ))}
              </div>
              <div style={{marginBottom:10}}>
                <div style={{fontSize:10,fontWeight:700,color:"#555",textTransform:"uppercase",letterSpacing:".06em",marginBottom:3}}>Bio / About</div>
                <textarea className="fta" rows={2} placeholder="Brief intro about yourself and your expertise..." value={profileForm.bio||""} onChange={e=>upd("bio",e.target.value)} style={{fontSize:12}} />
              </div>
              {/* ENRICHMENT SECTION */}
              <div style={{background:"#EFF6FF",border:"1px solid #BFDBFE",borderRadius:10,padding:12,marginBottom:10}}>
                <div style={{fontSize:11,fontWeight:700,color:"#1D4ED8",marginBottom:8}}>🔗 Profile Enrichment — Social & Professional Links</div>
                <div style={{display:"grid",gridTemplateColumns:"1fr",gap:8}}>
                  <div>
                    <div style={{fontSize:10,fontWeight:700,color:"#555",textTransform:"uppercase",letterSpacing:".06em",marginBottom:3}}>LinkedIn Profile URL</div>
                    <input className="fi" style={{fontSize:12}} placeholder="linkedin.com/in/yourname" value={profileForm.linkedin||""} onChange={e=>upd("linkedin",e.target.value)} />
                  </div>
                  <div>
                    <div style={{fontSize:10,fontWeight:700,color:"#555",textTransform:"uppercase",letterSpacing:".06em",marginBottom:3}}>Instagram Handle</div>
                    <input className="fi" style={{fontSize:12}} placeholder="@yourinstagram or instagram.com/yourname" value={profileForm.instagram||""} onChange={e=>upd("instagram",e.target.value)} />
                  </div>
                  <div>
                    <div style={{fontSize:10,fontWeight:700,color:"#555",textTransform:"uppercase",letterSpacing:".06em",marginBottom:3}}>YouTube Channel</div>
                    <input className="fi" style={{fontSize:12}} placeholder="youtube.com/@yourchannel or channel URL" value={profileForm.youtube||""} onChange={e=>upd("youtube",e.target.value)} />
                  </div>
                </div>
              </div>
              <button onClick={handleSave} disabled={saving} style={{padding:"9px 20px",borderRadius:8,background:"#e85a2a",border:"none",color:"white",fontSize:13,fontWeight:700,cursor:"pointer"}}>
                {saving?"Saving...":"Save Changes →"}
              </button>
              {saved && <span style={{marginLeft:10,color:"#16a34a",fontSize:13,fontWeight:600}}>✓ Saved!</span>}
            </div>
          )}

          <div className="prof-grid">
            <div className="prof-stat"><div className="prof-sv" style={{ color: "var(--acc)" }}>{user.points}</div><div className="prof-sl">Points</div></div>
            <div className="prof-stat"><div className="prof-sv">{user.storesAdded}</div><div className="prof-sl">Stores Added</div></div>
            <div className="prof-stat"><div className="prof-sv">{user.citiesCovered}</div><div className="prof-sl">Cities</div></div>
          </div>

          {/* TINIT ID / PUBLIC HANDLE */}
          <div style={{ background: "#f8f8f8", borderRadius: 12, padding: 14, marginTop: 16, border: "1px solid #e0e0e0" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, color: "#555", textTransform: "uppercase", letterSpacing: ".06em", marginBottom: 3 }}>Your tinit ID</div>
                <div style={{ fontSize: 14, fontWeight: 700, color: "#080808" }}>{user.handle ? `tinit.in/@${user.handle}` : "Not set"}</div>
              </div>
              {!showHandleEdit && (
                <button onClick={() => { setShowHandleEdit(true); setNewHandle(user.handle || ""); setNewHandleStatus("idle"); }} style={{ padding: "6px 12px", borderRadius: 8, background: "#fff", border: "1px solid #e0e0e0", color: "#080808", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                  Change
                </button>
              )}
            </div>
            {showHandleEdit && (
              <div style={{ marginTop: 10 }}>
                {!handleChangeGate.ok ? (
                  <div style={{ fontSize: 12, color: "#dc2626" }}>
                    You can change your handle again in {handleChangeGate.daysRemaining} day{handleChangeGate.daysRemaining === 1 ? "" : "s"}.
                    <div style={{ marginTop: 8 }}><span onClick={() => setShowHandleEdit(false)} style={{ fontSize: 12, color: "#e85a2a", fontWeight: 700, cursor: "pointer" }}>Cancel</span></div>
                  </div>
                ) : (
                  <>
                    <input className="fi" style={{ fontSize: 13 }} placeholder="newhandle" value={newHandle} onChange={e => setNewHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))} />
                    <div style={{ fontSize: 11, fontWeight: 600, marginTop: 4, color:
                      newHandleStatus === "available" ? "#16a34a" :
                      newHandleStatus === "checking" || newHandleStatus === "idle" ? "#888" : "#dc2626"
                    }}>
                      {newHandleStatus === "available" && `✓ tinit.in/@${newHandle} is available`}
                      {newHandleStatus === "taken" && "✗ That handle is already taken"}
                      {newHandleStatus === "invalid" && "Handle must be 3–20 lowercase letters, numbers, or underscores"}
                      {newHandleStatus === "reserved" && "✗ That handle is reserved"}
                      {newHandleStatus === "checking" && "Checking availability…"}
                    </div>
                    <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                      <button onClick={handleSaveHandle} disabled={newHandleStatus !== "available" || handleSaving} style={{ padding: "7px 16px", borderRadius: 8, background: "#e85a2a", border: "none", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer", opacity: newHandleStatus !== "available" || handleSaving ? 0.6 : 1 }}>
                        {handleSaving ? "Saving..." : "Save Handle"}
                      </button>
                      <span onClick={() => setShowHandleEdit(false)} style={{ fontSize: 12, color: "#555", fontWeight: 700, cursor: "pointer", alignSelf: "center" }}>Cancel</span>
                    </div>
                  </>
                )}
              </div>
            )}
            {handleSaved && <span style={{ marginTop: 8, display: "inline-block", color: "#16a34a", fontSize: 13, fontWeight: 600 }}>✓ Handle updated!</span>}
            {handleError && <div role="alert" style={{ marginTop: 8, color: "#dc2626", fontSize: 13, fontWeight: 600 }}>⚠ {handleError}</div>}
          </div>
        </div>
        <div className="prog-sec">
          <div className="prog-title">Market Champion Progress</div>
          {CONTRIBUTOR_LEVELS.map(l => {
            const isNow = user.points >= l.min && user.points <= l.max;
            const pct = user.points >= l.max ? 100 : user.points >= l.min ? Math.round(((user.points - l.min) / ((l.max === Infinity ? l.min * 5 : l.max) - l.min)) * 100) : 0;
            return (
              <div key={l.name} className="lv-row">
                <div className="lv-name" style={{ color: isNow ? l.color : "var(--t3)", fontWeight: isNow ? 700 : 400 }}>{l.name}</div>
                <div className="lv-bar"><div className="lv-fill" style={{ width: `${Math.min(pct, 100)}%`, background: l.color, opacity: isNow ? 1 : 0.3 }} /></div>
                <div className="lv-pts">{l.min === 0 ? "0" : l.min.toLocaleString()}{l.max === Infinity ? "+" : ""}</div>
              </div>
            );
          })}
          {nextLv && <div style={{ fontSize: "12px", color: "var(--t2)", marginTop: 10, textAlign: "center" }}>
            {nextLv.min - user.points} more points to reach <span style={{ color: nextLv.color, fontWeight: 700 }}>{nextLv.name}</span>
          </div>}
        </div>
        <div className="act-sec">
          <div className="act-title">Activity</div>
          {acts.map((a, i) => (
            <div key={i} className="act-item">
              <div className="act-dot" />
              <div style={{ flex: 1 }}><div className="act-text">{a.text}</div><div className="act-meta">{a.time}</div></div>
              <div className="act-pts">{a.pts}</div>
            </div>
          ))}
        </div>

        {showJobPosts && <div className="act-sec">
          <div className="act-title">My Job Posts</div>
          {myJobs === null ? (
            <div style={{ fontSize: 13, color: "var(--t3)", padding: "8px 0" }}>Loading…</div>
          ) : myJobs.length === 0 ? (
            <div style={{ fontSize: 13, color: "var(--t3)", padding: "8px 0" }}>You haven't posted any jobs yet.</div>
          ) : (
            <>
              {myJobs.slice(0, 3).map(j => {
                const shown = jobBadge(j);
                const statusColor = isTakenDown(j) ? "#dc2626" : shown === "Live" ? "#16a34a" : "#d97706";
                const statusBg = isTakenDown(j) ? "#fff0f0" : shown === "Live" ? "#f0fdf4" : "#fffbeb";
                return (
                  <Link key={j.id} to={`/jobs/desk?job=${j.id}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, border: "1px solid var(--b2)", borderRadius: "var(--r)", padding: "10px 14px", marginBottom: 8, textDecoration: "none" }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 14, color: "var(--t1)" }}>{j.jobTitle}</div>
                      <div style={{ fontSize: 12, color: "var(--t3)" }}>{j.city}</div>
                    </div>
                    <span style={{ fontSize: 10, fontWeight: 700, color: statusColor, background: statusBg, border: `1px solid ${statusColor}30`, borderRadius: 10, padding: "2px 8px", whiteSpace: "nowrap" }}>{shown}</span>
                  </Link>
                );
              })}
              <Link to="/jobs/desk" style={{ display: "inline-block", marginTop: 4, padding: "10px 16px", borderRadius: 8, background: "#e85a2a", color: "#fff", fontSize: 13, fontWeight: 700, textDecoration: "none" }}>
                Open Employer Desk{myJobs.length > 3 ? ` · all ${myJobs.length} jobs` : ""} →
              </Link>
              <div style={{ fontSize: 12, color: "var(--t3)", marginTop: 6 }}>Review applicants, move them through the stages and message them from the Desk.</div>
            </>
          )}
        </div>}
      </div>
    </div>
  );
}
