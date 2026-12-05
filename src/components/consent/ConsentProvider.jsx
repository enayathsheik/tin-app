// Consent (Dec 2026): loads the signed-in user's consentState, shows the
// consent screen at login when their latest consent is missing or older
// than CURRENT_TERMS_VERSION, and gates actions through ensure() (see
// consentContext.js). The screen has no close option (owner decision), so
// ensure() only resolves — true — after the user agrees.
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { loadConsentState, saveConsent } from "../../lib/consent";
import { businessNameOf, loginConsentKind, needsConsent } from "../../data/consent";
import { usesEmployerMenus } from "../../data/features";
import { ConsentContext } from "./consentContext";
import { ConsentScreen } from "./ConsentScreen";

export function ConsentProvider({ user, children }) {
  const uid = user?.uid;
  const isAdmin = user?.role === "admin";
  const active = !!uid && !isAdmin;
  // Both keyed by uid, so another account never sees the last one's state.
  const [stored, setStored] = useState({ uid: null, data: null });
  const [screenState, setScreenState] = useState(null); // { uid, kind, resolvers }
  const loadRef = useRef({ uid: null, promise: Promise.resolve(null) });
  const stateRef = useRef({ uid: null, data: null }); // latest, for ensure()

  const putState = useCallback((forUid, data) => {
    stateRef.current = { uid: forUid, data };
    setStored({ uid: forUid, data });
  }, []);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const promise = loadConsentState(uid).catch(e => { console.error("[consent] load failed:", e); return null; });
    loadRef.current = { uid, promise };
    promise.then(s => {
      if (cancelled) return;
      putState(uid, s);
      // Existing users: show the screen at their next login.
      const kind = loginConsentKind(user?.role, usesEmployerMenus(user?.role));
      if (kind && needsConsent(s, kind)) setScreenState(cur => (cur?.uid === uid ? cur : { uid, kind, resolvers: [] }));
    });
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- reload per account
  }, [uid, active]);

  const loaded = !active || stored.uid === uid;
  const state = active && stored.uid === uid ? stored.data : null;
  const screen = screenState?.uid === uid ? screenState : null;
  // The screen links to /terms and /privacy (new tab): let them be read there.
  const { pathname } = useLocation();
  const readingPolicy = pathname === "/terms" || pathname === "/privacy";

  const ensure = useCallback(async (kind) => {
    if (!uid) return false;
    if (isAdmin) return true;
    const s = stateRef.current.uid === uid ? stateRef.current.data
      : loadRef.current.uid === uid ? await loadRef.current.promise : await loadConsentState(uid).catch(() => null);
    if (!needsConsent(s, kind)) return true;
    return new Promise(resolve => {
      setScreenState(cur => (cur?.uid === uid && cur.kind === kind
        ? { ...cur, resolvers: [...cur.resolvers, resolve] }
        : { uid, kind, resolvers: [resolve] }));
    });
  }, [uid, isAdmin]);

  // Privacy & Consent page + the screen both write through here.
  const save = useCallback(async (kind, boxes, opts = {}) => {
    const { entry } = await saveConsent(user, kind, boxes, { businessName: businessNameOf(user), ...opts });
    const prev = stateRef.current.uid === user.uid ? stateRef.current.data : null;
    putState(user.uid, { ...(prev || {}), [kind]: entry });
    return entry;
  }, [user, putState]);

  const accept = async (boxes, language) => {
    const { kind, resolvers } = screen;
    await save(kind, boxes, { language, source: "screen" });
    setScreenState(null);
    resolvers.forEach(r => r(true));
  };

  return (
    <ConsentContext.Provider value={{ state, loaded, ensure, save }}>
      {children}
      {screen && !readingPolicy && <ConsentScreen key={`${uid}:${screen.kind}`} kind={screen.kind} user={user} onAccept={accept} />}
    </ConsentContext.Provider>
  );
}
