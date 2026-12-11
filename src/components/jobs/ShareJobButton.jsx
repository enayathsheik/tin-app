// L6: "Share" for a job — WhatsApp, LinkedIn, Facebook, X, the phone's own
// share sheet (navigator.share: Instagram, Telegram, SMS…) and Copy link.
// Dec 2026: + the standard job poster (src/lib/jobPoster.js): a preview,
// "Share on WhatsApp" (the poster image + the usual WhatsApp text and link
// where the phone can share images, else the usual WhatsApp text link) and
// "Download poster". `iconOnly` for job list cards.
// Used on the job page, job lists, after posting, the Employer Desk and the
// admin Jobs screen. Drafts can't be shared: the button isn't shown.
// `job` is a normaliseJob() result.
import { useEffect, useRef, useState } from "react";
import { Sheet } from "./desk/Sheet";
import { jobShareText, jobShareUrl, shareLinks } from "../../utils/jobShare.js";
import { isShareableJob } from "../../utils/jobPoster.js";
import { canSharePosterFiles, downloadFile, posterFile, sharePoster } from "../../lib/jobPoster";

const row = {
  display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 52, padding: "0 14px",
  borderRadius: 12, border: "1px solid var(--b2)", background: "var(--s1)", color: "var(--t1)",
  fontSize: 15, fontWeight: 700, textDecoration: "none", cursor: "pointer", fontFamily: "inherit", boxSizing: "border-box",
};
const dot = (bg) => ({ width: 30, height: 30, borderRadius: 8, background: bg, color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 800, flexShrink: 0 });
const hint = { fontWeight: 400, fontSize: 12, color: "var(--t3)" };
const heading = { fontSize: 12, fontWeight: 700, color: "var(--t3)", margin: "6px 0 0" };

export function ShareJobButton({ job, style, className, label = "Share", iconOnly = false }) {
  const [open, setOpen] = useState(false);
  if (!job || !isShareableJob(job)) return null;
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} aria-label="Share this job" title="Share this job" style={style}>📤{iconOnly ? "" : ` ${label}`}</button>
      {open && <ShareSheet job={job} onClose={() => setOpen(false)} />}
    </>
  );
}

function ShareSheet({ job, onClose }) {
  const [copied, setCopied] = useState(false);
  const [preview, setPreview] = useState({ url: "", error: false });
  const [poster, setPoster] = useState({ busy: "", msg: "" });
  const fileRef = useRef(null); // the poster File, made once when the sheet opens
  const url = jobShareUrl(job.id);
  const text = jobShareText(job);
  const links = shareLinks(url, text);
  const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  // Make the poster as soon as the sheet opens, so the share button can hand
  // it to the phone straight away (share sheets need a fresh tap).
  useEffect(() => {
    let alive = true, objectUrl = "";
    fileRef.current = posterFile(job);
    fileRef.current.then((f) => {
      if (!alive) return;
      objectUrl = URL.createObjectURL(f);
      setPreview({ url: objectUrl, error: false });
    }).catch((e) => {
      console.error("[share] poster failed:", e);
      fileRef.current = null;
      if (alive) setPreview({ url: "", error: true });
    });
    return () => { alive = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
    // Once per job: some screens pass a fresh normaliseJob() object every render.
  }, [job.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const getFile = () => fileRef.current || (fileRef.current = posterFile(job));

  const nativeShare = async () => {
    try { await navigator.share({ title: job.title, text, url }); onClose(); }
    catch (e) { if (e?.name !== "AbortError") console.warn("[share] native share failed:", e); }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = url; document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); } finally { ta.remove(); }
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const shareWhatsApp = async () => {
    // No image sharing on this phone/browser: the usual WhatsApp text link,
    // opened inside the tap so popup blockers allow it.
    if (!canSharePosterFiles()) {
      window.open(links.whatsapp, "_blank", "noopener,noreferrer");
      setPoster({ busy: "", msg: "This browser can't share images, so WhatsApp opens with the job text and link. Use Download poster to add the image." });
      return;
    }
    setPoster({ busy: "share", msg: "" });
    try {
      const how = await sharePoster(job, { text, url, file: await getFile() });
      setPoster({ busy: "", msg: how === "failed" ? "Couldn't share the image. Use Download poster, or the WhatsApp link below." : "" });
    } catch (e) {
      console.error("[share] poster share failed:", e);
      fileRef.current = null;
      setPoster({ busy: "", msg: "Couldn't make the poster. Please try again." });
    }
  };
  const download = async () => {
    setPoster({ busy: "download", msg: "" });
    try {
      downloadFile(await getFile());
      setPoster({ busy: "", msg: "Poster saved. Post it on WhatsApp, Instagram or your status — the link is printed on it." });
    } catch (e) {
      console.error("[share] poster download failed:", e);
      fileRef.current = null;
      setPoster({ busy: "", msg: "Couldn't make the poster. Please try again." });
    }
  };

  return (
    <Sheet title="Share this job" onClose={onClose} width={420}>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ ...heading, margin: 0 }}>Poster</div>
        <div style={{ width: 160, aspectRatio: "4 / 5", borderRadius: 10, overflow: "hidden", background: "#0B0B0B", alignSelf: "center", display: "flex", alignItems: "center", justifyContent: "center" }}>
          {preview.url
            ? <img src={preview.url} alt={`Job poster: ${job.title}`} style={{ width: "100%", height: "100%", display: "block" }} />
            : <span style={{ color: "#999", fontSize: 12, padding: 10, textAlign: "center" }}>{preview.error ? "Couldn't make the poster" : "Making poster…"}</span>}
        </div>
        <button type="button" disabled={!!poster.busy} onClick={shareWhatsApp} style={row}>
          <span style={dot("#25d366")}>W</span> {poster.busy === "share" ? "Opening…" : "Share on WhatsApp"} <span style={hint}>poster + link</span>
        </button>
        <button type="button" disabled={!!poster.busy} onClick={download} style={row}>
          <span style={dot("#C10322")}>⬇</span> {poster.busy === "download" ? "Making poster…" : "Download poster"}
        </button>
        {poster.msg && <div role="status" style={{ fontSize: 12, color: "var(--t2)" }}>{poster.msg}</div>}

        <div style={heading}>Link</div>
        <div style={{ fontSize: 13, color: "var(--t3)" }}>{text}</div>
        {canNativeShare && (
          <button type="button" onClick={nativeShare} style={row}>
            <span style={dot("#e85a2a")}>⇪</span> Share via phone… <span style={hint}>Instagram, Telegram & more</span>
          </button>
        )}
        <a href={links.whatsapp} target="_blank" rel="noopener noreferrer" style={row}><span style={dot("#25d366")}>W</span> WhatsApp</a>
        <a href={links.linkedin} target="_blank" rel="noopener noreferrer" style={row}><span style={dot("#0a66c2")}>in</span> LinkedIn</a>
        <a href={links.facebook} target="_blank" rel="noopener noreferrer" style={row}><span style={dot("#1877f2")}>f</span> Facebook</a>
        <a href={links.x} target="_blank" rel="noopener noreferrer" style={row}><span style={dot("#000")}>X</span> X (Twitter)</a>
        <button type="button" onClick={copy} style={row}>
          <span style={dot(copied ? "#16a34a" : "#555")}>{copied ? "✓" : "🔗"}</span> {copied ? "Link copied" : "Copy link"}
        </button>
      </div>
      <div style={{ fontSize: 11, color: "var(--t3)", marginTop: 10, wordBreak: "break-all" }}>{url}</div>
    </Sheet>
  );
}
