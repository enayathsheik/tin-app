// Job poster image — ONE standard design for every job poster (Dec 2026):
// 1080×1350 (4:5), black, TIN red, Anton headings + Inter text.
// Used by the Share button on the job page, job lists, after posting, the
// Employer Desk and the admin Jobs screen (all through ShareJobButton).
//
// Plain functions, zero React/Firebase imports — unit-tested
// (test/unit/jobPoster.test.js). posterContent() = what it says,
// posterLayout() = where every box and line goes; src/lib/jobPoster.js only
// loads the fonts and draws the result on a canvas.
import { BENEFITS } from "../data/jobsTaxonomy.js";
import { TIN_CAREERS } from "./jobDraft.js";

export const POSTER_W = 1080;
export const POSTER_H = 1350; // 4:5 — Instagram post, fine for WhatsApp status
export const SHORT_URL = (jobId) => `tinit.in/jobs/${jobId}`;

export const COLORS = { bg: "#0B0B0B", red: "#C10322", box: "#1C1C1C", white: "#FFFFFF", grey: "#A6A6A6", soft: "#F3D3D9" };
// Font families registered by src/lib/jobPoster.js (FontFace), so the poster
// never depends on what the page itself has loaded.
export const ANTON = "PosterAnton";
export const INTER = "PosterInter";
export const anton = (px) => `400 ${px}px ${ANTON}`;
export const inter = (weight, px) => `${weight} ${px}px ${INTER}`;

export const FALLBACK_BRING = ["Good communication skills", "Relevant industry knowledge", "Drive to grow"];
export const FALLBACK_GET = ["Competitive salary + incentives", "Real growth opportunities", "Supportive work culture"];

const s = (v) => (typeof v === "string" ? v.trim() : "");
const DURATION = /^[\d\s.+–—\-/to]+(yrs?|years?|months?|mos?)?\.?$/i;
const isTinCareers = (job) => s(job.businessName) === TIN_CAREERS || (!s(job.businessName) && s(job.postedByName) === TIN_CAREERS);

// Fill a list to `n` lines with fallbacks it doesn't already have.
function padTo(list, fallbacks, n = 3) {
  const out = list.slice(0, n);
  for (const f of fallbacks) {
    if (out.length >= n) break;
    if (!out.some(x => x.toLowerCase() === f.toLowerCase())) out.push(f);
  }
  return out;
}

// What the poster says. `job` is a normaliseJob() result. The employer's
// name is never printed (owner decision, Dec 2026): "a growing company",
// or "TIN Careers" for TIN's own jobs. Pay isn't on the poster.
export function posterContent(job) {
  const city = s(job.city) || s(job.state);
  const type = (job.workTypeLabels || [])[0] || s(job.legacyJobType);
  const industry = job.industryLabel || (job.functionLabels || [])[0] || s(job.legacyCategory) || job.tradeLabel || "";

  const exp = s(job.experience);
  const bring = [
    // "2–4 yrs" → "2–4 yrs experience"; anything wordier stays as written.
    exp && (DURATION.test(exp) ? `${exp} experience` : exp),
    s(job.education),
    s(job.shortAssignment?.certTools),
  ].filter(Boolean);

  const benefits = job.benefits || {};
  const get = BENEFITS.filter(b => b.key in benefits)
    .map(b => (b.key === "other_benefits" && s(benefits[b.key]) ? s(benefits[b.key]) : b.label));
  if (!get.length && s(job.evpText)) get.push(...s(job.evpText).split(/\n|(?<=\.)\s+/).map(x => x.trim().replace(/^[-•*]\s*/, "").replace(/\.$/, "")).filter(Boolean));

  const role = `${type ? `${type} role` : "A role"} with ${isTinCareers(job) ? TIN_CAREERS : "a growing company"}`;
  return {
    city,
    title: s(job.title) || "Job opening",
    industry,
    subtitle: `${role}${city ? ` in ${city}` : ""}.`,
    subtitleShort: `${role}.`, // when a long city name won't fit (it's in the city box anyway)
    chips: (job.skills || []).map(s).filter(Boolean).slice(0, 4),
    bring: padTo(bring, FALLBACK_BRING),
    get: padTo(get, FALLBACK_GET),
    url: job.id ? SHORT_URL(job.id) : "",
  };
}

// ── Text fitting ─────────────────────────────────────────────
// `width(text)` measures one line in the chosen font.

// Cut a single line with "…" until it fits.
export function fitText(text, maxWidth, width) {
  const t = String(text || "");
  if (width(t) <= maxWidth) return t;
  let lo = 0, hi = t.length;
  while (lo < hi) { // longest prefix that fits with "…"
    const mid = Math.ceil((lo + hi) / 2);
    if (width(`${t.slice(0, mid).trimEnd()}…`) <= maxWidth) lo = mid; else hi = mid - 1;
  }
  return `${t.slice(0, lo).trimEnd()}…`;
}

// Greedy word wrap. Returns at most `maxLines` lines, each within maxWidth;
// `cut` tells whether text had to be dropped (the last line then ends "…").
export function wrapText(text, maxWidth, width, maxLines = 2) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  let i = 0;
  for (; i < words.length; i++) {
    const next = cur ? `${cur} ${words[i]}` : words[i];
    if (width(next) <= maxWidth) { cur = next; continue; }
    if (!cur) { cur = words[i]; } // a single word wider than the line: fitted below
    else { lines.push(cur); cur = words[i]; }
    if (lines.length === maxLines) { cur = ""; break; }
  }
  if (cur && lines.length < maxLines) { lines.push(cur); i = words.length; }
  const cut = i < words.length || lines.some(l => width(l) > maxWidth);
  if (cut && lines.length) {
    // The last line + the dropped words never fit, so this always ends in "…".
    const last = lines.length - 1;
    const rest = i < words.length ? ` ${words.slice(i).join(" ")}` : "";
    lines[last] = fitText(`${lines[last]}${rest}`, maxWidth, width);
    for (let k = 0; k < last; k++) lines[k] = fitText(lines[k], maxWidth, width);
  }
  return { lines, cut };
}

// Largest size in [max..min] (step) at which the text fits in `maxLines`
// lines without cutting; else the min size, cut with "…".
function fitSized(text, maxWidth, maxLines, sizes, widthAt) {
  for (const px of sizes) {
    const r = wrapText(text, maxWidth, t => widthAt(px, t), maxLines);
    if (!r.cut) return { px, lines: r.lines };
  }
  const px = sizes[sizes.length - 1];
  return { px, lines: wrapText(text, maxWidth, t => widthAt(px, t), maxLines).lines };
}
const range = (max, min, step) => { const out = []; for (let v = max; v >= min; v -= step) out.push(v); return out; };

// ── Layout ───────────────────────────────────────────────────
// m.width(font, text, spacing = 0) → px; m.cap(font) → cap height in px.
// Returns { items, fits } — items in paint order:
//   { type: "rect", x, y, w, h, color, r? }
//   { type: "text", x, y (baseline), text, font, color, spacing?, align? }
//   { type: "logo", x, y, size } · { type: "arrow", x, y, w, color }
// Denser settings are tried until everything fits above the footer.
const DENSITY = [
  { titleMax: 150, item: 28, chipH: 78, gap: 1 },
  { titleMax: 132, item: 26, chipH: 72, gap: 0.85 },
  { titleMax: 116, item: 24, chipH: 68, gap: 0.7 },
  { titleMax: 100, item: 22, chipH: 64, gap: 0.55 },
];

export function posterLayout(content, m) {
  let out;
  for (const d of DENSITY) {
    out = layoutAt(content, m, d);
    if (out.fits) return out;
  }
  return out;
}

function layoutAt(c, m, d) {
  const W = POSTER_W, H = POSTER_H, P = 72, CW = W - P * 2;
  const items = [];
  const rect = (x, y, w, h, color, r = 0) => items.push({ type: "rect", x, y, w, h, color, r });
  const text = (x, y, t, font, color, extra = {}) => items.push({ type: "text", x, y, text: t, font, color, ...extra });
  // Baseline that centres cap-height text in a box of height h starting at top.
  const mid = (top, h, font) => Math.round(top + (h + m.cap(font)) / 2);

  rect(0, 0, W, H, COLORS.bg);

  // Top row: logo + "Career Growth Portal" | CITY box
  const LOGO = 72;
  items.push({ type: "logo", x: P, y: P, size: LOGO });
  const brandFont = inter(700, 30);
  const brand = "Career Growth Portal";
  text(P + LOGO + 20, mid(P, LOGO, brandFont), brand, brandFont, COLORS.white);
  if (c.city) {
    const room = CW - (LOGO + 20 + m.width(brandFont, brand)) - 28;
    const city = c.city.toUpperCase();
    const padX = 24;
    const spOf = (px) => Math.round(px * 0.15);
    let px = 26;
    while (px > 18 && m.width(inter(800, px), city, spOf(px)) > room - padX * 2) px -= 1;
    const font = inter(800, px), sp = spOf(px);
    const t = fitText(city, room - padX * 2, x => m.width(font, x, sp));
    const bw = m.width(font, t, sp) + padX * 2, bh = 60;
    rect(W - P - bw, P + (LOGO - bh) / 2, bw, bh, COLORS.red, 6);
    text(W - P - padX, mid(P + (LOGO - bh) / 2, bh, font), t, font, COLORS.white, { spacing: sp, align: "right" });
  }

  // Middle blocks, measured first, placed after (spare space goes into the gaps).
  const blocks = [];
  const hiringFont = inter(800, 28);
  blocks.push({ h: 30, gapBefore: 64, flex: true, draw: (y) => text(P, mid(y, 30, hiringFont), "HIRING NOW", hiringFont, COLORS.red, { spacing: 6 }) });

  const title = fitSized(c.title.toUpperCase(), CW, 2, range(d.titleMax, 64, 2), (px, t) => m.width(anton(px), t));
  const lineH = Math.round(title.px * 1.04);
  blocks.push({
    h: title.lines.length * lineH, gapBefore: 20,
    draw: (y) => title.lines.forEach((l, i) => text(P, mid(y + i * lineH, lineH, anton(title.px)), l, anton(title.px), COLORS.white)),
  });

  if (c.industry) {
    const padX = 22;
    const ind = fitSized(c.industry.toUpperCase(), CW - padX * 2, 1, range(46, 30, 2), (px, t) => m.width(anton(px), t));
    const font = anton(ind.px), bh = ind.px + 28;
    blocks.push({
      h: bh, gapBefore: 22,
      draw: (y) => { rect(P, y, m.width(font, ind.lines[0]) + padX * 2, bh, COLORS.red); text(P + padX, mid(y, bh, font), ind.lines[0], font, COLORS.white); },
    });
  }

  const subFit = (t) => fitSized(t, CW, 1, range(30, 24, 1), (px, x) => m.width(inter(500, px), x));
  let sub = subFit(c.subtitle);
  if (sub.lines[0].endsWith("…") && c.subtitleShort) sub = subFit(c.subtitleShort);
  blocks.push({ h: 40, gapBefore: 26, draw: (y) => text(P, mid(y, 40, inter(500, sub.px)), sub.lines[0], inter(500, sub.px), COLORS.grey) });

  if (c.chips.length) {
    const n = c.chips.length, slots = Math.max(n, 2), gap = 16, padX = 14;
    const cw = (CW - gap * (slots - 1)) / slots, ch = d.chipH;
    const chips = c.chips.map(t => {
      const one = fitSized(t, cw - padX * 2, 1, range(24, 19, 1), (px, x) => m.width(inter(700, px), x));
      return one.lines[0].endsWith("…") ? fitSized(t, cw - padX * 2, 2, range(20, 17, 1), (px, x) => m.width(inter(700, px), x)) : one;
    });
    blocks.push({
      h: ch, gapBefore: 44, flex: true,
      draw: (y) => chips.forEach((f, i) => {
        const x = P + i * (cw + gap), font = inter(700, f.px), lh = Math.round(f.px * 1.25);
        rect(x, y, cw, ch, COLORS.box, 10);
        const top = y + (ch - lh * f.lines.length) / 2;
        f.lines.forEach((l, k) => text(x + cw / 2, mid(top + k * lh, lh, font), l, font, COLORS.white, { align: "center" }));
      }),
    });
  }

  // YOU BRING | YOU GET
  const colGap = 24, colW = (CW - colGap) / 2, border = 8, padX = 26, padY = 28;
  const innerW = colW - border - padX * 2, bullet = 22;
  const labelFont = inter(800, 20), itemFont = inter(500, d.item), itemLH = Math.round(d.item * 1.3), itemGap = 14;
  const col = (label, list) => {
    const rows = list.map(t => wrapText(t, innerW - bullet, x => m.width(itemFont, x), 2).lines);
    const h = padY * 2 + 22 + 18 + rows.reduce((a, r) => a + r.length * itemLH, 0) + itemGap * (rows.length - 1);
    return { label, rows, h };
  };
  const cols = [col("YOU BRING", c.bring), col("YOU GET", c.get)];
  const boxH = Math.max(...cols.map(x => x.h));
  blocks.push({
    h: boxH, gapBefore: 44, flex: true,
    draw: (y) => cols.forEach((cc, i) => {
      const x = P + i * (colW + colGap);
      rect(x, y, colW, boxH, COLORS.box);
      rect(x, y, border, boxH, COLORS.red);
      const tx = x + border + padX;
      text(tx, mid(y + padY, 22, labelFont), cc.label, labelFont, COLORS.red, { spacing: 3 });
      let ry = y + padY + 22 + 18;
      for (const r of cc.rows) {
        rect(tx, ry + (itemLH - 8) / 2, 8, 8, COLORS.red);
        r.forEach((l, k) => text(tx + bullet, mid(ry + k * itemLH, itemLH, itemFont), l, itemFont, COLORS.white));
        ry += r.length * itemLH + itemGap;
      }
    }),
  });

  // Footer bar
  const FH = 172, fy = H - P - FH;
  const minGapAbove = 40;
  const top0 = P + LOGO;
  const gaps = blocks.map(b => Math.round(b.gapBefore * d.gap));
  const need = blocks.reduce((a, b, i) => a + b.h + gaps[i], 0) + minGapAbove;
  const spare = fy - top0 - need;
  const fits = spare >= 0;
  // Spare space goes into the gaps before HIRING NOW, the chips and the boxes
  // (flex blocks) and above the footer; capped so short posters stay tight.
  const flexCount = blocks.filter(b => b.flex).length;
  const share = fits ? Math.min(spare / (flexCount + 1), 70) : 0;
  let y = top0;
  blocks.forEach((b, i) => { y += gaps[i] + (b.flex ? share : 0); b.draw(Math.round(y)); y += b.h; });
  const contentBottom = y;

  rect(P, fy, CW, FH, COLORS.red);
  const fx = P + 40, fr = W - P - 40;
  const ctaFont = inter(800, 54), dmFont = inter(500, 26), siteFont = inter(800, 40), urlFont = inter(500, 22);
  const dm = "DM us or comment “Interested”";
  text(fx, fy + 84, "APPLY VIA TIN", ctaFont, COLORS.white, { spacing: 1 });
  text(fx, fy + 130, dm, dmFont, COLORS.soft);
  const arrowW = 34, site = "tinit.in";
  const siteW = m.width(siteFont, site) + 14 + arrowW;
  text(fr - arrowW - 14, fy + 80, site, siteFont, COLORS.white, { align: "right" });
  items.push({ type: "arrow", x: fr - arrowW, y: fy + 80 - m.cap(siteFont) / 2, w: arrowW, color: COLORS.white });
  // The job's short link, only if it fits cleanly beside the left column.
  const leftW = Math.max(m.width(ctaFont, "APPLY VIA TIN", 1), m.width(dmFont, dm));
  if (c.url && m.width(urlFont, c.url) <= fr - fx - Math.max(leftW, 0) - 36 && siteW <= fr - fx - leftW - 36) {
    text(fr, fy + 128, c.url, urlFont, COLORS.soft, { align: "right" });
  }

  return { items, fits, contentBottom, footerTop: fy };
}

// Drafts cannot be shared (no poster, no Share button).
export const isShareableJob = (job) => job?.status !== "draft" && job?.jobStatus !== "draft";

export const posterFileName = (job) =>
  `TIN-job-${String(job.title || "job").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "job"}.png`;
