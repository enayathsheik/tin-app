// Job poster image (Dec 2026): draws posterContent() on a canvas → PNG.
// Share it with the phone's share sheet (Instagram, WhatsApp status…) when
// the browser can share files, else download it.
import { LANE_HEX } from "../components/jobs/jobsStyle";
import { POSTER_H, POSTER_W, posterContent, posterFileName, wrapLines } from "../utils/jobPoster.js";

const ACC = "#e85a2a";
const FONT = "'Barlow', 'Noto Sans', 'Noto Sans Devanagari', system-ui, sans-serif";
const COND = "'Barlow Condensed', 'Barlow', 'Noto Sans Devanagari', system-ui, sans-serif";

export async function makePosterBlob(job) {
  try { await document.fonts?.ready; } catch { /* fonts optional */ }
  const c = posterContent(job);
  const cv = document.createElement("canvas");
  cv.width = POSTER_W; cv.height = POSTER_H;
  const g = cv.getContext("2d");
  const pad = 80, w = POSTER_W - pad * 2;
  const laneCol = LANE_HEX[job.isNeededNow ? "needed-now" : job.lane] || ACC;

  // Background + top band
  g.fillStyle = "#fff"; g.fillRect(0, 0, POSTER_W, POSTER_H);
  g.fillStyle = ACC; g.fillRect(0, 0, POSTER_W, 230);
  g.fillStyle = "#fff"; g.textBaseline = "alphabetic";
  g.font = `800 64px ${COND}`; g.fillText("TIN", pad, 120);
  const tinW = g.measureText("TIN").width;
  g.font = `600 34px ${FONT}`; g.fillText("Jobs", pad + tinW + 14, 120);
  g.font = `800 52px ${COND}`; g.fillText(c.kicker, pad, 192);
  if (c.kickerHi) { g.font = `600 30px ${FONT}`; g.textAlign = "right"; g.fillText(c.kickerHi, POSTER_W - pad, 192); g.textAlign = "left"; }

  // Centre the middle block between the band and the call-to-action box.
  const top = 230, bottom = POSTER_H - 300;
  const measure = (font, t) => { g.font = font; return g.measureText(t).width; };
  const titleLines = wrapLines(c.title, w, t => measure(`800 92px ${COND}`, t), 3);
  const orgLines = wrapLines(c.org, w, t => measure(`600 42px ${FONT}`, t), 2);
  const detailLines = c.details ? wrapLines(`📍 ${c.details}`, w, t => measure(`500 38px ${FONT}`, t), 2) : [];
  const blockH = 100 + titleLines.length * 96 + (c.titleHi ? 64 : 0) + 10 + orgLines.length * 54 + 30 + (c.pay ? 70 : 0) + detailLines.length * 50;
  let y = top + Math.max(80, (bottom - top - blockH) / 2) + 40;
  // Lane badge
  g.font = `700 30px ${FONT}`;
  const bw = g.measureText(c.lane).width + 40;
  g.fillStyle = `${laneCol}22`; roundRect(g, pad, y - 40, bw, 56, 28); g.fill();
  g.fillStyle = laneCol; g.fillText(c.lane, pad + 20, y);
  y += 100;

  // Title (up to 3 lines) + Hindi trade
  g.fillStyle = "#111"; g.font = `800 92px ${COND}`;
  for (const line of titleLines) { g.fillText(line, pad, y); y += 96; }
  if (c.titleHi) { g.fillStyle = "#555"; g.font = `700 48px ${FONT}`; g.fillText(c.titleHi, pad, y); y += 64; }
  y += 10;
  g.fillStyle = "#444"; g.font = `600 42px ${FONT}`;
  for (const line of orgLines) { g.fillText(line, pad, y); y += 54; }
  y += 30;

  // Pay + details
  if (c.pay) { g.fillStyle = ACC; g.font = `800 64px ${COND}`; g.fillText(c.pay, pad, y); y += 70; }
  if (c.details) {
    g.fillStyle = "#555"; g.font = `500 38px ${FONT}`;
    for (const line of detailLines) { g.fillText(line, pad, y); y += 50; }
  }

  // Bottom call to action
  const by = bottom;
  g.fillStyle = "#111"; roundRect(g, pad, by, w, 170, 28); g.fill();
  g.fillStyle = "#fff"; g.font = `800 50px ${COND}`; g.fillText(c.cta, pad + 40, by + 72);
  g.fillStyle = "#ffb08f"; g.font = `700 44px ${FONT}`; g.fillText(c.url, pad + 40, by + 132);
  g.fillStyle = "#777"; g.font = `500 28px ${FONT}`; g.textAlign = "center";
  g.fillText(c.note, POSTER_W / 2, POSTER_H - 70); g.textAlign = "left";

  return new Promise((res, rej) => cv.toBlob(b => (b ? res(b) : rej(new Error("Couldn't make the image"))), "image/png"));
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

// Phone share sheet with the image when possible → "shared"; else download → "downloaded".
export async function shareOrDownloadPoster(job, { text = "", url = "", forceDownload = false } = {}) {
  const blob = await makePosterBlob(job);
  const file = new File([blob], posterFileName(job), { type: "image/png" });
  if (!forceDownload && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: job.title, text: `${text}\n${url}`.trim() }); return "shared"; }
    catch (e) { if (e?.name === "AbortError") return "cancelled"; console.warn("[poster] share failed, downloading:", e); }
  }
  const href = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href, download: file.name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 30_000);
  return "downloaded";
}
