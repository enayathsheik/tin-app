// Consent (Dec 2026): context + hook, filled by <ConsentProvider>.
//   const { ensure } = useConsent();
//   if (!(await ensure("seeker"))) return;   // before apply / profile save
//   if (!(await ensure("employer"))) return; // before posting / shortlisting
import { createContext, useContext } from "react";

export const ConsentContext = createContext({ state: null, loaded: true, ensure: async () => true, save: async () => {} });
export const useConsent = () => useContext(ConsentContext);
