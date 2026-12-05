// Employer Desk → Find candidates (A3; Dec 2026: word search, Saved, Invite
// to apply, pay on the card). Anyone who said yes to "Let employers find and
// call me" and is looking — nobody else (owner decision). No phone, email or
// CV here: those unlock when the employer shortlists the person for one of
// their live jobs AND the person consented (Show contact details pop-up).
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CITIES } from "../../../data/constants";
import { AVAIL, FUNCS, LANES, TRADES, labelOf } from "../../../data/jobsTaxonomy.js";
import { EMPTY_CANDIDATE_FILTERS, EXP_BANDS, candidateSnapshot } from "../../../utils/candidateSearch.js";
import { isEmployerAccount } from "../../../utils/jobRoles.js";
import {
  loadSavedCandidateIds, loadSavedCandidates, rememberJobBusiness, saveCandidate, searchCandidates, unsaveCandidate,
} from "../../../lib/findCandidates";
import { loadMyInvitesSent } from "../../../lib/jobInvites";
import { LANE_COLOR, LANE_HEX, btnPrimary, card, chip, fieldLabel, heading } from "../jobsStyle";
import { TinProfileCard } from "../ApplicationBits";
import { NO_CONSENT_TEXT, useContactReveal } from "../../consent/ContactReveal";
import { InviteToJob } from "./InviteToJob";
import { Sheet } from "./Sheet";
import { ShortlistForJob } from "./ShortlistForJob";

const outline = { minHeight: 44, padding: "0 14px", borderRadius: 10, fontSize: 14, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", background: "transparent", color: "var(--t1)", border: "1px solid var(--b3)" };
const primary = { ...outline, background: "#e85a2a", color: "#fff", border: "none" };
const LANE_TEXT = { professional: "Professional", skilled: "Skilled Workforce" };

const workOf = (p) => [
  p.role,
  ...(p.trades || []).map(k => labelOf(TRADES, k)),
  ...(p.lane === "professional" ? (p.functions || []).map(k => labelOf(FUNCS, k)) : []),
].filter(Boolean).slice(0, 4).join(", ");
const yearsOf = (p) => (p.experienceYears == null || p.experienceYears === "" ? "" : `${p.experienceYears} ${Number(p.experienceYears) === 1 ? "yr" : "yrs"} experience`);
const skillsOf = (p) => (Array.isArray(p.skills) ? p.skills : String(p.skills || "").split(",")).map(x => String(x).trim()).filter(Boolean);

function Avatar({ p }) {
  const c = LANE_HEX[p.lane] || "#64748b";
  return <div aria-hidden="true" style={{ width: 44, height: 44, borderRadius: 22, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 18, color: "#fff", background: c }}>{(p.name || "?").trim().charAt(0).toUpperCase()}</div>;
}
function LaneBadge({ lane }) {
  if (!LANE_TEXT[lane]) return null;
  const c = LANE_HEX[lane] || "#64748b";
  return <span style={{ fontSize: 11, fontWeight: 800, padding: "2px 8px", borderRadius: 10, color: c, background: `${c}18`, border: `1px solid ${c}55`, whiteSpace: "nowrap" }}>{LANE_TEXT[lane]}</span>;
}

// One candidate card — the same layout and weight for both lanes.
function CandidateCard({ p, saved, invited, shortlistedFor, onOpen, onShortlist, onToggleSave }) {
  const skills = skillsOf(p);
  return (
    <div style={{ ...card, padding: 12, display: "flex", flexDirection: "column", gap: 8, borderTop: `3px solid ${LANE_COLOR[p.lane] || "var(--b2)"}` }}>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
        <Avatar p={p} />
        <button type="button" onClick={onOpen} style={{ flex: 1, minWidth: 0, textAlign: "left", background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: "inherit" }}>
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ fontSize: 15, fontWeight: 800, color: "var(--t1)" }}>{p.name || "Candidate"}</span>
            <LaneBadge lane={p.lane} />
          </div>
          {workOf(p) && <div style={{ fontSize: 13, color: "var(--t2)", fontWeight: 600 }}>{workOf(p)}</div>}
          <div style={{ fontSize: 12, color: "var(--t3)", marginTop: 2 }}>{[p.city && `📍 ${p.city}`, yearsOf(p)].filter(Boolean).join(" · ")}</div>
          {p.areas && <div style={{ fontSize: 12, color: "var(--t3)" }}>Works in: {p.areas}</div>}
        </button>
        <button type="button" aria-pressed={saved} aria-label={saved ? "Remove from saved" : "Save candidate"} onClick={onToggleSave}
          style={{ background: "none", border: "none", fontSize: 22, cursor: "pointer", color: saved ? "#e85a2a" : "var(--b3)", minWidth: 40, minHeight: 40 }}>{saved ? "★" : "☆"}</button>
      </div>
      {skills.length > 0 && <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>{skills.slice(0, 5).map(s => <span key={s} style={chip}>{s}</span>)}{skills.length > 5 && <span style={{ fontSize: 12, color: "var(--t3)" }}>+{skills.length - 5}</span>}</div>}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 12 }}>
        {labelOf(AVAIL, p.availability) && <span style={chip}>{labelOf(AVAIL, p.availability)}</span>}
        {p.shownPay && <span style={{ ...chip, fontWeight: 700 }}>💰 Expects {p.shownPay}</span>}
      </div>
      {shortlistedFor && <div style={{ fontSize: 12, fontWeight: 700, color: "#15803d" }}>✓ Shortlisted for {shortlistedFor.join(", ")}</div>}
      {invited > 0 && <div style={{ fontSize: 12, fontWeight: 700, color: "#1d4ed8" }}>✉ Invited to {invited} {invited === 1 ? "job" : "jobs"}</div>}
      <div style={{ display: "flex", gap: 8, marginTop: "auto" }}>
        <button type="button" onClick={onShortlist} style={{ ...primary, flex: 1 }}>Shortlist for a job</button>
        <button type="button" onClick={onOpen} style={outline}>Profile</button>
      </div>
    </div>
  );
}

// `jobs` = the Desk's loaded jobs; `unlockedFor` = { candidateUid: [job title] };
// `unlockedApps` = { candidateUid: [application] } (shortlisted, still open).
export function FindCandidates({ user, jobs, unlockedFor, unlockedApps = {}, onBack, onShortlisted, onOpenJob }) {
  const [f, setF] = useState(EMPTY_CANDIDATE_FILTERS);
  const [cityText, setCityText] = useState("");
  const [qText, setQText] = useState("");
  const [res, setRes] = useState({ key: null, people: [], cursor: null, hasMore: false, error: "" });
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState(null);      // the person whose profile is open
  const [picking, setPicking] = useState(null); // the person being shortlisted
  const [inviting, setInviting] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [savedIds, setSavedIds] = useState(new Set());
  const [showSaved, setShowSaved] = useState(false);
  const [savedPeople, setSavedPeople] = useState(null);
  const [invited, setInvited] = useState({}); // candidateUid → [jobId]
  const [note, setNote] = useState("");
  const { revealed, reveal, modal } = useContactReveal(user);
  const uid = user.uid;
  const employer = isEmployerAccount(user) || user.role === "admin";
  const allowed = employer || jobs.length > 0;
  const key = allowed ? JSON.stringify([f, attempt]) : null;

  useEffect(() => {
    if (!allowed) return;
    let cancelled = false;
    loadSavedCandidateIds(uid).then(s => { if (!cancelled) setSavedIds(s); }).catch(e => console.warn("[find-candidates] saved list failed:", e));
    loadMyInvitesSent(uid).then(m => { if (!cancelled) setInvited(m); }).catch(e => console.warn("[find-candidates] invites failed:", e));
    return () => { cancelled = true; };
  }, [uid, allowed]);

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const start = employer ? Promise.resolve() : rememberJobBusiness(uid, jobs[0]);
    start.then(() => searchCandidates(JSON.parse(key)[0]))
      .then(r => { if (!cancelled) setRes({ key, error: "", ...r }); })
      .catch(e => {
        console.error("[find-candidates] search failed:", e);
        if (!cancelled) setRes({ key, people: [], cursor: null, hasMore: false, error: e?.code === "failed-precondition" ? "Search is still being set up. Please try again in a few minutes." : "Couldn't search right now. Please try again." });
      });
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` holds the filters; the account doesn't change here
  }, [key]);

  const loading = allowed && res.key !== key;
  const loadMore = async () => {
    setMore(true);
    try {
      const r = await searchCandidates(f, res.cursor);
      setRes(p => (p.key !== key ? p : { ...p, ...r, people: [...p.people, ...r.people.filter(x => !p.people.some(y => y.uid === x.uid))] }));
    } catch (e) {
      console.error("[find-candidates] next page failed:", e);
      setRes(p => ({ ...p, error: "Couldn't load more. Please try again." }));
    }
    setMore(false);
  };
  const openSaved = async () => {
    setShowSaved(true); setSavedPeople(null);
    try { setSavedPeople(await loadSavedCandidates(savedIds)); }
    catch (e) { console.error("[find-candidates] saved load failed:", e); setSavedPeople([]); }
  };
  const toggleSave = async (p) => {
    const was = savedIds.has(p.uid);
    setSavedIds(s => { const n = new Set(s); if (was) n.delete(p.uid); else n.add(p.uid); return n; });
    try { await (was ? unsaveCandidate(uid, p.uid) : saveCandidate(uid, p.uid)); setNote(was ? "" : `★ ${p.name || "Candidate"} saved.`); }
    catch (e) {
      console.error("[find-candidates] save failed:", e);
      setSavedIds(s => { const n = new Set(s); if (was) n.add(p.uid); else n.delete(p.uid); return n; });
      setNote("Couldn't save. Please try again.");
    }
  };
  const set = (k) => (e) => setF(p => ({ ...p, [k]: e.target.value }));
  const setLane = (lane) => setF(p => ({ ...p, lane, trade: lane === "skilled" ? p.trade : "", fn: lane === "professional" ? p.fn : "" }));
  const applyCity = () => setF(p => (p.city === cityText.trim() ? p : { ...p, city: cityText.trim() }));
  const applyQ = () => setF(p => (p.q === qText.trim() ? p : { ...p, q: qText.trim() }));
  const clear = () => { setF(EMPTY_CANDIDATE_FILTERS); setCityText(""); setQText(""); };
  const active = Object.values(f).some(Boolean);
  // You can't shortlist yourself.
  const list = showSaved ? (savedPeople || []) : (loading ? [] : res.people);
  const people = list.filter(p => p.uid !== uid);

  const top = (
    <>
      <button type="button" onClick={onBack} style={{ background: "none", border: "none", padding: 0, minHeight: 40, color: "var(--acc)", fontWeight: 700, fontSize: 14, cursor: "pointer", fontFamily: "inherit" }}>← Employer Desk</button>
      <h1 style={{ ...heading, fontSize: 26, margin: 0 }}>Find candidates</h1>
      <div style={{ fontSize: 13, color: "var(--t3)", marginBottom: 12 }}>Job seekers who asked employers to find them. Shortlist someone for your job, or invite them to apply. Phone, email and CV show only after you shortlist them and they agree to share.</div>
    </>
  );
  if (!allowed) {
    return <div>{top}
      <div style={{ ...card, padding: "32px 20px", textAlign: "center" }}>
        <div style={{ fontWeight: 700, fontSize: 15, color: "var(--t2)", marginBottom: 10 }}>Find candidates is for businesses that are hiring. Post a job to start.</div>
        <Link to="/jobs/post" style={{ ...btnPrimary, textDecoration: "none" }}>+ Post a job</Link>
      </div>
    </div>;
  }

  const detailApps = open ? (unlockedApps[open.uid] || []) : [];
  return (
    <div>
      {top}
      {modal}
      <div role="tablist" style={{ display: "flex", gap: 6, marginBottom: 10 }}>
        {[[false, "All candidates"], [true, `★ Saved (${savedIds.size})`]].map(([v, l]) => (
          <button key={l} type="button" role="tab" aria-selected={showSaved === v} onClick={() => (v ? openSaved() : setShowSaved(false))}
            style={{ minHeight: 40, padding: "0 14px", borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", border: "1px solid var(--b2)", background: showSaved === v ? "var(--acc)" : "#fff", color: showSaved === v ? "#fff" : "var(--t1)" }}>{l}</button>
        ))}
      </div>
      {!showSaved && (
        <div style={{ ...card, padding: 12, marginBottom: 14 }}>
          <form role="search" onSubmit={e => { e.preventDefault(); applyQ(); }} style={{ display: "flex", gap: 8, marginBottom: 10 }}>
            <input className="fi" type="search" aria-label="Search candidates" placeholder="Search a skill, role or trade — e.g. tally, welder, sales" value={qText} onChange={e => setQText(e.target.value)} enterKeyHint="search" style={{ flex: 1 }} />
            <button type="submit" style={primary}>Search</button>
          </form>
          <div role="group" aria-label="Kind of work" style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
            {[{ key: "", label: "Everyone" }, ...LANES].map(l => (
              <button key={l.key} type="button" aria-pressed={f.lane === l.key} onClick={() => setLane(l.key)}
                style={{ minHeight: 40, padding: "0 14px", borderRadius: 20, fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
                  border: `1px solid ${f.lane === l.key ? "var(--acc)" : "var(--b2)"}`, background: f.lane === l.key ? "#e85a2a14" : "var(--s2)", color: f.lane === l.key ? "var(--acc)" : "var(--t2)" }}>{l.label}</button>
            ))}
          </div>
          <div className="fc-grid">
            {f.lane === "skilled" && <label><div style={fieldLabel}>Trade</div>
              <select className="fi" value={f.trade} onChange={set("trade")}><option value="">Any trade</option>{TRADES.map(o => <option key={o.key} value={o.key}>{o.label} · {o.labelHi}</option>)}</select></label>}
            {f.lane === "professional" && <label><div style={fieldLabel}>Function</div>
              <select className="fi" value={f.fn} onChange={set("fn")}><option value="">Any function</option>{FUNCS.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}</select></label>}
            <form onSubmit={e => { e.preventDefault(); applyCity(); }}>
              <label><div style={fieldLabel}>City</div>
                <input className="fi" list="fc-cities" placeholder="Any city" value={cityText} onChange={e => setCityText(e.target.value)} onBlur={applyCity} enterKeyHint="search" /></label>
              <datalist id="fc-cities">{CITIES.map(c => <option key={c} value={c} />)}</datalist>
            </form>
            <label><div style={fieldLabel}>Experience</div>
              <select className="fi" value={f.exp} onChange={set("exp")}><option value="">Any experience</option>{EXP_BANDS.map(b => <option key={b.key} value={b.key}>{b.label}</option>)}</select></label>
            <label><div style={fieldLabel}>Can start</div>
              <select className="fi" value={f.avail} onChange={set("avail")}><option value="">Any time</option>{AVAIL.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}</select></label>
          </div>
          {active && <button type="button" onClick={clear} style={{ background: "none", border: "none", padding: 0, marginTop: 8, minHeight: 36, color: "var(--acc)", fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>Clear filters</button>}
        </div>
      )}
      <style>{".fc-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}@media(min-width:760px){.fc-grid{grid-template-columns:repeat(4,minmax(0,1fr))}}"}</style>
      {note && <div role="status" style={{ fontSize: 13, color: "var(--t2)", marginBottom: 8 }}>{note}</div>}

      {!showSaved && res.error && !loading && <div role="alert" style={{ fontSize: 13, color: "#b91c1c", marginBottom: 10 }}>⚠ {res.error} <button type="button" onClick={() => setAttempt(n => n + 1)} style={{ background: "none", border: "none", color: "var(--acc)", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>Try again</button></div>}
      {(showSaved ? savedPeople === null : loading) ? <div style={{ textAlign: "center", padding: 40, color: "var(--t3)" }}>{showSaved ? "Loading saved candidates…" : "Searching…"}</div>
        : people.length === 0 && (showSaved || (!res.error && !res.hasMore)) ? (
          <div style={{ ...card, padding: "32px 16px", textAlign: "center", fontSize: 14, color: "var(--t3)" }}>
            {showSaved ? "No saved candidates yet. Tap ☆ on a card to save someone."
              : active ? "Nobody matches these filters yet. Try fewer filters or another word." : "Nobody is on employer search yet. People choose this in their job profile, so check back soon."}
          </div>
        ) : (
          <div className="fc-list">
            {people.map(p => p.gone ? (
              <div key={p.uid} style={{ ...card, padding: 12, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 13, color: "var(--t3)" }}>This saved candidate is no longer visible on employer search.</span>
                <button type="button" onClick={() => { toggleSave(p); setSavedPeople(l => l.filter(x => x.uid !== p.uid)); }} style={outline}>Remove</button>
              </div>
            ) : (
              <CandidateCard key={p.uid} p={p} saved={savedIds.has(p.uid)} invited={(invited[p.uid] || []).length} shortlistedFor={unlockedFor[p.uid]}
                onOpen={() => setOpen(p)} onShortlist={() => setPicking(p)} onToggleSave={() => toggleSave(p)} />
            ))}
          </div>
        )}
      <style>{".fc-list{display:grid;gap:10px}@media(min-width:760px){.fc-list{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(min-width:1040px){.fc-list{grid-template-columns:repeat(3,minmax(0,1fr))}}"}</style>
      {!showSaved && !loading && res.hasMore && <button type="button" disabled={more} onClick={loadMore} style={{ ...outline, marginTop: 12 }}>{more ? "Loading…" : "Show more"}</button>}

      {open && !picking && !inviting && (
        <Sheet title={open.name || "Candidate"} onClose={() => setOpen(null)}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 8 }}>
            <Avatar p={open} />
            <div><div style={{ fontWeight: 800, fontSize: 16 }}>{open.name || "Candidate"}</div><LaneBadge lane={open.lane} /></div>
          </div>
          {open.shownPay && <div style={{ fontSize: 13, color: "var(--t1)", marginBottom: 6 }}>💰 Expected pay: <b>{open.shownPay}</b></div>}
          <TinProfileCard app={{ applicantName: open.name, profileSnapshot: candidateSnapshot(open) }} />
          <div style={{ marginTop: 12 }}>
            {detailApps.length === 0 ? (
              <div style={{ fontSize: 13, color: "var(--t2)", background: "var(--s2)", borderRadius: 8, padding: "8px 10px" }}>🔒 Phone, email and CV show after you shortlist this person for one of your live jobs, and only if they agreed to share them.</div>
            ) : detailApps.map(a => {
              const shown = revealed[a.id];
              const c = shown && shown !== "none" ? shown : null;
              const title = jobs.find(j => j.id === a.jobId)?.jobTitle || a.jobSnapshot?.title || "your job";
              return (
                <div key={a.id} style={{ fontSize: 13, color: "var(--t1)", background: "var(--s2)", borderRadius: 8, padding: "8px 10px", marginBottom: 6 }}>
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>Shortlisted for {title}</div>
                  {!shown ? <button type="button" onClick={() => reveal({ ...a, applicantName: a.applicantName || open.name }, title)} style={primary}>👁 Show contact details</button>
                    : shown === "none" ? <div>🔒 {NO_CONSENT_TEXT}</div>
                    : <div style={{ display: "flex", gap: "4px 14px", flexWrap: "wrap" }}>
                        {c.applicantPhone && <a href={`tel:${c.applicantPhone.replace(/[^\d+]/g, "")}`} style={{ color: "var(--t1)", fontWeight: 700 }}>📞 {c.applicantPhone}</a>}
                        {c.applicantEmail && <a href={`mailto:${c.applicantEmail}`} style={{ color: "var(--t1)" }}>{c.applicantEmail}</a>}
                      </div>}
                </div>
              );
            })}
          </div>
          <div style={{ display: "grid", gap: 8, marginTop: 12 }}>
            <button type="button" onClick={() => setPicking(open)} style={{ ...primary, width: "100%" }}>Shortlist for a job</button>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" onClick={() => setInviting(open)} style={{ ...outline, flex: 1 }}>✉ Invite to apply</button>
              <button type="button" aria-pressed={savedIds.has(open.uid)} onClick={() => toggleSave(open)} style={{ ...outline, flex: 1, color: savedIds.has(open.uid) ? "#e85a2a" : "var(--t1)" }}>{savedIds.has(open.uid) ? "★ Saved" : "☆ Save"}</button>
            </div>
          </div>
        </Sheet>
      )}
      {picking && (
        <Sheet title={`Shortlist ${picking.name || "candidate"}`} onClose={() => { setPicking(null); setOpen(null); }}>
          <ShortlistForJob key={picking.uid} person={picking} user={user} jobs={jobs} onShortlisted={onShortlisted} onOpenJob={onOpenJob} />
        </Sheet>
      )}
      {inviting && (
        <Sheet title={`Invite ${inviting.name || "candidate"} to apply`} onClose={() => setInviting(null)}>
          <InviteToJob key={inviting.uid} user={user} person={inviting} invitedJobIds={invited[inviting.uid] || []}
            onInvited={inv => setInvited(m => ({ ...m, [inv.candidateUid]: [...(m[inv.candidateUid] || []), inv.jobId] }))} />
        </Sheet>
      )}
    </div>
  );
}
