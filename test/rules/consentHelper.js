// Consent (Dec 2026) test helper: give these uids a full job-seeker AND
// employer consent on file (rules off), so tests about other features keep
// testing those features. The consent gate itself: consent.test.js.
import { doc, setDoc } from "firebase/firestore";
import { CURRENT_TERMS_VERSION } from "../../src/data/consent.js";

export const SEEKER_ALL = { terms: true, dataShare: true, address: false, salary: false, alerts: false, adult: true };
export const EMPLOYER_ALL = { terms: true, shareRecruiter: true, undertaking: true, genuine: true, authorised: true };

export function seedConsents(testEnv, uids) {
  return testEnv.withSecurityRulesDisabled(async (c) => {
    const at = new Date();
    for (const uid of uids) {
      await setDoc(doc(c.firestore(), "consentState", uid), {
        seeker: { boxes: SEEKER_ALL, termsVersion: CURRENT_TERMS_VERSION, recordId: "seed", at },
        employer: { boxes: EMPLOYER_ALL, termsVersion: CURRENT_TERMS_VERSION, recordId: "seed", at },
        updatedAt: at,
      });
    }
  });
}
