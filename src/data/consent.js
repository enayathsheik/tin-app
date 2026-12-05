// Data-sharing consent (Dec 2026). Texts, required boxes and the terms
// version. Rules mirror: firestore.rules consents / consentState /
// candidateSharesData() / employerConsented() — keep CURRENT_TERMS_VERSION
// in sync with currentTermsVersion() there.
//
// Bump CURRENT_TERMS_VERSION when the Terms or Privacy Policy change: every
// user whose latest consent is older sees the consent screen again.
export const CURRENT_TERMS_VERSION = 1;

// ── Job seeker ─────────────────────────────────────────────
// Hindi: the dataShare line is the owner's own text; the rest are our
// translation and should be checked by a native speaker before launch.
export const SEEKER_TEXT = {
  en: {
    title: "Your privacy, your choice",
    notice: "To help you get a job, TIN will share your phone number, email ID and CV with an employer only after that employer shortlists you for a job on TIN. Your full address is shared only if you choose. Employers may use your details only to contact you about that job. TIN will never sell your data. You can withdraw consent anytime from Profile → Privacy & Consent.",
    required: "Required",
    optional: "Optional",
    button: "Yes, I give my consent",
    gate: "Without your consent, your profile and job applications cannot go through on TIN.",
  },
  hi: {
    title: "आपकी प्राइवेसी, आपकी मर्ज़ी",
    notice: "आपको नौकरी दिलाने के लिए, TIN आपका फ़ोन नंबर, ईमेल आईडी और CV किसी नियोक्ता के साथ तभी साझा करेगा जब वह नियोक्ता आपको TIN पर किसी नौकरी के लिए शॉर्टलिस्ट करे। आपका पूरा पता सिर्फ़ तभी साझा होगा जब आप चाहें। नियोक्ता आपकी जानकारी का इस्तेमाल सिर्फ़ उसी नौकरी के बारे में आपसे संपर्क करने के लिए कर सकते हैं। TIN आपका डेटा कभी नहीं बेचेगा। आप कभी भी प्रोफ़ाइल → प्राइवेसी और सहमति में जाकर अपनी सहमति वापस ले सकते हैं।",
    required: "ज़रूरी",
    optional: "वैकल्पिक",
    button: "हाँ, मैं अपनी सहमति देता/देती हूँ",
    gate: "आपकी सहमति के बिना TIN पर आपकी प्रोफ़ाइल और नौकरी के आवेदन आगे नहीं बढ़ सकते।",
  },
};

// `terms` renders with links to /terms and /privacy (see ConsentScreen).
export const SEEKER_BOXES = [
  { key: "terms", required: true,
    en: "I agree to the TIN Terms & Privacy Policy.",
    hi: "मैं TIN की शर्तों और प्राइवेसी पॉलिसी से सहमत हूँ।" },
  { key: "dataShare", required: true,
    en: "I agree that TIN may share my phone number, email ID and CV with employers who shortlist me, for job-seeking purposes only.",
    hi: "मैं सहमत हूँ कि TIN मेरा फ़ोन नंबर, ईमेल आईडी और CV सिर्फ़ नौकरी के उद्देश्य से उन नियोक्ताओं के साथ साझा कर सकता है जो मुझे शॉर्टलिस्ट करते हैं।" },
  { key: "address", required: false,
    en: "Also share my full address (otherwise employers see only my city/area).",
    hi: "मेरा पूरा पता भी साझा करें (वरना नियोक्ता सिर्फ़ मेरा शहर/इलाक़ा देखेंगे)।" },
  { key: "salary", required: false,
    en: "Show my expected salary to employers.",
    hi: "मेरी अपेक्षित सैलरी नियोक्ताओं को दिखाएँ।" },
  { key: "alerts", required: false,
    en: "Send me job alerts on WhatsApp / SMS / email.",
    hi: "मुझे WhatsApp / SMS / ईमेल पर नौकरी की सूचनाएँ भेजें।" },
  { key: "adult", required: true,
    en: "I am 18 or older and the information I give is true.",
    hi: "मेरी उम्र 18 साल या उससे ज़्यादा है और मेरी दी हुई जानकारी सही है।" },
];

// ── Employer ───────────────────────────────────────────────
export const EMPLOYER_TEXT = {
  title: "Candidate data is for hiring only",
  button: "Yes, I give my consent — post job",
  gate: "Without your consent, you cannot post jobs or shortlist candidates on TIN.",
};
// `undertaking` takes the business name (function), `terms` renders links.
export const EMPLOYER_BOXES = [
  { key: "terms", required: true, en: "I agree to the TIN Terms & Privacy Policy." },
  { key: "shareRecruiter", required: true, en: "TIN may share my recruiter name, phone number and email with candidates for my jobs." },
  { key: "undertaking", required: true,
    en: (biz) => `Undertaking on behalf of ${biz || "my business"}: candidate phone numbers, emails, addresses and CVs will be used only to hire for jobs posted on TIN. We will not sell, share, bulk copy, use for marketing, or add candidates to groups without their permission, and we will delete them once hiring is over.` },
  { key: "genuine", required: true, en: "This is a genuine vacancy. No money, deposit or fee will be asked from candidates." },
  { key: "authorised", required: true, en: "I am authorised to act for this business and I am responsible for my staff who use TIN." },
];

export const BOXES = { seeker: SEEKER_BOXES, employer: EMPLOYER_BOXES };

// All boxes unticked (the default on every screen).
export const emptyBoxes = (kind) => Object.fromEntries(BOXES[kind].map(b => [b.key, false]));

// Are all REQUIRED boxes ticked?
export const requiredTicked = (kind, boxes = {}) => BOXES[kind].every(b => !b.required || boxes[b.key] === true);

// state = consentState/{uid} doc data (or null). Does this user still need
// to see the consent screen for `kind` ("seeker" | "employer")?
export function needsConsent(state, kind) {
  const s = state?.[kind];
  if (!s || !(Number(s.termsVersion) >= CURRENT_TERMS_VERSION)) return true;
  return !requiredTicked(kind, s.boxes);
}

// Contact details may be shown to a shortlisting employer only while this
// is true (mirrors firestore.rules candidateSharesData()).
export const sharesData = (state) => state?.seeker?.boxes?.dataShare === true;

// Which consent screen a user gets at login: business accounts the
// employer one, job seekers the seeker one, others none (they are asked
// when they apply / post).
export function loginConsentKind(role, isEmployerRole) {
  if (isEmployerRole) return "employer";
  if (role === "jobseeker") return "seeker";
  return null;
}

// Business name for the undertaking line.
export const businessNameOf = (user) =>
  user?.jobBusiness?.name || user?.businessName || user?.company || user?.storeName || user?.name || "";
