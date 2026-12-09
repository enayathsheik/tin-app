// Admin → TIN Jobs Admin: rows, counts, filters and export shapes.
import { describe, expect, it } from "vitest";
import {
  BUSINESS_FILTER, EMPTY_FILTERS, JOB_FILTER, SEEKER_FILTER,
  activityExport, applicantRow, approvalExport, buildActivity, buildApprovals, buildBusinesses, buildEmployers, buildJobs, buildSeekers,
  businessExport, contactsNeeded, distinct, filterRows, isBusinessStore, jobExport, jobState, matchesSearch, realEmail, resumeSource, seekerExport, summarise, toDate, ymd,
  fieldText, isInternalField, otherDetails, seekerConsent, whatsappLink, UNASSIGNED_LABEL, isUnassignedJob,
} from "../../src/utils/jobsAdmin.js";

const ts = (iso) => ({ toDate: () => new Date(iso), seconds: new Date(iso).getTime() / 1000 });
const users = [
  { id: "c1", name: "Account Name", phone: "9111111111", email: "9111111111@phone.tinit.in", createdAt: "2026-11-23T04:00:00" },
  { id: "c2", name: "Applied Only", email: "c2@x.com", createdAt: "2026-11-10T04:00:00" },
  { id: "e1", name: "Owner One", role: "retailer", email: "e1@x.com", phone: null, storeId: "s1", verificationStatus: "verified", createdAt: "2026-11-01T04:00:00" },
  { id: "e2", name: "Poster", role: "consumer", email: "e2@x.com", jobBusiness: { name: "Two Tiles", city: "Pune" }, createdAt: "bad date" },
  { id: "e3", name: "Quiet Retailer", role: "retailer", storeName: "Quiet", city: "Surat", createdAt: "2026-11-24T04:00:00" },
  { id: "x", name: "Nobody", role: "consumer", createdAt: "2026-10-01T04:00:00" },
];
const profiles = [{ id: "c1", name: "Prakash", city: "Thane", trades: ["mason"], experienceYears: 0, skills: ["Tiling"], visibility: "not_discoverable", createdAt: ts("2026-11-22T10:00:00") }];
const privates = [{ id: "c1", phone: "9769031000", email: "p@x.com", expectedPay: "₹950", showPayToEmployers: false, cv: { path: "resumes/c1/profile/1_cv.pdf", fileName: "cv.pdf" } }];
const jobs = [
  { id: "j1", jobTitle: "Masons", businessName: "One Co", postedByUid: "e1", city: "Thane", status: "approved", jobStatus: "live", lane: "skilled", trade: "mason", contactPhone: "9222222222", shortlistCount: 1, createdAt: ts("2026-11-20T10:00:00") },
  { id: "j2", jobTitle: "Sales", businessName: "Two Tiles", postedByUid: "e2", city: "Pune", status: "pending", createdAt: ts("2026-11-21T10:00:00") },
  { id: "j3", jobTitle: "Old", postedByUid: "e1", status: "approved", jobStatus: "filled" },
];
const applications = [
  { id: "j1_c1", jobId: "j1", applicantUid: "c1", applicantName: "Prakash", stage: "shortlisted", hasCv: true, createdAt: ts("2026-11-22T10:00:00") },
  { id: "j1_c2", jobId: "j1", applicantUid: "c2", applicantName: "Applied", stage: "not_selected", contactUnlockedAt: ts("2026-11-22T10:00:00"), hasCv: true, profileSnapshot: { city: "Vashi", role: "Helper" }, createdAt: ts("2026-11-21T10:00:00") },
  { id: "j3_c1", jobId: "j3", applicantUid: "c1", stage: "submitted", createdAt: ts("2026-11-19T10:00:00") },
];
const contacts = { j1_c2: { applicantPhone: "9333333333", applicantEmail: "c2@real.com", resumePath: "resumes/c2/j1/1_cv.pdf", resumeFileName: "c2.pdf" } };
const jobRows = buildJobs({ jobs, applications, users, limit: 10 });
const seekers = buildSeekers({ profiles, privates, users, applications, contacts });
const employers = buildEmployers({ users, jobRows, stores: { s1: { id: "s1", storeName: "One Store", city: "Mumbai" } } });
const by = (rows, k, v) => rows.find(r => r[k] === v);

describe("job seekers", () => {
  it("everyone with a profile or an application, and nobody else", () => {
    expect(seekers.map(x => x.uid).sort()).toEqual(["c1", "c2"]);
  });

  it("shows contact, hidden pay, resume and counts from the profile", () => {
    expect(by(seekers, "uid", "c1")).toMatchObject({
      name: "Prakash", phone: "9769031000", email: "p@x.com", city: "Thane", experienceYears: "0",
      expectedPay: "₹950", payHidden: true, applied: 2, shortlisted: 1, hasProfile: true,
      resume: { path: "resumes/c1/profile/1_cv.pdf", fileName: "cv.pdf" },
    });
  });

  it("falls back to the application's contact and CV for people without a profile", () => {
    expect(by(seekers, "uid", "c2")).toMatchObject({
      phone: "9333333333", email: "c2@real.com", city: "Vashi", roleText: "Helper", hasProfile: false,
      applied: 1, shortlisted: 1, resume: { path: "resumes/c2/j1/1_cv.pdf" },
    });
    expect(contactsNeeded({ privates, applications })).toEqual(["j1_c2"]);
  });

  it("an account signed up as a job seeker counts, even with no profile and no applications", () => {
    const u2 = [...users, { id: "js", name: "New Seeker", role: "jobseeker", phone: "9444444444", email: "js@x.com", city: "Nashik", createdAt: "2026-11-24T04:00:00" }];
    const rows = buildSeekers({ profiles, privates, users: u2, applications, contacts });
    expect(rows.map(x => x.uid).sort()).toEqual(["c1", "c2", "js"]);
    const row = by(rows, "uid", "js");
    expect(row).toMatchObject({
      profile: "No profile", hasProfile: false, name: "New Seeker", phone: "9444444444", email: "js@x.com", city: "Nashik",
      applications: [], applied: 0, shortlisted: 0, resume: null, snapshot: {},
    });
    expect(ymd(row.joined)).toBe("2026-11-24");
    expect(row.raw).toEqual({ pub: null, priv: null, user: u2[u2.length - 1] });
    expect(row).toMatchObject({ signUpMethod: "Email", accountRole: "Job seeker", accountEmail: "js@x.com", missing: ["role / trade", "no resume"] });
    expect(seekerExport(row)).toMatchObject({ "Has job profile": "No", "Sign-up method": "Email", Missing: "role / trade, no resume", "Last updated": "" });
    // The Profile filter's "No profile" finds them.
    expect(filterRows(rows, { ...EMPTY_FILTERS, status: "No profile" }, SEEKER_FILTER).map(r => r.uid).sort()).toEqual(["c2", "js"]);
    const sum = summarise({ users: u2, seekers: rows, employers, jobRows, applications });
    expect(sum).toMatchObject({ seekers: 3, seekersWithProfile: 1 });
  });

  it("full details on the row: raw docs, profile extras, account, missing", () => {
    const c1 = by(seekers, "uid", "c1");
    expect(c1.raw).toEqual({ pub: profiles[0], priv: privates[0], user: users[0] });
    expect(c1).toMatchObject({ signUpMethod: "Mobile number", accountEmail: "", showPay: false, missing: ["role / trade"] }); // no lane saved: same rule as the Profile pill
    expect(by(seekers, "uid", "c1").profile).toBe("Incomplete");
    const [r] = buildSeekers({
      profiles: [{ id: "p", name: "Asha", lane: "professional", workTypePrefs: ["full_time", "nope"], availability: "immediate", languages: "Hindi, Marathi",
        education: "diploma", history: [{ role: "Cashier", org: "Shop", years: "2" }], projects: "Billing", updatedAt: ts("2026-12-01T10:00:00") }],
      privates: [{ id: "p", showPayToEmployers: true }], users: [{ id: "p", handle: "asha", role: "jobseeker" }], applications: [],
    });
    expect(r).toMatchObject({ lookingFor: ["Full-time"], availability: "Immediate", languages: "Hindi, Marathi", education: "Diploma",
      history: ["Cashier · Shop · 2"], projects: "Billing", showPay: true, handle: "asha", missing: ["mobile", "role", "city", "no resume"] });
    expect(ymd(r.updated)).toBe("2026-12-01");
    expect(seekerExport(r)).toMatchObject({ "Looking for": "Full-time", Languages: "Hindi, Marathi", Education: "Diploma", Availability: "Immediate", "Last updated": "2026-12-01", Handle: "@asha" });
  });

  it("survives a profile doc with missing or odd fields", () => {
    const rows = buildSeekers({ profiles: [{ id: "z", skills: "x", trades: null, experienceYears: {} }], privates: [{ id: "z", cv: "bad" }], users: [], applications: [] });
    expect(rows[0]).toMatchObject({ name: "(no name)", phone: "", email: "", skills: [], experienceYears: "", resume: null, created: null });
  });
});

describe("candidate page: other details, WhatsApp, consent", () => {
  it("other details: only fields not shown above, never internal ones", () => {
    const raw = {
      pub: { name: "Asha", city: "Pune", searchable: true, searchTokens: ["asha"], cityKey: "pune", expBand: "0_1", keywords: ["x"], id: "p", uid: "p",
        shownPay: "₹20k", openToEmployersAt: ts("2026-12-02T10:00:00"), certificates: ["Forklift", "First aid"], empty: "", none: null },
      priv: { phone: "9", cv: { path: "x" }, note: { from: "call", ok: true } },
      user: { name: "A", email: "9111111111@phone.tinit.in", workEmail: "9111111111@phone.tinit.in", storeId: "s1", nameLower: "a", paid: true,
        points: 0, level: "Bronze", createdAt: "2026-11-01T04:00:00.000Z", altEmail: "9111111111@phone.tinit.in" },
    };
    const groups = otherDetails(raw);
    const flat = Object.fromEntries(groups.flatMap(g => g.rows.map(([k, v]) => [`${g.doc}.${k}`, v])));
    expect(flat).toEqual({
      "pub.Certificates": "Forklift, First aid",
      "pub.Open to employers at": toDate(ts("2026-12-02T10:00:00")).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }),
      "pub.Shown pay": "₹20k",
      "priv.Note": "From: call; Ok: Yes",
      "user.Level": "Bronze",
      "user.Paid": "Yes",
      "user.Points": "0",
    });
    for (const k of ["searchable", "searchTokens", "cityKey", "expBand", "keywords", "id", "uid", "storeId", "nameLower", "searchKeywords"]) expect(isInternalField(k)).toBe(true);
    for (const k of ["paid", "shownPay", "certificates", "valid"]) expect(isInternalField(k)).toBe(false);
    expect(otherDetails({ pub: null, priv: null, user: null })).toEqual([]);
    expect(fieldText([{ role: "Cashier", org: "Shop" }, "x"])).toBe("Cashier · Shop, x");
  });

  it("WhatsApp link: 10-digit mobile, +91 / 0 prefixes, message with the name", () => {
    const link = whatsappLink("+91 98765 43210", "Asha");
    expect(link.startsWith("https://wa.me/919876543210?text=")).toBe(true);
    expect(decodeURIComponent(link.split("text=")[1])).toBe("Hi Asha, thanks for joining TIN Career Growth Portal. Please complete your job profile at tinit.in so employers can find you.");
    expect(whatsappLink("09876543210", "(no name)")).toContain(encodeURIComponent("Hi there,"));
    expect(whatsappLink("12345", "A")).toBe("");
    expect(whatsappLink("", "A")).toBe("");
  });

  it("consent: the latest job-seeker record, with history", () => {
    expect(seekerConsent([])).toBe(null);
    const sc = seekerConsent([
      { id: "a", role: "jobseeker", boxes: { dataShare: false }, createdAt: ts("2026-12-01T10:00:00") },
      { id: "e", role: "employer", boxes: { terms: true }, createdAt: ts("2026-12-05T10:00:00") },
      { id: "b", role: "jobseeker", boxes: { dataShare: true, terms: true }, termsVersion: "2026-12", source: "privacy_page", language: "hi", createdAt: ts("2026-12-03T10:00:00") },
    ]);
    expect(sc).toMatchObject({ dataShare: true, termsVersion: "2026-12", source: "Privacy page", language: "hi" });
    expect(sc.history.map(h => [h.id, h.dataShare])).toEqual([["b", true], ["a", false]]);
  });
});

describe("employers", () => {
  it("posters and business accounts, not plain accounts", () => {
    expect(employers.map(e => e.uid).sort()).toEqual(["e1", "e2", "e3"]);
  });
  it("business, contact, verification, jobs and shortlists used", () => {
    expect(by(employers, "uid", "e1")).toMatchObject({ business: "One Store", contact: "Owner One", phone: "9222222222", email: "e1@x.com", city: "Mumbai", verified: "Verified", jobs: 2, openJobs: 1, slots: 1, slotsTotal: 20 });
    expect(by(employers, "uid", "e2")).toMatchObject({ business: "Two Tiles", city: "Pune", verified: "Not verified", jobs: 1 });
    expect(by(employers, "uid", "e3")).toMatchObject({ business: "Quiet", jobs: 0, type: "Retailer" });
  });
});

describe("jobs", () => {
  it("one state per job", () => {
    expect(jobRows.map(j => [j.id, j.state])).toEqual([["j2", "pending"], ["j1", "open"], ["j3", "filled"]]);
    expect(jobState({ status: "approved" })).toBe("open"); // before jobStatus existed
    expect(jobState({ status: "rejected" })).toBe("rejected");
    expect(jobState({ status: "approved", jobStatus: "paused" })).toBe("paused");
    expect(jobState({})).toBe("pending");
  });
  it("applicants, slots used and everyone shortlisted", () => {
    expect(by(jobRows, "id", "j1")).toMatchObject({ applicants: 2, slots: 1, limit: 10, shortlisted: 2, full: false });
  });
  it("admin drafts, unassigned TIN Careers jobs and who posted", () => {
    expect(jobState({ status: "draft", jobStatus: "draft" })).toBe("draft");
    expect(jobState({ status: "taken_down", jobStatus: "draft" })).toBe("rejected");
    const rows = buildJobs({ users, applications: [], limit: 10, jobs: [
      { id: "u1", jobTitle: "Helper", businessName: "TIN Careers", postedByUid: null, ownerType: "tin_admin", postedByAdmin: true, status: "draft", jobStatus: "draft" },
      { id: "b1", jobTitle: "Sales", businessName: "One Co", postedByUid: "e1", postedByAdmin: true, status: "approved", jobStatus: "live" },
    ] });
    expect(by(rows, "id", "u1")).toMatchObject({ employer: UNASSIGNED_LABEL, unassigned: true, postedBy: "tin_admin", state: "draft" });
    expect(by(rows, "id", "b1")).toMatchObject({ employer: "One Co", unassigned: false, postedBy: "tin_admin", state: "open" });
    expect(by(jobRows, "id", "j1")).toMatchObject({ unassigned: false, postedBy: "business" });
    expect(isUnassignedJob({ ownerType: "tin_admin", postedByUid: "e1" })).toBe(false); // assigned since
    expect(jobExport(by(rows, "id", "b1"))["Posted by"]).toBe("TIN admin");
  });
});

describe("summary", () => {
  const sum = summarise({ users, seekers, employers, jobRows, applications }, new Date("2026-11-24T12:00:00")); // a Tuesday
  it("counts everything; the job states add up to all jobs", () => {
    expect(sum).toMatchObject({ seekers: 2, seekersWithProfile: 1, employers: 3, employersPosting: 2, accounts: 6, jobs: 3, applications: 3, shortlists: 2 });
    expect(Object.values(sum.jobsByState).reduce((a, b) => a + b, 0)).toBe(3);
  });
  it("sign-ups today and since Monday; accounts with a bad date are not counted", () => {
    expect([sum.signupsToday, sum.signupsWeek]).toEqual([1, 2]);
  });
});

describe("resumes", () => {
  it("only the candidate's own folder, or a Firebase Storage link", () => {
    expect(resumeSource("c1", { path: "resumes/c1/j/x.pdf" })).toMatchObject({ path: "resumes/c1/j/x.pdf" });
    expect(resumeSource("c1", { path: "resumes/c2/j/x.pdf" })).toBeNull();
    expect(resumeSource("c1", { path: "resumes/c1/../c2/x.pdf" })).toBeNull();
    expect(resumeSource("c1", { url: "https://firebasestorage.googleapis.com/v0/b/x" })).toMatchObject({ url: expect.any(String) });
    for (const url of ["javascript:alert(1)", "http://firebasestorage.googleapis.com/x", "https://evil.com/firebasestorage.googleapis.com/", "https://firebasestorage.googleapis.com.evil.com/", "data:text/html,x"]) {
      expect(resumeSource("c1", { url })).toBeNull();
    }
  });
});

describe("search and filters", () => {
  const run = (rows, f, spec) => filterRows(rows, { ...EMPTY_FILTERS, ...f }, spec);
  it("search: all words, any field, and phone numbers however they're written", () => {
    expect(run(seekers, { q: "prakash thane" }, SEEKER_FILTER).map(r => r.uid)).toEqual(["c1"]);
    expect(run(seekers, { q: "tiling" }, SEEKER_FILTER)).toHaveLength(1);
    expect(run(seekers, { q: "zzz" }, SEEKER_FILTER)).toHaveLength(0);
    expect(matchesSearch("+91 97690 31000", "9769031000")).toBe(true);
    expect(run(employers, { q: "e2@x.com" }, BUSINESS_FILTER).map(r => r.uid)).toEqual(["e2"]);
  });
  it("city (any case), role, status, date range", () => {
    expect(run(jobRows, { city: "thane" }, JOB_FILTER).map(r => r.id)).toEqual(["j1"]);
    expect(run(seekers, { role: "Helper" }, SEEKER_FILTER).map(r => r.uid)).toEqual(["c2"]);
    expect(run(jobRows, { status: "pending" }, JOB_FILTER).map(r => r.id)).toEqual(["j2"]);
    expect(run(jobRows, { from: "2026-11-21", to: "2026-11-21" }, JOB_FILTER).map(r => r.id)).toEqual(["j2"]);
    expect(run(jobRows, { from: "2026-01-01" }, JOB_FILTER).map(r => r.id)).toEqual(["j2", "j1"]); // no date → left out
  });
  it("business (any case) and posted-by", () => {
    expect(run(jobRows, { business: "one co" }, JOB_FILTER).map(r => r.id)).toEqual(["j1"]);
    expect(run(jobRows, { postedBy: "business" }, JOB_FILTER)).toHaveLength(3);
    expect(run(jobRows, { postedBy: "tin_admin" }, JOB_FILTER)).toHaveLength(0);
    expect(run(seekers, { business: "x", postedBy: "tin_admin" }, SEEKER_FILTER)).toHaveLength(2); // not a seeker filter
  });
  it("distinct ignores case and blanks", () => {
    expect(distinct(["Pune", "pune ", "", null, "Agra"])).toEqual(["Agra", "Pune"]);
  });
});

describe("export + helpers", () => {
  it("exports carry phone, email and resume link", () => {
    expect(seekerExport(by(seekers, "uid", "c1"), "https://r")).toMatchObject({ Mobile: "9769031000", Email: "p@x.com", "Resume link": "https://r", "Expected pay": "₹950", "Profile created": "2026-11-22" });
    expect(businessExport({ ...by(employers, "uid", "e1"), state: "approved" })).toMatchObject({ Mobile: "9222222222", Email: "e1@x.com", Status: "Approved" });
    expect(jobExport(by(jobRows, "id", "j1"))).toMatchObject({ "Employer mobile": "9222222222", "Employer email": "e1@x.com", "Shortlists used": "1/10", Status: "Live", "Posted by": "Business" });
  });
  it("an applicant row uses that application's contact first, then the profile", () => {
    const c1 = by(seekers, "uid", "c1");
    expect(applicantRow(applications[0], c1, { applicantPhone: "9000000001", resumePath: "resumes/c1/j1/2_cv.pdf" }, x => x)).toMatchObject({ phone: "9000000001", email: "p@x.com", resume: { path: "resumes/c1/j1/2_cv.pdf" }, isShortlisted: true });
    expect(applicantRow({ id: "a", applicantUid: "q", applicantPhone: "98" }, undefined, null, x => x)).toMatchObject({ phone: "98", stageLabel: "submitted", resume: null });
  });
  it("made-up phone-account emails are never shown", () => {
    expect(realEmail("9111111111@phone.tinit.in")).toBe("");
    expect(buildSeekers({ profiles: [{ id: "c1" }], privates: [], users, applications: [] })[0]).toMatchObject({ phone: "9111111111", email: "" });
  });
  it("dates: Timestamp, ISO, Date, junk", () => {
    expect(toDate(ts("2026-11-20T00:00:00"))).toBeInstanceOf(Date);
    expect(toDate("2026-11-20T00:00:00")).toBeInstanceOf(Date);
    expect(toDate("junk")).toBeNull();
    expect(toDate({})).toBeNull();
  });
});

// ── Businesses, approvals, activity ──
const bUsers = [
  ...users,
  { id: "own", name: "Own Lister", role: "retailer", createdAt: "2026-11-05T04:00:00" },
  { id: "mc", name: "Champion", role: "contributor", createdAt: "2026-11-05T04:00:00" },
  { id: "cl", name: "Claimant", role: "consumer", createdAt: "2026-11-06T04:00:00" },
  { id: "rej", name: "Rejected Claimant", role: "consumer", createdAt: "2026-11-06T04:00:00" },
];
const store = (id, extra) => ({ id, storeName: "Store " + id, city: "Pune", verificationStatus: "community_added", createdAt: ts("2026-11-07T10:00:00"), ...extra });
const bStores = Object.fromEntries([
  store("s1", { storeName: "One Store", city: "Mumbai", contributorId: "e1" }),           // linked to e1
  store("ownStore", { contributorId: "own", ownerName: "Own Lister" }),                   // self-listed, waiting
  store("mcStore", { contributorId: "mc", ownerName: "Shop Owner" }),                     // added by a champion, waiting
  store("imp", { source: "bulk_upload", contributorId: "adminUid" }),                     // imported, being claimed
  store("impVer", { source: "bulk_upload", verificationStatus: "verified" }),
  store("impHidden", { source: "bulk_upload" }),
  store("bad", { verificationStatus: "rejected" }),
  store("person", { type: "individual" }),
].map(x => [x.id, x]));
const claims = [
  { id: "k1", status: "pending", claimantUid: "cl", storeId: "imp", storeName: "Store imp", name: "Claimant", phone: "9444444444", createdAt: ts("2026-11-08T10:00:00") },
  { id: "k2", status: "rejected", claimantUid: "rej", storeId: "impHidden", storeName: "Store impHidden", createdAt: ts("2026-11-08T10:00:00") },
  { id: "k3", status: "pending", storeId: "imp", storeName: "Legacy", createdAt: ts("2026-11-01T10:00:00") },
];
const approvals = buildApprovals({ users: bUsers, claims, stores: bStores });
const bEmployers = buildEmployers({ users: bUsers, jobRows, stores: bStores });
const businesses = buildBusinesses({ users: bUsers, jobRows, stores: bStores, claims, employers: bEmployers, approvals });
const biz = (k) => businesses.find(b => b.key === k);

describe("pending approvals", () => {
  it("pending claims and self-listed stores only, oldest first", () => {
    expect(approvals.map(a => a.key)).toEqual(["claim_k3", "store_ownStore", "store_mcStore", "claim_k1"]);
  });
  it("old claims and stores claimed by someone else can't be approved; a moved link is warned about", () => {
    expect(approvals.find(a => a.key === "claim_k3").blocked).toMatch(/only be rejected/);
    expect(approvals.find(a => a.key === "claim_k1")).toMatchObject({ blocked: "", warning: "", owner: "Claimant", phone: "9444444444" });
    const taken = buildApprovals({ users: bUsers, claims, stores: { imp: { ...bStores.imp, claimedByUid: "e1" } } });
    expect(taken.find(a => a.key === "claim_k1").blocked).toMatch(/Already claimed/);
    const moved = buildApprovals({ users: bUsers.map(u => (u.id === "cl" ? { ...u, storeId: "other" } : u)), claims, stores: bStores });
    expect(moved.find(a => a.key === "claim_k1").warning).toMatch(/already linked/);
  });
  it("imported, individual, verified, rejected, claimed and linked stores are not waiting", () => {
    for (const id of ["imp", "impVer", "impHidden", "bad", "person", "s1"]) expect(approvals.some(a => a.key === "store_" + id)).toBe(false);
    expect(buildApprovals({ users: [], stores: { x: store("x", { claimedByUid: "z" }) } })).toEqual([]);
  });
  it("survives a claim whose store and account are gone", () => {
    expect(buildApprovals({ users: [], claims: [claims[0]], stores: {} })[0]).toMatchObject({ business: "Store imp", city: "", owner: "Claimant" });
  });
});

describe("businesses", () => {
  it("one row per business, no hidden imports, no individuals", () => {
    expect(businesses.map(b => b.key).sort()).toEqual(["s_bad", "s_impVer", "s_mcStore", "u_cl", "u_e1", "u_e2", "u_e3", "u_own", "u_rej"]);
    expect(isBusinessStore(bStores.impHidden)).toBe(false);
  });
  it("status from the real fields", () => {
    const states = Object.fromEntries(businesses.map(b => [b.key, b.state]));
    expect(states).toEqual({ u_e1: "approved", s_impVer: "approved", u_own: "pending", s_mcStore: "pending", u_cl: "pending", s_bad: "rejected", u_rej: "rejected", u_e2: "none", u_e3: "none" });
  });
  it("a store linked by TIN counts as approved even if the account isn't verified", () => {
    const us = bUsers.map(u => (u.id === "e1" ? { ...u, verificationStatus: undefined } : u));
    const rows = buildBusinesses({ users: us, jobRows, stores: bStores, claims, approvals, employers: buildEmployers({ users: us, jobRows, stores: bStores }) });
    expect(rows.find(b => b.key === "u_e1")).toMatchObject({ state: "approved", verified: "Not verified" });
  });
  it("name, city, owner, jobs posted; search and status filter", () => {
    expect(biz("u_own")).toMatchObject({ business: "Store ownStore", city: "Pune", contact: "Own Lister", storeId: "ownStore" });
    expect(biz("s_mcStore")).toMatchObject({ business: "Store mcStore", contact: "Shop Owner" });
    expect(biz("u_e1")).toMatchObject({ business: "One Store", jobs: 2 });
    const run = (f) => filterRows(businesses, { ...EMPTY_FILTERS, ...f }, BUSINESS_FILTER).map(b => b.key);
    expect(run({ status: "pending" }).sort()).toEqual(["s_mcStore", "u_cl", "u_own"]);
    expect(run({ q: "shop owner" })).toEqual(["s_mcStore"]);
  });
  it("the summary's statuses add up to all businesses", () => {
    const sum = summarise({ users: bUsers, seekers, employers: bEmployers, businesses, jobRows, applications });
    expect(sum.businesses).toBe(9);
    expect(sum.businessesByState).toEqual({ approved: 2, pending: 3, rejected: 2, none: 2 });
  });
});

describe("lane, profile and joined date of a job seeker", () => {
  const full = { id: "c1", name: "P", city: "Thane", lane: "skilled", trades: ["mason"], createdAt: ts("2026-11-22T10:00:00") };
  const one = (p, q) => buildSeekers({ profiles: p ? [p] : [], privates: q ? [q] : [], users, applications })[0];
  it("complete = the app's minimum to apply", () => {
    expect(one(full, { id: "c1", phone: "9769031000" })).toMatchObject({ lane: "skilled", profile: "Complete" });
    expect(one({ ...full, trades: [] }, { id: "c1", phone: "9769031000" }).profile).toBe("Incomplete");
    expect(one({ ...full, city: "" }, { id: "c1", phone: "9769031000" }).profile).toBe("Incomplete");
    expect(by(seekers, "uid", "c2").profile).toBe("No profile");
  });
  it("joined = the account's sign-up date; lane and profile filters", () => {
    const r = one(full, { id: "c1", phone: "9769031000" });
    expect(r.joined.toISOString()).toBe(new Date("2026-11-23T04:00:00").toISOString());
    const run = (f) => filterRows([r], { ...EMPTY_FILTERS, ...f }, SEEKER_FILTER).length;
    expect([run({ lane: "skilled" }), run({ lane: "professional" }), run({ status: "Complete" }), run({ status: "Incomplete" }), run({ from: "2026-11-23" })]).toEqual([1, 0, 1, 0, 1]);
    expect(seekerExport(r)).toMatchObject({ Lane: "Skilled / blue-collar", "Profile complete": "Complete", Joined: "2026-11-23" });
  });
});

describe("recent activity", () => {
  const feed = buildActivity({ users, jobRows, applications });
  it("sign-ups, job posts and applications, newest first; undated ones left out", () => {
    expect(feed.map(r => r.key)).toEqual(["u_e3", "u_c1", "a_j1_c1", "j_j2", "a_j1_c2", "j_j1", "a_j3_c1", "u_c2", "u_e1", "u_x"]);
    expect(buildActivity({ users, jobRows, applications }, 3)).toHaveLength(3);
  });
  it("an application to a deleted job still shows, without a link", () => {
    const [r] = buildActivity({ users: [], jobRows: [], applications: [{ ...applications[0], jobSnapshot: { title: "Gone", businessName: "Biz" } }] });
    expect(r).toMatchObject({ detail: "Gone · Biz", jobId: "" });
    expect(activityExport(r)).toMatchObject({ Type: "Application", Who: "Prakash" });
    expect(approvalExport(approvals[0])).toMatchObject({ Business: "Store imp", Sent: "2026-11-01" });
  });
});

describe("post job for a business: who can be picked", () => {
  it("approved businesses with an account only", async () => {
    const { postableBusinesses } = await import("../../src/utils/jobsAdmin.js");
    const rows = [{ key: "a", uid: "u1", state: "approved" }, { key: "b", uid: "", state: "approved" }, { key: "c", uid: "u3", state: "pending" }, { key: "d", uid: "u4", state: "none" }];
    expect(postableBusinesses(rows).map(r => r.key)).toEqual(["a"]);
  });
});
