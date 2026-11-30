// Links people type in (store website and social pages). Part D.
// Only http(s) links are ever put in an href — never javascript:, data: etc.

const parse = (s) => {
  try { return new URL(s); } catch { return null; }
};

// A safe href for a typed link, or "" when it can't be one. "www.x.com"
// (no scheme) becomes "https://www.x.com". `allowPath`: an in-app path
// ("/store/abc") is kept as it is (never "//host", which leaves the site).
export function safeHref(value, { allowPath = false } = {}) {
  const s = typeof value === "string" ? value.trim() : "";
  if (!s) return "";
  if (allowPath && s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/\\")) return s;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s.replace(/^\/+/, "")}`;
  const u = parse(withScheme);
  if (!u || (u.protocol !== "https:" && u.protocol !== "http:") || !u.hostname.includes(".")) return "";
  return u.href;
}

// Which sites each social field accepts (host, or host + path prefix).
export const SOCIAL_SITES = {
  instagram: { label: "Instagram", hosts: ["instagram.com"], example: "https://instagram.com/yourshop" },
  facebook: { label: "Facebook", hosts: ["facebook.com", "fb.com", "fb.me"], example: "https://facebook.com/yourshop" },
  googleBusiness: {
    label: "Google Business page",
    hosts: ["business.google.com", "g.page", "maps.app.goo.gl", "goo.gl/maps", "google.com/maps", "maps.google.com", "share.google"],
    example: "https://maps.app.goo.gl/…",
  },
};
export const SOCIAL_FIELDS = Object.keys(SOCIAL_SITES);

const hostOf = (u) => u.hostname.toLowerCase().replace(/^(www\.|m\.)/, "");
const onSite = (u, rule) => {
  const [host, ...path] = rule.split("/");
  const h = hostOf(u);
  if (h !== host && !h.endsWith("." + host)) return false;
  return !path.length || u.pathname.toLowerCase().startsWith("/" + path.join("/"));
};

// "" when OK (empty is OK — the fields are optional), else what to fix.
export function socialLinkError(kind, value) {
  const site = SOCIAL_SITES[kind];
  const s = typeof value === "string" ? value.trim() : "";
  if (!site || !s) return "";
  const u = /^https?:\/\//i.test(s) ? parse(s) : null;
  if (!u) return `Paste the full link, starting with https:// (e.g. ${site.example}).`;
  if (!site.hosts.some(r => onSite(u, r))) return `That isn't a ${site.label} link (e.g. ${site.example}).`;
  return "";
}

// Link for a saved social value. Old Instagram values may be a plain
// handle ("@shop" or "shop") — those still open the profile.
export function socialHref(kind, value) {
  const s = typeof value === "string" ? value.trim() : "";
  if (!s || !SOCIAL_SITES[kind]) return "";
  if (kind === "instagram" && /^@?[A-Za-z0-9._]{1,30}$/.test(s)) return `https://instagram.com/${s.replace(/^@/, "")}`;
  // Saved before links were checked: "facebook.com/shop" without https://.
  const full = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s.replace(/^\/+/, "")}`;
  if (socialLinkError(kind, full)) return "";
  return safeHref(full);
}
