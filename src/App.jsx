import { useState, useEffect } from "react";
import { Routes, Route, Navigate, useNavigate, useLocation } from "react-router-dom";
import { collection, getDocs, getDoc, query, where, orderBy, doc } from "firebase/firestore";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth, db, getUserProfile, updateUserStats } from "./firebase/config";
import { MOCK_STORES } from "./data/constants";
import { G } from "./data/globalStyles";
import { Toast } from "./components/shared/Toast";
import { AdminLoginPage } from "./pages/AdminLoginPage";
import { LoginPage } from "./pages/LoginPage";
import { RetailerDashboard } from "./pages/RetailerDashboard";
import { MarketChampionHome } from "./pages/MarketChampionHome";
import { ConsumerHome } from "./pages/ConsumerHome";
import { ContractorHome } from "./pages/ContractorHome";
import { ArchitectHome } from "./pages/ArchitectHome";
import { HeroPage } from "./pages/HeroPage";
import { DiscoveryPage } from "./pages/DiscoveryPage";
import { AddPage } from "./pages/AddPage";
import { RewardsPage } from "./pages/RewardsPage";
import { StaffProfilePage } from "./pages/StaffProfilePage";
import { LeaderboardPage } from "./pages/LeaderboardPage";
import { DealsPage } from "./pages/DealsPage";
import { ProfilePage } from "./pages/ProfilePage";
import { MyZonePage } from "./pages/MyZonePage";
import { AdminDashboard } from "./pages/AdminDashboard";
import { InspiPage } from "./pages/InspiPage";
import { JobsPage } from "./pages/JobsPage";
import { JobDetailPage } from "./pages/JobDetailPage";
import { JobsLanePage } from "./pages/JobsLanePage";
import { SavedJobsPage } from "./pages/SavedJobsPage";
import { PostJobPage } from "./pages/PostJobPage";
import { JobProfilePage } from "./pages/JobProfilePage";
import { MyApplicationsPage } from "./pages/MyApplicationsPage";
import { EmployerDeskPage } from "./pages/EmployerDeskPage";
import { SignupPage } from "./pages/SignupPage";
import { SkilledOtpPage } from "./pages/SkilledOtpPage";
import { StoreProfilePage } from "./pages/StoreProfilePage";
import { StoreEditPage } from "./pages/StoreEditPage";
import { PrivacyPage } from "./pages/PrivacyPage";
import { PublicProfilePage } from "./pages/PublicProfilePage";
import { ConversationsPage } from "./pages/ConversationsPage";
import { HomSystemsPage } from "./pages/hom/HomSystemsPage";
import { HomAdminTab } from "./pages/hom/HomAdminTab";
import { FEATURES, isPageEnabled, needsDirectory, usesEmployerMenus } from "./data/features";
import { FloatingJobActions } from "./components/jobs/FloatingJobActions";

export default function App() {
  const navigate = useNavigate();
  const location = useLocation();

  // ══ HOM SYSTEMS microsite (Block 2, additive) ══
  // homsystems.tinit.in is a separate public, customer-facing product with
  // no relationship to the TIN app shell (no nav, no auth, no user state) —
  // it must never render inside <nav className="topbar">/mobile-nav/auth
  // gating below. Detected two ways: the real subdomain in production
  // (window.location.hostname), or a /homsystems path for local dev and any
  // environment where a subdomain isn't wired up (localhost has no
  // subdomains to test against). This check runs before EVERYTHING else in
  // this component — including the authLoading spinner — since the
  // microsite has no auth to wait on.
  //
  // Hosting note: no firebase.json change was needed for this — the
  // existing single-site hosting config's catch-all rewrite ("**" ->
  // "/index.html") already serves this same SPA bundle for ANY hostname
  // pointed at it. Wiring the real subdomain is a one-time, non-code step:
  // add "homsystems.tinit.in" as an additional custom domain to this same
  // Firebase Hosting site (Firebase Console -> Hosting -> Add custom
  // domain) and point its DNS at Firebase per the console's instructions —
  // no second hosting target/site is required since both domains serve the
  // identical build.
  //
  // The actual early return lives further down (right before the
  // authLoading spinner), AFTER every hook below has been called — this
  // const is computed here only for that later branch and for the effect
  // guards immediately below, never used to conditionally skip a hook call
  // itself (would violate React's rules of hooks, since location.pathname
  // can change within a single SPA session for the /homsystems dev
  // fallback, unlike the hostname check which is stable for the life of
  // the page).
  const isHomSystemsRoute = typeof window !== "undefined" && (
    window.location.hostname.startsWith("homsystems.") ||
    location.pathname.startsWith("/homsystems")
  );
  const [user, setUser] = useState(null);
  const [page, setPage] = useState("home");
  const [stores, setStores] = useState(MOCK_STORES);
  const [contributors, setContributors] = useState([]);
  const [storesLoadFailed, setStoresLoadFailed] = useState(false);
  const [contributorsLoadFailed, setContributorsLoadFailed] = useState(false);

  // L2/L5 (Jobs-only): the full stores/contributors load (~3.4k reads per
  // visit) feeds only the hidden marketplace pages, the old admin screens and
  // Market Champion pages — it runs only when one of their flags is on
  // (needsDirectory, src/data/features.js). TIN Jobs Admin reads its own stores.
  const needsStoresData = needsDirectory(user?.role);

  // Load real stores from Firestore when needed
  useEffect(() => {
    // homsystems has no use for TIN's stores/contributors data — skip the
    // reads rather than pay for them on every microsite page load.
    if (isHomSystemsRoute) return;
    if (!needsStoresData) return;
    const loadStores = async () => {
      try {
        const snap = await getDocs(query(collection(db, "stores"), orderBy("createdAt", "desc")));
        if (!snap.empty) {
          const firestoreStores = snap.docs.map(d => ({
            id: d.id,
            ...d.data(),
            createdAt: d.data().createdAt?.toDate?.()?.toISOString() || new Date().toISOString()
          }));
          // Merge with mock stores, Firebase data takes priority
          setStores([...firestoreStores, ...MOCK_STORES]);
        }
      } catch(e) {
        console.error("[hero-stats] Failed to load stores from Firestore — falling back to baseline stats:", e);
        // Fall back to mock data
        setStores(MOCK_STORES);
        setStoresLoadFailed(true);
      }
    };
    loadStores();

    // Load real contributors from Firestore
    const loadContributors = async () => {
      try {
        const snap = await getDocs(query(collection(db, "users"), where("role", "==", "contributor")));
        const base = snap.docs.map(d => ({ id: d.id, uid: d.id, ...d.data() }));
        // Stats (points/storesAdded/citiesCovered) live in a subcollection — merge per contributor
        const realContributors = await Promise.all(base.map(async (c) => {
          const statsSnap = await getDoc(doc(db, "users", c.id, "stats", "summary"));
          return { ...c, ...(statsSnap.exists() ? statsSnap.data() : { points: 0, storesAdded: 0, citiesCovered: 0 }) };
        }));
        setContributors(realContributors);
      } catch(e) {
        console.error("[hero-stats] Failed to load contributors from Firestore — falling back to baseline stats:", e);
        setContributors([]);
        setContributorsLoadFailed(true);
      }
    };
    loadContributors();
  }, [needsStoresData]);
  const [selectedCity, setSelectedCity] = useState(null);
  const [toast, setToast] = useState({ show: false, msg: "", type: "ok" });
  const [pendingBusinessType, setPendingBusinessType] = useState(null);

  const [authLoading, setAuthLoading] = useState(true);
  const [showThankYou, setShowThankYou] = useState(false);
  const [showLoginPage, setShowLoginPage] = useState(false);
  const [pendingPage, setPendingPage] = useState(null);
  const [pendingPath, setPendingPath] = useState(null);

  // Persistent login — check auth state on mount
  useEffect(() => {
    // homsystems has no auth at all — see the early return before the
    // authLoading spinner check below, which this component never reaches.
    if (isHomSystemsRoute) return;
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        try {
          const profile = await getUserProfile(firebaseUser.uid);
          if (profile) {
            // Override role to admin if email matches admin email
            const isAdminEmail = firebaseUser.email === "enayathsheik@gmail.com";
            const finalProfile = isAdminEmail ? { ...profile, role: "admin" } : profile;
            setUser({ ...finalProfile, uid: firebaseUser.uid });
            setPage(isAdminEmail ? "admin" : (profile.role === "admin" ? "admin" : (profile.role === "hom_admin" ? "homSystems" : "home")));
            // Identity-first (Phase 1): solo-org bootstrap is no longer
            // automatic on login — a personal inbox needs no org membership
            // at all (see firestore.rules canReadConversation, context ==
            // 'personal'). Org creation is now an explicit user action; as of
            // this pass there is no UI entry point for it yet (flagged
            // separately — createOrganization/bootstrapOwnerOrg in
            // lib/tenancy.js are unchanged and ready to be wired to one).
          }
        } catch(e) { console.log("Profile load error:", e); }
      }
      setAuthLoading(false);
    });
    return () => unsub();
  }, []);

  const handleLogout = async () => {
    await signOut(auth);
    setUser(null);
    navigate("/");
    setPage("home");
  };

  const showToast = (msg, type = "ok") => {
    setToast({ show: true, msg, type });
    setTimeout(() => setToast(t => ({ ...t, show: false })), 3000);
  };

  const handleCitySelect = (city) => { setSelectedCity(city); };
  const handleExplore = () => setPage("discover");
  const handleAddStore = () => { if (!user) { setPendingPage("add"); setShowLoginPage(true); return; } navigate("/"); setPage("add"); };
  const handleMessageAdmin = () => { if (!user) { setShowLoginPage(true); return; } showToast("Message sent to admin! We will contact you within 24 hours.", "ok"); };

  const handleSubmitStore = async (data) => {
    const newStores = [data, ...stores];
    setStores(newStores);
    const myCities = [...new Set(
      newStores
        .filter(s => s.contributorId === user.uid || s.contributorEmail === user.email)
        .map(s => s.city)
        .filter(Boolean)
    )];
    // Points/storesAdded are already credited by AddPage.jsx's own stats write — only
    // citiesCovered is computed here, since it needs the full stores list App.jsx holds.
    const awardedPoints = data.pointsAwarded ?? 10; // 0 for businesses (L4: points are Market Champion only)
    setUser(u => ({ ...u, points: (u.points||0)+awardedPoints, storesAdded: (u.storesAdded||0)+1, citiesCovered: myCities.length }));
    if (user?.uid && user.uid !== "admin") {
      try {
        await updateUserStats(user.uid, { citiesCovered: myCities.length });
      } catch(e) { console.log("Points update:", e.message); }
    }
    setShowThankYou(true);
    // L4: a business listing itself goes back to posting its job.
    setTimeout(() => { setShowThankYou(false); if (user?.role === "contributor") setPage("home"); else navigate("/jobs/post"); }, 3000);
  };

  const isContrib = user?.role === "contributor";
  // Part D: the old retailer dashboard only while FEATURES.retailerHome is on;
  // otherwise a retailer gets the employer menus and starts on the Desk.
  const isRetailer = user?.role === "retailer" && FEATURES.retailerHome;
  const isConsumer = user?.role === "consumer";
  const isContractor = user?.role === "contractor";
  const isArchitect = user?.role === "architect";
  const isEmployer = usesEmployerMenus(user?.role); // B1 "I'm hiring" + retailers (Part D)
  // B1: after sign-up go back to where they were headed, else their own start page.
  const signupProps = {
    user, pendingPath,
    onSignedUp: (u, path) => { setUser(u); setPendingPath(null); setPendingPage(null); navigate(path, { replace: true }); },
    onLogin: () => setShowLoginPage(true),
  };
  const showLeaderboard = isContrib;
  const TABS = (!user
    ? [
        ["home","Home"],
        ["discover","Discover"],
        ["inspi","Inspi"],
        ["jobs","Jobs"],
        ["myprofile","My Profile"],
        ["login","Login"],
      ]
    : user.role === "admin"
    ? [["admin","Admin Panel"],["inspi","Browse Inspi"],["jobs","Browse Jobs"],["messages","Messages"],["homSystems","HOM Systems"]]
    // hom_admin (Block 3): a scoped role, not a full TIN admin — sees ONLY
    // the HOM Systems tab, nothing else in TIN (mirrored in mobile-nav and
    // the login-routing effect below).
    : user.role === "hom_admin"
    ? [["homSystems","HOM Systems"]]
    : isRetailer
    ? [] // Retailer uses internal sidebar nav
    : isEmployer
    ? [["jobs","Jobs"],["desk","Employer Desk"],["messages","Messages"],["profile","Account"]]
    : [
        ["home","Home"],
        ["discover","Discover"],
        ["inspi","Inspi"],
        ["jobs","Jobs"],
        ["myprofile","My Profile"],
        ["add","+ Add Store"],
        ...(isContrib ? [["rewards","⭐ Rewards"]] : []),
        ...(isContrib ? [["myzone","🗺 My Zone"]] : []),
        ["staff","Staff"],
        ...(showLeaderboard ? [["leaderboard","Leaderboard"]] : []),
        ["deals","Deals"],
        ["messages","Messages"],
        ["profile","Account"],
      ]
  ).filter(([id]) => isPageEnabled(id));

  // /jobs and /jobs/:jobId are now real routes, not `page` state — derive the
  // highlighted nav tab from the URL for those, falling back to `page` elsewhere.
  const activePage = location.pathname.startsWith("/jobs/profile") ? "myprofile"
    : isEmployer && location.pathname.startsWith("/jobs/desk") ? "desk"
    : location.pathname.startsWith("/jobs") ? "jobs"
    : location.pathname.startsWith("/conversations") ? "messages"
    : page;

  // Check if accessing admin panel via URL hash
  const isAdminRoute = typeof window !== "undefined" && window.location.hash === "#admin";
  const [showAdminLogin, setShowAdminLogin] = useState(isAdminRoute);

  // All hooks above have now been called unconditionally on every render —
  // safe to branch here. See the isHomSystemsRoute comment near the top of
  // this component for why the return lives here and not earlier.
  if (isHomSystemsRoute) return <HomSystemsPage />;
  if (authLoading) return <><style>{G}</style><div style={{height:"100vh",display:"flex",alignItems:"center",justifyContent:"center",background:"#f4f5f7",flexDirection:"column",gap:12}}><div style={{fontFamily:"'Barlow Condensed'",fontWeight:800,fontSize:28,color:"var(--acc)"}}>TIN</div><div style={{fontSize:13,color:"#080808"}}>Loading...</div></div></>;
  if (!user && showAdminLogin) return <><style>{G}</style><div className={"light"} style={{background:"#f4f5f7",minHeight:"100vh"}}><AdminLoginPage onAdminLogin={(u) => { setUser(u); navigate("/"); setPage("admin"); setShowAdminLogin(false); }} /></div></>;
  if (!user && showLoginPage) {
    return (
      <>
        <style>{G}</style>
        <div className="light" style={{ background: "#f4f5f7", minHeight: "100vh" }}>
          <LoginPage onOtpLogin={() => { setShowLoginPage(false); navigate("/login/otp"); }} onCreateAccount={(kind) => { setShowLoginPage(false); navigate(`/signup/${kind}`); }} onLogin={(u) => {
            setUser(u);
            setShowLoginPage(false);
            if (u.role === "admin") { navigate("/"); setPage("admin"); setPendingPath(null); return; }
            if (u.role === "hom_admin") { navigate("/"); setPage("homSystems"); setPendingPath(null); return; }
            if (pendingPath) { navigate(pendingPath); setPendingPath(null); return; }
            // A business with nowhere else to go starts at its Desk.
            if (usesEmployerMenus(u.role) && !pendingPage) { navigate("/jobs/desk"); return; }
            navigate("/");
            setPage(pendingPage || "home");
            setPendingPage(null);
          }} />
        </div>
      </>
    );
  }

  return (
    <>
      <style>{G}</style>
      <div className="app light" style={{background:"#f4f5f7",color:"#080808",minHeight:"100vh"}}>
        <nav className="topbar">
          <div className="logo" onClick={() => { navigate("/"); setPage("home"); }} style={{cursor:"pointer"}}>T<em>I</em>N</div>
          {!isRetailer && (
            <div className="nav-tabs">
              {TABS.map(([id, label]) => (
                <button key={id} className={`ntab ${activePage === id ? "on" : ""}`} onClick={() => {
                  if (id === "login") setShowLoginPage(true);
                  else if (id === "jobs") navigate("/jobs");
                  else if (id === "myprofile") navigate("/jobs/profile");
                  else if (id === "desk") navigate("/jobs/desk");
                  else if (id === "messages") navigate("/conversations");
                  else { navigate("/"); setPage(id); }
                }}>{label}</button>
              ))}
            </div>
          )}
          <div className="topbar-right">
            {user ? (
              <>
                {selectedCity && <div style={{ fontSize: 11, color: "var(--t3)", fontWeight: 600 }}>📍 {selectedCity}</div>}
                {user.role !== "admin" && user.role !== "hom_admin" && user.role !== "retailer" && user.role !== "employer" && user.role !== "jobseeker" && <div className="pts-badge">{user.points || 0} pts</div>}
                <div className="avatar" onClick={() => { navigate("/"); setPage("profile"); }}>{user.name.charAt(0).toUpperCase()}</div>
                <button onClick={handleLogout} style={{padding:"4px 10px",borderRadius:8,background:"transparent",border:"1px solid var(--b3)",color:"#080808",fontSize:12,cursor:"pointer",fontFamily:"'Barlow',sans-serif"}} title="Logout">↩ Out</button>
              </>
            ) : (
              <>
                {selectedCity && <div style={{ fontSize: 11, color: "var(--t3)", fontWeight: 600 }}>📍 {selectedCity}</div>}
                <button onClick={() => setShowLoginPage(true)} style={{padding:"6px 14px",borderRadius:8,background:"#e85a2a",border:"none",color:"#fff",fontSize:12,fontWeight:700,cursor:"pointer"}}>Login</button>
              </>
            )}
          </div>
        </nav>
        {showThankYou && (
          <div style={{position:"fixed",inset:0,background:"#00000080",zIndex:1000,display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
            <div style={{background:"#fff",border:"1px solid #e0e0e0",borderRadius:24,padding:32,maxWidth:380,width:"100%",textAlign:"center",boxShadow:"0 8px 32px rgba(0,0,0,.12)"}}>
              <div style={{fontSize:48,marginBottom:12}}>🎉</div>
              <div style={{fontFamily:"'Barlow Condensed',sans-serif",fontWeight:800,fontSize:26,marginBottom:8,color:"#080808"}}>Thank You!</div>
              <div style={{fontSize:14,color:"#555",marginBottom:20,lineHeight:1.6}}>{isContrib ? <>Store submitted! You earned <strong style={{color:"#e85a2a"}}>+10 points</strong> for contributing to TIN.</> : <>Your business was sent to the TIN team. You can post your job now.</>}</div>
              <div style={{display:"flex",gap:10,justifyContent:"center",flexWrap:"wrap"}}>
                {FEATURES.discover && <button onClick={()=>{setShowThankYou(false);setPage("discover");}} style={{padding:"9px 18px",borderRadius:8,background:"#e85a2a",border:"none",color:"white",fontSize:13,fontWeight:700,cursor:"pointer"}}>View in Discover →</button>}
                <button onClick={()=>{setShowThankYou(false); if (isContrib) setPage("home"); else navigate("/jobs/post");}} style={{padding:"9px 18px",borderRadius:8,background:isContrib?"#f5f5f5":"#e85a2a",border:isContrib?"1px solid #e0e0e0":"none",color:isContrib?"#080808":"#fff",fontSize:13,fontWeight:700,cursor:"pointer"}}>{isContrib ? "Go Home" : "Post a Job →"}</button>
              </div>
            </div>
          </div>
        )}
        {/* MOBILE BOTTOM NAV */}
        {!isRetailer && user?.role !== "admin" && user?.role !== "hom_admin" && (
          <div className="mobile-nav">
            {(isEmployer
              ? [["jobs","💼","Jobs"],["desk","🏢","Employer Desk"],["messages","💬","Messages"],["profile","⚙️","Account"]]
              : user
              ? [
                  ["home","🏠","Home"],
                  ["discover","🔍","Discover"],
                  ["inspi","🖼","Inspi"],
                  ["jobs","💼","Jobs"],
                  ["myprofile","👤","My Profile","मेरी प्रोफ़ाइल"],
                  ["add","➕","Add"],
                  ...(isContrib ? [["rewards","⭐","Rewards"]] : []),
                  ...(isContrib ? [["myzone","🗺","My Zone"]] : []),
                  ["messages","💬","Messages"],
                  ["profile","⚙️","Account"],
                ]
              : [
                  ["home","🏠","Home"],
                  ["discover","🔍","Discover"],
                  ["inspi","🖼","Inspi"],
                  ["jobs","💼","Jobs"],
                  ["myprofile","👤","My Profile","मेरी प्रोफ़ाइल"],
                  ["login","🔑","Login"],
                ]
            ).filter(([id]) => isPageEnabled(id)).map(([id,icon,label,labelHi]) => (
              <div key={id} className={`mobile-nav-item ${activePage===id?"on":""}`} onClick={() => {
                if (id === "login") setShowLoginPage(true);
                else if (id === "add") handleAddStore();
                else if (id === "jobs") navigate("/jobs");
                else if (id === "myprofile") navigate("/jobs/profile");
                else if (id === "desk") navigate("/jobs/desk");
                else if (id === "messages") navigate("/conversations");
                else { navigate("/"); setPage(id); }
              }}>
                <span className="mobile-nav-icon">{icon}</span>
                <span className="mobile-nav-label" style={{color:activePage===id?"#e85a2a":"#888"}}>{label}</span>
                {labelHi && <span lang="hi" className="mobile-nav-label" style={{color:activePage===id?"#e85a2a":"#888",fontWeight:600,marginTop:-2}}>{labelHi}</span>}
              </div>
            ))}
          </div>
        )}

        <div className="page">
          <Routes>
            <Route path="/" element={<>
              {/* L1 Jobs-only launch: hidden pages (src/data/features.js) redirect
                  to /jobs. "add" stays reachable (Post a Job → "List your store")
                  even though its menu button is hidden. Part D: a business
                  account's home is the Employer Desk; a retailer keeps the
                  old dashboard only while FEATURES.retailerHome is on. */}
              {page !== "add" && !isPageEnabled(page) && !(page === "home" && isRetailer) ? <Navigate to={page === "home" && isEmployer ? "/jobs/desk" : "/jobs"} replace /> : <>
              {page === "home" && (isRetailer
                ? <RetailerDashboard user={user} stores={stores} onNavigate={setPage} />
                : isContrib
                ? <MarketChampionHome
                    user={user}
                    contributors={contributors}
                    onAddStore={() => setPage("add")}
                    onLeaderboard={() => setPage("leaderboard")}
                    onRewards={() => setPage("rewards")}
                    onDiscover={() => setPage("discover")}
                  />
                : isConsumer
                ? <ConsumerHome user={user} onDiscover={() => setPage("discover")} onBrowseCategory={() => setPage("discover")} />
                : isContractor
                ? <ContractorHome user={user} onFindSuppliers={() => { setPendingBusinessType("Distributor"); setPage("discover"); }} onProfile={() => setPage("profile")} />
                : isArchitect
                ? <ArchitectHome user={user} onDiscover={() => setPage("discover")} onProfile={() => setPage("profile")} />
                : <HeroPage onCitySelect={handleCitySelect} selectedCity={selectedCity} onExplore={handleExplore} onAdd={handleAddStore} stores={stores} contributors={contributors} storesLoadFailed={storesLoadFailed} contributorsLoadFailed={contributorsLoadFailed} />
              )}
              {page === "discover" && <DiscoveryPage stores={stores} selectedCity={selectedCity} user={user} isGuest={!user} onRequireLogin={() => setShowLoginPage(true)} initialBusinessType={pendingBusinessType} />}
              {page === "inspi" && <InspiPage user={user} isGuest={!user} onRequireLogin={() => { setPendingPage("inspi"); setShowLoginPage(true); }} toast={showToast} />}
              {page === "add" && <AddPage user={user} onSubmit={handleSubmitStore} toast={showToast} />}
              {page === "rewards" && <RewardsPage user={user} onMessageAdmin={handleMessageAdmin} />}
              {page === "staff" && <StaffProfilePage user={user} />}
              {page === "leaderboard" && <LeaderboardPage contributors={contributors} />}
              {page === "deals" && <DealsPage />}
              {page === "profile" && <ProfilePage user={user} onUpdateUser={(updated) => setUser(updated)} />}
              {page === "myzone" && <MyZonePage user={user} stores={stores} onNavigate={setPage} />}
              {page === "admin" && <AdminDashboard stores={stores} contributors={contributors} user={user} />}
              {page === "homSystems" && <HomAdminTab user={user} />}
              </>}
            </>} />
            <Route path="/jobs" element={<JobsPage user={user} isGuest={!user} onRequireLogin={() => { setPendingPath("/jobs"); setShowLoginPage(true); }} toast={showToast} />} />
            <Route path="/jobs/professional" element={<JobsLanePage key="professional" slug="professional" user={user} isGuest={!user} onRequireLogin={() => { setPendingPath(location.pathname + location.search); setShowLoginPage(true); }} toast={showToast} />} />
            <Route path="/jobs/skilled" element={<JobsLanePage key="skilled" slug="skilled" user={user} isGuest={!user} onRequireLogin={() => { setPendingPath(location.pathname + location.search); setShowLoginPage(true); }} toast={showToast} />} />
            <Route path="/jobs/needed-now" element={<JobsLanePage key="needed-now" slug="needed-now" user={user} isGuest={!user} onRequireLogin={() => { setPendingPath(location.pathname + location.search); setShowLoginPage(true); }} toast={showToast} />} />
            <Route path="/jobs/post" element={<PostJobPage user={user} isGuest={!user} onRequireLogin={() => { setPendingPath("/jobs/post"); setShowLoginPage(true); }} onListStore={handleAddStore} toast={showToast} />} />
            <Route path="/jobs/:jobId/edit" element={<PostJobPage user={user} isGuest={!user} onRequireLogin={() => { setPendingPath(location.pathname); setShowLoginPage(true); }} onListStore={handleAddStore} toast={showToast} />} />
            <Route path="/jobs/profile" element={<JobProfilePage user={user} isGuest={!user} onRequireLogin={() => { setPendingPath("/jobs/profile"); setShowLoginPage(true); }} toast={showToast} />} />
            <Route path="/jobs/applications" element={<MyApplicationsPage user={user} isGuest={!user} onRequireLogin={() => { setPendingPath("/jobs/applications"); setShowLoginPage(true); }} />} />
            <Route path="/jobs/saved" element={<SavedJobsPage user={user} isGuest={!user} onRequireLogin={() => { setPendingPath("/jobs/saved"); setShowLoginPage(true); }} />} />
            <Route path="/jobs/desk" element={<EmployerDeskPage user={user} isGuest={!user} onRequireLogin={() => { setPendingPath(location.pathname + location.search); setShowLoginPage(true); }} />} />
            <Route path="/jobs/:jobId" element={<JobDetailPage user={user} isGuest={!user} onRequireLogin={() => { setPendingPath(location.pathname); setShowLoginPage(true); }} toast={showToast} />} />
            <Route path="/signup" element={<SignupPage key="choose" {...signupProps} />} />
            <Route path="/signup/work" element={<SignupPage key="work" kind="work" {...signupProps} />} />
            <Route path="/signup/skilled" element={FEATURES.skilledOtp ? <SkilledOtpPage key="otp-new" {...signupProps} /> : <Navigate to="/signup/work" replace />} />
            <Route path="/login/otp" element={FEATURES.skilledOtp ? <SkilledOtpPage key="otp-login" login {...signupProps} /> : <Navigate to="/jobs" replace />} />
            <Route path="/signup/hire" element={<SignupPage key="hire" kind="hire" {...signupProps} />} />
            <Route path="/store/:storeId" element={<StoreProfilePage user={user} />} />
            <Route path="/store/:storeId/edit" element={<StoreEditPage user={user} isGuest={!user} onRequireLogin={() => { setPendingPath(location.pathname); setShowLoginPage(true); }} />} />
            <Route path="/conversations/*" element={<ConversationsPage user={user} />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            {/* react-router route segments must be fully static or fully dynamic —
                "/@:handle" never matches, so this takes the whole segment and
                PublicProfilePage itself validates/strips the "@" prefix. */}
            <Route path="/:handleSeg" element={<PublicProfilePage user={user} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
        {/* L3: Search Jobs / Post a Job by user type (src/utils/jobRoles.js). */}
        <FloatingJobActions user={user} page={page} />
        <Toast {...toast} />
      </div>
    </>
  );
}
