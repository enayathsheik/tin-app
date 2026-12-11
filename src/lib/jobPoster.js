// Job poster image (Dec 2026): the ONE standard poster (src/utils/jobPoster.js
// lays it out) drawn on a canvas → PNG, then shared with the phone's share
// sheet (WhatsApp, Instagram…) when the browser can share files, else downloaded.
// Fonts are bundled (@fontsource) and fully loaded first: if they can't load,
// no poster is made, so a PNG never goes out in a fallback font.
import antonUrl from "@fontsource/anton/files/anton-latin-400-normal.woff2?url";
import inter500Url from "@fontsource/inter/files/inter-latin-500-normal.woff2?url";
import inter700Url from "@fontsource/inter/files/inter-latin-700-normal.woff2?url";
import inter800Url from "@fontsource/inter/files/inter-latin-800-normal.woff2?url";
import { ANTON, COLORS, INTER, POSTER_H, POSTER_W, posterContent, posterFileName, posterLayout } from "../utils/jobPoster.js";

const FACES = [
  [ANTON, antonUrl, "400"],
  [INTER, inter500Url, "500"],
  [INTER, inter700Url, "700"],
  [INTER, inter800Url, "800"],
];
let fontsReady = null;
export function loadPosterFonts() {
  if (!fontsReady) {
    fontsReady = Promise.all(FACES.map(async ([family, url, weight]) => {
      const face = new FontFace(family, `url(${url}) format("woff2")`, { weight, style: "normal" });
      await face.load();
      document.fonts.add(face);
    })).then(async () => {
      // Belt and braces: every weight must report loaded before drawing.
      for (const [family, , weight] of FACES) {
        if (!document.fonts.check(`${weight} 20px ${family}`)) throw new Error(`Font ${family} ${weight} not loaded`);
      }
    }).catch((e) => { fontsReady = null; throw e; });
  }
  return fontsReady;
}

// Letter-spaced text is drawn a character at a time (canvas letterSpacing isn't everywhere).
function measurer(g) {
  const width = (font, text, spacing = 0) => {
    g.font = font;
    if (!spacing) return g.measureText(text).width;
    return [...text].reduce((a, ch) => a + g.measureText(ch).width, 0) + spacing * Math.max(0, [...text].length - 1);
  };
  const cap = (font) => { g.font = font; return g.measureText("H").actualBoundingBoxAscent; };
  return { width, cap };
}

function drawText(g, m, it) {
  g.font = it.font; g.fillStyle = it.color; g.textBaseline = "alphabetic";
  if (!it.spacing) {
    g.textAlign = it.align || "left";
    g.fillText(it.text, it.x, it.y);
    return;
  }
  const w = m.width(it.font, it.text, it.spacing);
  let x = it.align === "right" ? it.x - w : it.align === "center" ? it.x - w / 2 : it.x;
  g.textAlign = "left";
  for (const ch of it.text) { g.fillText(ch, x, it.y); x += g.measureText(ch).width + it.spacing; }
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  if (!r) { g.rect(x, y, w, h); return; }
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

// The live TIN mark (the "T" of public/favicon.svg) in white on a red square.
function drawLogo(g, { x, y, size }) {
  g.fillStyle = COLORS.red; roundRect(g, x, y, size, size, size * 0.16); g.fill();
  const s = (size * 0.6) / 14, ox = x + (size - 14 * s) / 2 - s, oy = y + (size - 14 * s) / 2 - s;
  const pts = [[1, 1], [15, 1], [15, 5], [10, 5], [10, 15], [6, 15], [6, 5], [1, 5]];
  g.fillStyle = COLORS.white; g.beginPath();
  pts.forEach(([px, py], i) => (i ? g.lineTo : g.moveTo).call(g, ox + px * s, oy + py * s));
  g.closePath(); g.fill();
}

function drawArrow(g, { x, y, w, color }) {
  g.strokeStyle = color; g.lineWidth = 5; g.lineCap = "round"; g.lineJoin = "round";
  g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y);
  g.moveTo(x + w - 12, y - 12); g.lineTo(x + w, y); g.lineTo(x + w - 12, y + 12); g.stroke();
}

export async function makePosterCanvas(job) {
  await loadPosterFonts();
  const cv = document.createElement("canvas");
  cv.width = POSTER_W; cv.height = POSTER_H;
  const g = cv.getContext("2d");
  const m = measurer(g);
  const { items } = posterLayout(posterContent(job), m);
  for (const it of items) {
    if (it.type === "rect") { g.fillStyle = it.color; roundRect(g, it.x, it.y, it.w, it.h, it.r); g.fill(); }
    else if (it.type === "text") drawText(g, m, it);
    else if (it.type === "logo") drawLogo(g, it);
    else if (it.type === "arrow") drawArrow(g, it);
  }
  return cv;
}

export async function makePosterBlob(job) {
  const cv = await makePosterCanvas(job);
  return new Promise((res, rej) => cv.toBlob(b => (b ? res(b) : rej(new Error("Couldn't make the image"))), "image/png"));
}

export async function posterFile(job) {
  return new File([await makePosterBlob(job)], posterFileName(job), { type: "image/png" });
}

export function downloadFile(file) {
  const href = URL.createObjectURL(file);
  const a = Object.assign(document.createElement("a"), { href, download: file.name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 30_000);
}

export const canSharePosterFiles = () => {
  if (typeof navigator === "undefined" || typeof navigator.canShare !== "function") return false;
  try { return navigator.canShare({ files: [new File([""], "poster.png", { type: "image/png" })] }); } catch { return false; }
};

// "Share on WhatsApp": the poster + the existing WhatsApp text and link
// through the phone's share sheet → "shared" / "cancelled" / "failed".
// Callers check canSharePosterFiles() first (else: the WhatsApp text link).
export async function sharePoster(job, { text = "", url = "", file = null } = {}) {
  const f = file || await posterFile(job);
  try { await navigator.share({ files: [f], title: job.title, text: `${text}\n${url}`.trim() }); return "shared"; }
  catch (e) {
    if (e?.name === "AbortError") return "cancelled";
    console.warn("[poster] share failed:", e);
    return "failed";
  }
}
