// Consent (Dec 2026): the job-seeker screen ("Your privacy, your choice")
// and the employer screen ("Candidate data is for hiring only"). Owner
// decision: no "Not now" and no close button — the only way on is to tick
// the required boxes and give consent; without it the form can't go through.
// All boxes start unticked.
import { useState } from "react";
import {
  EMPLOYER_BOXES, EMPLOYER_TEXT, SEEKER_BOXES, SEEKER_TEXT, businessNameOf, emptyBoxes, requiredTicked,
} from "../../data/consent";

const link = { color: "var(--acc)", fontWeight: 700 };

function TermsLinks({ lang }) {
  return lang === "hi"
    ? <> (<a href="/terms" target="_blank" rel="noreferrer" style={link}>शर्तें</a> · <a href="/privacy" target="_blank" rel="noreferrer" style={link}>प्राइवेसी पॉलिसी</a>)</>
    : <> (<a href="/terms" target="_blank" rel="noreferrer" style={link}>Terms</a> · <a href="/privacy" target="_blank" rel="noreferrer" style={link}>Privacy Policy</a>)</>;
}

function Box({ checked, onChange, required, tag, children }) {
  return (
    <label style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 12px", borderRadius: 10, border: `1px solid ${checked ? "#e85a2a66" : "var(--b2)"}`, background: checked ? "#e85a2a0a" : "#fff", cursor: "pointer" }}>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} style={{ marginTop: 3, width: 18, height: 18, flexShrink: 0, accentColor: "#e85a2a" }} />
      <span style={{ fontSize: 14, color: "var(--t1)", lineHeight: 1.5 }}>
        <span style={{ display: "inline-block", fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: ".05em", padding: "1px 6px", borderRadius: 6, marginRight: 6, background: required ? "#fee2e2" : "var(--s2)", color: required ? "#b91c1c" : "var(--t3)" }}>{tag}</span>
        {children}
      </span>
    </label>
  );
}

// onAccept(boxes, language) → Promise (saves); errors are shown here.
export function ConsentScreen({ kind, user, onAccept }) {
  const [boxes, setBoxes] = useState(() => emptyBoxes(kind));
  const [lang, setLang] = useState("en");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ok = requiredTicked(kind, boxes);
  const set = (k, v) => setBoxes(b => ({ ...b, [k]: v }));
  const seeker = kind === "seeker";
  const T = seeker ? SEEKER_TEXT[lang] : { ...EMPLOYER_TEXT, required: "Required" };
  const biz = businessNameOf(user);

  const agree = async () => {
    if (!ok) return;
    setBusy(true); setError("");
    try { await onAccept(boxes, seeker ? lang : "en"); }
    catch (e) {
      console.error("[consent] save failed:", e);
      setError(lang === "hi" ? "सहेजा नहीं जा सका। कृपया फिर से कोशिश करें।" : "Couldn't save. Please check your internet and try again.");
      setBusy(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="consent-title"
      style={{ position: "fixed", inset: 0, background: "#000000a0", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}>
      <div lang={lang} style={{ background: "#fff", borderRadius: 18, maxWidth: 520, width: "100%", maxHeight: "94vh", overflowY: "auto", padding: "20px 18px", boxShadow: "0 12px 40px rgba(0,0,0,.25)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
          <h2 id="consent-title" style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 800, fontSize: 24, margin: 0, color: "var(--t1)" }}>{T.title}</h2>
          {seeker && (
            <div role="group" aria-label="Language" style={{ display: "flex", border: "1px solid var(--b2)", borderRadius: 8, overflow: "hidden", flexShrink: 0 }}>
              {[["en", "English"], ["hi", "हिंदी"]].map(([k, l]) => (
                <button key={k} type="button" aria-pressed={lang === k} onClick={() => setLang(k)}
                  style={{ padding: "6px 10px", fontSize: 12, fontWeight: 700, border: "none", cursor: "pointer", background: lang === k ? "#e85a2a" : "#fff", color: lang === k ? "#fff" : "var(--t2)", fontFamily: "inherit" }}>{l}</button>
              ))}
            </div>
          )}
        </div>

        {seeker && <p style={{ fontSize: 13, color: "var(--t2)", lineHeight: 1.6, margin: "10px 0 0" }}>{T.notice}</p>}
        <div role="note" style={{ fontSize: 13, fontWeight: 700, color: "#9a3412", background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: 10, padding: "8px 12px", margin: "12px 0" }}>⚠ {T.gate}</div>

        <div style={{ display: "grid", gap: 8 }}>
          {(seeker ? SEEKER_BOXES : EMPLOYER_BOXES).map(b => (
            <Box key={b.key} checked={boxes[b.key]} onChange={v => set(b.key, v)} required={b.required} tag={b.required ? T.required : T.optional}>
              {seeker ? b[lang] : typeof b.en === "function" ? b.en(biz) : b.en}
              {b.key === "terms" && <TermsLinks lang={seeker ? lang : "en"} />}
            </Box>
          ))}
        </div>

        {error && <div role="alert" style={{ fontSize: 13, color: "#b91c1c", marginTop: 10 }}>⚠ {error}</div>}
        <button type="button" disabled={!ok || busy} onClick={agree}
          style={{ width: "100%", minHeight: 48, marginTop: 14, borderRadius: 12, border: "none", fontSize: 15, fontWeight: 800, fontFamily: "inherit", cursor: ok && !busy ? "pointer" : "not-allowed", background: ok ? "#e85a2a" : "#e5e5e5", color: ok ? "#fff" : "#888" }}>
          {busy ? "…" : T.button}
        </button>
        {!ok && <div style={{ fontSize: 12, color: "var(--t3)", textAlign: "center", marginTop: 6 }}>{lang === "hi" && seeker ? "आगे बढ़ने के लिए सभी ज़रूरी बॉक्स पर टिक करें।" : "Tick all the required boxes to continue."}</div>}
      </div>
    </div>
  );
}
