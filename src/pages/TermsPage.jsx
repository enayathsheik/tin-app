// /terms — TIN Terms of Use. PLACEHOLDER (Dec 2026): the owner will paste
// the final text. When the terms change, bump CURRENT_TERMS_VERSION in
// src/data/consent.js (and currentTermsVersion() in firestore.rules) so
// everyone sees the consent screen again.
import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { JobsStyles } from "../components/jobs/jobsUi";
import { card, heading } from "../components/jobs/jobsStyle";

const p = { fontSize: 14, color: "var(--t2)", lineHeight: 1.6, margin: "0 0 8px" };

export function TermsPage() {
  return (
    <div className="tj-scroll"><div className="tj-wrap" style={{ maxWidth: 760 }}>
      <JobsStyles />
      <Helmet><title>Terms | TIN Jobs</title></Helmet>
      <div style={{ fontSize: 12, color: "var(--t3)", fontWeight: 700, marginBottom: 6 }}>
        <Link to="/jobs" style={{ color: "var(--t3)", textDecoration: "none" }}>Jobs</Link> / Terms
      </div>
      <div style={{ ...card, padding: 20 }}>
        <h1 style={{ ...heading, fontSize: 26, margin: "0 0 4px" }}>Terms of Use</h1>
        <p style={{ ...p, color: "var(--t3)" }}>TIN Jobs (tinit.in) · Version 1</p>
        <p style={p}>The full Terms of Use will be published here shortly.</p>
        <p style={p}>In short: candidate phone numbers, emails, addresses and CVs shared on TIN are for hiring for the job they were shared for, and nothing else. Employers must not ask candidates for money, deposits or fees. TIN will never sell your data.</p>
        <p style={p}>See also the <Link to="/privacy" style={{ color: "var(--acc)" }}>Privacy Policy</Link>. Questions: write to the TIN team through Messages.</p>
      </div>
    </div></div>
  );
}
