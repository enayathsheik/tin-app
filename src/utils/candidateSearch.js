// Find candidates (A1): the search fields kept on jobProfiles/{uid}. City and
// experience are typed freely, so they are also stored in a form the database
// can filter on. Plain functions, zero React/Firebase imports — unit-tested.
import { FUNCS, TRADES } from "../data/jobsTaxonomy.js";

// The four "looking" visibilities. Keep in sync with searchFieldsOk() in
// firestore.rules.
export const LOOKING = ["actively_looking", "open_to_opportunities", "freelance_project", "employed_open_suitable"];

// On employer search = the person said yes AND is looking. The rules refuse a
// save where `searchable` says anything else.
export const isSearchable = (p) => p?.openToEmployers === true && LOOKING.includes(p?.visibility);

export const EXP_BANDS = [
  { key: "0_1", label: "0–1 years" },
  { key: "2_4", label: "2–4 years" },
  { key: "5_9", label: "5–9 years" },
  { key: "10_plus", label: "10+ years" },
];

// years: a number, or null / "" when not given (→ "": not in any band).
export function expBand(years) {
  if (years == null || years === "") return "";
  const n = Number(years);
  if (!Number.isFinite(n) || n < 0) return "";
  if (n < 2) return "0_1";
  if (n < 5) return "2_4";
  if (n < 10) return "5_9";
  return "10_plus";
}

// Other names and Hindi spellings → one key per city.
const CITY_NAMES = {
  mumbai: ["bombay", "मुंबई", "मुम्बई", "बंबई"],
  "navi mumbai": ["new mumbai", "नवी मुंबई", "नवी मुम्बई"],
  thane: ["thana", "ठाणे", "थाने"],
  pune: ["poona", "पुणे", "पूना"],
  nagpur: ["नागपुर", "नागपूर"],
  nashik: ["nasik", "नासिक", "नाशिक"],
  delhi: ["new delhi", "दिल्ली", "नई दिल्ली"],
  noida: ["नोएडा"],
  gurugram: ["gurgaon", "गुरुग्राम", "गुड़गांव", "गुड़गाँव"],
  ghaziabad: ["गाज़ियाबाद", "गाजियाबाद"],
  faridabad: ["फरीदाबाद", "फ़रीदाबाद"],
  bengaluru: ["bangalore", "banglore", "बेंगलुरु", "बंगलौर"],
  hyderabad: ["हैदराबाद"],
  secunderabad: ["सिकंदराबाद"],
  chennai: ["madras", "चेन्नई"],
  kolkata: ["calcutta", "कोलकाता"],
  ahmedabad: ["ahmadabad", "अहमदाबाद"],
  surat: ["सूरत"],
  vadodara: ["baroda", "वडोदरा"],
  jaipur: ["जयपुर"],
  lucknow: ["लखनऊ"],
  kanpur: ["कानपुर"],
  indore: ["इंदौर"],
  bhopal: ["भोपाल"],
  patna: ["पटना"],
  kochi: ["cochin"],
  kozhikode: ["calicut"],
  thiruvananthapuram: ["trivandrum"],
  visakhapatnam: ["vizag"],
  mysuru: ["mysore"],
  mangaluru: ["mangalore"],
  prayagraj: ["allahabad", "प्रयागराज", "इलाहाबाद"],
  varanasi: ["banaras", "benares", "वाराणसी", "बनारस"],
};

// Same text clean-up for what's typed and for the list above. NFKD + NFC makes
// the two ways of typing ड़ / ज़ the same; marks (\p{M}) must stay for Hindi.
const clean = (raw) => String(raw ?? "").normalize("NFKD").normalize("NFC").toLowerCase()
  .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

const ALIAS = new Map(Object.entries(CITY_NAMES).flatMap(([key, names]) => names.map(n => [clean(n), key])));

// "Thane (W)", "thane west, Maharashtra" and "ठाणे" → "thane". A pincode or
// anything after a comma is ignored.
export function cityKey(raw) {
  let c = clean(String(raw ?? "").split(/[,/(\n]/)[0]).replace(/\b\d{6}\b/g, " ").replace(/\s+/g, " ").trim();
  c = ALIAS.get(c) || c;
  c = c.replace(/ (west|east|north|south|w|e)$/, "").replace(/ (city|district)$/, "");
  return (ALIAS.get(c) || c).slice(0, 80);
}

// ── Word search (Dec 2026) ──────────────────────────────────
// The database can't search text, so each profile stores its words
// (searchTokens): role, trades and functions (English + Hindi names), skills,
// city and work areas. The search box matches one word with array-contains.
// Keep MAX_TOKENS in sync with searchFieldsOk() in firestore.rules.
export const MAX_TOKENS = 60;
const MAX_TOKEN_LEN = 30;
const STOP = new Set(["and", "the", "of", "in", "for", "with", "to", "a", "an", "at", "or", "on", "work", "worker"]);
// One word as stored / searched: cleaned, lower-case, city aliases folded.
export function searchToken(raw) {
  const w = clean(raw).replace(/\s+/g, "");
  if (w.length < 2 || STOP.has(w)) return "";
  return (ALIAS.get(w) || w).slice(0, MAX_TOKEN_LEN);
}
// Every word in a text, in order, no blanks.
export const searchWords = (text) => clean(text).split(" ").map(searchToken).filter(Boolean);

export function searchTokensOf(pub = {}) {
  const label = (list, k) => { const x = list.find(o => o.key === k); return x ? [x.label, x.labelHi || ""] : []; };
  const texts = [
    pub.role,
    ...(pub.trades || []).flatMap(k => label(TRADES, k)),
    ...(pub.functions || []).flatMap(k => label(FUNCS, k)),
    ...(Array.isArray(pub.skills) ? pub.skills : String(pub.skills || "").split(",")),
    pub.city, cityKey(pub.city), pub.areas,
  ];
  const out = [];
  for (const t of texts) for (const w of searchWords(t)) if (!out.includes(w)) out.push(w);
  return out.slice(0, MAX_TOKENS);
}

// A typed search → the one word the database filters on (the longest) and
// the rest, checked on the loaded page.
export function splitSearch(text) {
  const words = [...new Set(searchWords(text))];
  if (!words.length) return { server: "", rest: [] };
  const server = [...words].sort((a, b) => b.length - a.length)[0];
  return { server, rest: words.filter(w => w !== server) };
}
// Does a loaded profile have every one of these words (prefix match)?
export const hasWords = (p, words) => {
  const mine = p?.searchTokens?.length ? p.searchTokens : searchTokensOf(p);
  return words.every(w => mine.some(m => m.startsWith(w)));
};

// The fields to store, from the shareable profile doc.
export const searchFields = (pub) => ({ cityKey: cityKey(pub?.city), expBand: expBand(pub?.experienceYears), searchTokens: searchTokensOf(pub) });

// ── Find candidates (A3) ─────────────────────────────────────
export const EMPTY_CANDIDATE_FILTERS = { lane: "", trade: "", fn: "", city: "", exp: "", avail: "", q: "" };

// Filters → Firestore conditions [field, op, value]. `searchable` is always
// there: the rules refuse any wider list. A query can hold one array-contains:
// a trade (skilled) or a function (professional), never both.
// A search word takes the one array-contains; a trade / function chosen as
// well is then checked on the loaded page (pageFilter).
export function candidateFilters(f = {}) {
  const out = [["searchable", "==", true]];
  const word = splitSearch(f.q).server;
  if (f.lane) out.push(["lane", "==", f.lane]);
  if (word) out.push(["searchTokens", "array-contains", word]);
  else if (f.trade && f.lane === "skilled") out.push(["trades", "array-contains", f.trade]);
  else if (f.fn && f.lane === "professional") out.push(["functions", "array-contains", f.fn]);
  const city = cityKey(f.city);
  if (city) out.push(["cityKey", "==", city]);
  if (f.exp) out.push(["expBand", "==", f.exp]);
  if (f.avail) out.push(["availability", "==", f.avail]);
  return out;
}

// What the query couldn't filter: other search words, and trade / function
// when a search word took the array-contains.
export function pageFilter(f = {}) {
  const { server, rest } = splitSearch(f.q);
  return (p) => hasWords(p, rest)
    && (!server || !f.trade || f.lane !== "skilled" || (p.trades || []).includes(f.trade))
    && (!server || !f.fn || f.lane !== "professional" || (p.functions || []).includes(f.fn));
}

// What an employer sees of a person on search: the same card as an applicant
// before shortlist (applicationSnapshot), from the shareable profile only.
const SNAPSHOT_KEYS = ["lane", "role", "trades", "functions", "experienceYears", "education", "educationText", "skills", "history", "projects", "city", "areas", "languages", "availability"];
export const candidateSnapshot = (p) => Object.fromEntries(SNAPSHOT_KEYS.filter(k => p?.[k] !== undefined).map(k => [k, p[k]]));
