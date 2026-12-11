// Google Analytics (GA4 via Firebase Analytics, Dec 2026). Runs only on the
// real site in a production build (never localhost or the emulators), in
// browsers that support it. firebase/analytics is loaded on demand, so dev
// builds never pull it in; calls made before it's ready are queued.
//
// trackPage() — App.jsx, on every route / screen change (single-page app).
// track()     — the key events (utils/analytics.js EVENTS), from the code
//               that does the thing, after it succeeded.
// What may be sent (no personal data): see src/utils/analytics.js.
import { firebaseApp } from "../firebase/config";
import { analyticsAllowed, pageParams, safeParams } from "../utils/analytics.js";

let ready = null; // Promise<{ mod, analytics } | null>

function start() {
  if (ready) return ready;
  const allowed = typeof window !== "undefined" &&
    analyticsAllowed({ prod: import.meta.env.PROD, hostname: window.location.hostname });
  ready = !allowed ? Promise.resolve(null) : import("firebase/analytics").then(async (mod) => {
    if (!(await mod.isSupported())) return null;
    // Clean page details BEFORE analytics starts, so its own first events
    // (first_visit, session_start) never carry the raw address or tab title.
    mod.setDefaultEventParameters(pageParams(window.location.origin, window.location.pathname));
    const analytics = mod.initializeAnalytics(firebaseApp, {
      config: {
        send_page_view: false, // sent by trackPage(), cleaned
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
      },
    });
    return { mod, analytics };
  }).catch((e) => { console.warn("[analytics] not started:", e?.message || e); return null; });
  return ready;
}

let lastPath = "";
export function trackPage(pathname, screen = "") {
  start().then((a) => {
    if (!a) return;
    const p = pageParams(window.location.origin, pathname, screen);
    if (p.page_path === lastPath) return; // StrictMode / re-renders
    lastPath = p.page_path;
    a.mod.setDefaultEventParameters(p); // later events carry the clean page too
    a.mod.logEvent(a.analytics, "page_view", p);
  });
}

// Never throws and never blocks the caller.
export function track(name, params = {}) {
  start().then((a) => { if (a) a.mod.logEvent(a.analytics, name, safeParams(params)); })
    .catch(() => {});
}
