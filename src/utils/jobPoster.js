// Job poster image (Dec 2026): the words on the shareable image for
// Instagram posts / stories and WhatsApp status. Plain functions, zero
// React/Firebase imports — unit-tested. Drawing: src/lib/jobPoster.js.
import { jobOrgName, jobShareSummary } from "./jobShare.js";

export const POSTER_W = 1080;
export const POSTER_H = 1350; // 4:5 — Instagram post, fine for WhatsApp status
export const SHORT_URL = (jobId) => `tinit.in/jobs/${jobId}`;

// What the poster says, top to bottom. `job` is a normaliseJob() result.
export function posterContent(job) {
  const skilled = job.lane === "skilled";
  const summary = jobShareSummary(job); // "₹15,000–22,000 / month · Pune · Full-time"
  const [pay, ...rest] = summary.split(" · ");
  const hasPay = /₹|\d/.test(pay || "");
  return {
    kicker: job.isNeededNow ? "NEEDED NOW" : "WE'RE HIRING",
    kickerHi: skilled ? "काम चाहिए? आज ही आवेदन करें" : "",
    lane: skilled ? "Skilled Workforce" : "Professional",
    title: job.title || "Job opening",
    titleHi: skilled && job.tradeLabelHi ? job.tradeLabelHi : "",
    org: jobOrgName(job),
    pay: hasPay ? pay : "",
    details: (hasPay ? rest : [pay, ...rest]).filter(Boolean).join(" · "),
    cta: "Apply free on TIN",
    url: SHORT_URL(job.id),
    note: "TIN never asks candidates for money.",
  };
}

// Greedy word wrap with a measuring function (canvas measureText in the app).
// Returns at most `maxLines` lines; the last one ends with "…" if cut.
export function wrapLines(text, maxWidth, measure, maxLines = 3) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (measure(next) <= maxWidth || !cur) { cur = next; continue; }
    lines.push(cur); cur = w;
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  const used = lines.join(" ").split(/\s+/).filter(Boolean).length;
  if (used < words.length && lines.length) {
    let last = lines[lines.length - 1];
    while (last && measure(`${last}…`) > maxWidth) last = last.split(" ").slice(0, -1).join(" ");
    lines[lines.length - 1] = `${last || lines[lines.length - 1]}…`;
  }
  return lines;
}

export const posterFileName = (job) =>
  `TIN-job-${String(job.title || "job").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "job"}.png`;
