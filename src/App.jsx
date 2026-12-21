import { Component, Suspense, useEffect, useRef, useState } from 'react';
import Header from './Components/Header/Header'
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import Footer from './Components/Footer/Footer';
import SeoHead from './Components/SeoHead/SeoHead';
import { isChunkLoadError, lazyWithRetry } from './utils/lazyWithRetry';
import { useStoreSettings } from './utils/storeSettings';
import { trackPageView } from './utils/analytics';
import { getGuestCartCount, syncGuestCartToUserCart } from './utils/guestCart';
import { supabase } from './utils/supabase';

class RouteErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, prevResetKey: props.resetKey };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  static getDerivedStateFromProps(props, state) {
    if (props.resetKey !== state.prevResetKey) {
      return { hasError: false, error: null, prevResetKey: props.resetKey };
    }
    return null;
  }

  componentDidCatch(error) {
    console.error('Route render error:', error);
  }

  render() {
    if (this.state.hasError) {
      const chunkError = isChunkLoadError(this.state.error);
      const isAdminPath = typeof window !== 'undefined' && window.location.pathname.startsWith('/admin');
      const errorDetail = isAdminPath && !chunkError && this.state.error?.message
        ? String(this.state.error.message)
        : '';

      return (
        <main className="route-loading">
          <div style={{ display: 'grid', gap: '0.85rem', justifyItems: 'center', textAlign: 'center', maxWidth: '32rem' }}>
            <p>
              {chunkError
                ? 'A newer version of Puchi Puchi was deployed. Reload to load the latest version.'
                : 'This page hit an unexpected error.'}
            </p>
            {errorDetail && (
              <small style={{ color: '#8d6b75', wordBreak: 'break-word' }}>{errorDetail}</small>
            )}
            <button type="button" className="primary sm" onClick={() => window.location.reload()}>
              Reload page
            </button>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}

function NotFoundPage() {
  return (
    <main className="route-loading">
      <SeoHead
        title="Page Not Found | Puchi Puchi"
        description="We couldn't find that page on Puchi Puchi."
        canonicalPath="/404"
        noindex
      />
      <div style={{ display: 'grid', gap: '0.9rem', justifyItems: 'center', textAlign: 'center', maxWidth: '30rem' }}>
        <h1 className="bold-800">Page not found</h1>
        <p style={{ color: '#8d6b75', fontWeight: 600 }}>
          We couldn&apos;t find that page. It may have moved or the link might be outdated.
        </p>
        <div className="btn-container" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
          <NavLink to="/shop" className="tag-btn active" style={{ textDecoration: 'none', padding: '0.7rem 1.4rem' }}>
            Browse Shop
          </NavLink>
          <NavLink to="/" className="tag-btn" style={{ textDecoration: 'none', padding: '0.7rem 1.4rem' }}>
            Back to Home
          </NavLink>
        </div>
      </div>
    </main>
  );
}

function ProfileRoute({ user, profile, onProfileUpdated }) {
  const location = useLocation();
  const rawRedirect = new URLSearchParams(location.search).get("redirect") || "";
  const safeRedirect = rawRedirect.startsWith("/") && !rawRedirect.startsWith("//") ? rawRedirect : null;

  if (user) {
    return (
      <Profile
        user={user}
        profile={profile}
        onProfileUpdated={onProfileUpdated}
      />
    );
  }

  return (
    <main className="profile-auth-page">
      <div className="profile-auth-card">
        <AuthForm redirectTo={safeRedirect} />
      </div>
    </main>
  );
}

const Home = lazyWithRetry(() => import('./Pages/Home/Home'));
const Paused = lazyWithRetry(() => import('./Pages/Paused/Paused'));
const Shop = lazyWithRetry(() => import('./Pages/Shop/Shop'));
const About = lazyWithRetry(() => import('./Pages/About/About'));
const Faq = lazyWithRetry(() => import('./Pages/Faq/Faq'));
const Gallery = lazyWithRetry(() => import('./Pages/Gallery/Gallery'));
const ProductDetails = lazyWithRetry(() => import('./Pages/ProductDetails/ProductDetails'));
const PolicyPage = lazyWithRetry(() => import('./Pages/Policies/PolicyPage'));
const GuidesIndex = lazyWithRetry(() => import('./Pages/Guides/GuidesIndex'));
const GuidePage = lazyWithRetry(() => import('./Pages/Guides/GuidePage'));
const AuthForm = lazyWithRetry(() => import('./Components/Auth/AuthForm'));
const Profile = lazyWithRetry(() => import('./Pages/Profile/Profile'));
const AdminLogin = lazyWithRetry(() => import('./Pages/Admin/AdminLogin'));
const Admin = lazyWithRetry(() => import('./Pages/Admin/Admin'));
const Cart = lazyWithRetry(() => import('./Pages/Cart/Cart'));
const PaymentStatus = lazyWithRetry(() => import('./Pages/PaymentStatus/PaymentStatus'));

function ScrollToTop() {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();

  useEffect(() => {
    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "auto";
    }

    if (navigationType !== "POP") {
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    }
  }, [pathname, navigationType]);

  return null;
}

function AnalyticsTracker() {
  const { pathname, search } = useLocation();
  const lastTrackedPathRef = useRef("");

  useEffect(() => {
    const pagePath = `${pathname}${search}`;
    if (lastTrackedPathRef.current === pagePath) return;

    lastTrackedPathRef.current = pagePath;
    trackPageView({ path: pagePath });
  }, [pathname, search]);

  return null;
}

function PageLoading() {
  return (
    <main className="route-loading">
      <p>Loading...</p>
    </main>
  );
}

function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const sessionUserIdRef = useRef(null);
  const profileUserIdRef = useRef(null);
  const lastSyncedUserIdRef = useRef(null);

  const navigate = useNavigate();
  const location = useLocation();
  const { storePaused, storeReopenDate } = useStoreSettings();
  const isAdminRoute = location.pathname.startsWith("/admin");
  const showSiteChrome = !isAdminRoute;
  const hasReopenDate = Boolean(storeReopenDate && storeReopenDate.toLowerCase() !== "soon");
  const sessionUserId = session?.user?.id ?? null;
  const hasLoadedCurrentProfile = Boolean(sessionUserId && profile?.id === sessionUserId);
  const isCheckingAdminAccess = authLoading || Boolean(sessionUserId && profileLoading && !hasLoadedCurrentProfile);

  useEffect(() => {
    sessionUserIdRef.current = sessionUserId;
  }, [sessionUserId]);

  useEffect(() => {
    profileUserIdRef.current = profile?.id ?? null;
  }, [profile?.id]);

  const createProfile = async (user) => {
    const metadata = user.user_metadata ?? {};
    const fullName = metadata.full_name || metadata.name || "";
    const [fallbackFirstName, ...fallbackLastName] = fullName.split(" ").filter(Boolean);

    const firstName = metadata.first_name || fallbackFirstName;
    const lastName = metadata.last_name || fallbackLastName.join(" ");
    const phone = metadata.phone?.trim();

    const { data: existingProfile, error: fetchError } = await supabase
      .from("profiles")
      .select("id, email, first_name, last_name, phone")
      .eq("id", user.id)
      .maybeSingle();

    if (fetchError) {
      console.error("Profile lookup error:", fetchError.message);
      return;
    }

    const profileData = existingProfile ? {} : {
      id: user.id,
      email: user.email,
    };

    if (existingProfile?.email !== user.email) profileData.email = user.email;
    if (!existingProfile?.first_name && firstName) profileData.first_name = firstName;
    if (!existingProfile?.last_name && lastName) profileData.last_name = lastName;
    if (!existingProfile?.phone && phone) profileData.phone = phone;

    if (existingProfile && Object.keys(profileData).length === 0) return;

    const query = existingProfile
      ? supabase.from("profiles").update(profileData).eq("id", user.id)
      : supabase.from("profiles").insert(profileData);

    const { error } = await query;

    if (error) console.error("Profile error:", error.message);
  };

  const fetchProfile = async (userId) => {
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .single();

    if (error) {
      console.error("Fetch profile error:", error.message);
      setProfile(null);
      return null;
    } else {
      setProfile(data);
      return data;
    }
  };

  useEffect(() => {
    const { data: listener } = supabase.auth.onAuthStateChange(
      (event, nextSession) => {
        const nextUserId = nextSession?.user?.id ?? null;

        if (nextUserId) {
          const isSameUser = sessionUserIdRef.current === nextUserId;
          const hasLoadedProfile = profileUserIdRef.current === nextUserId;

          if (!isSameUser) {
            setProfile(null);
          }

          setProfileLoading(!isSameUser || !hasLoadedProfile);
        } else {
          setProfileLoading(false);
          setProfile(null);
        }

        setSession(nextSession);
        setAuthLoading(false);

        if (event === "PASSWORD_RECOVERY") {
          navigate("/profile?tab=settings&recovery=1");
        }

        if (event === "SIGNED_OUT") {
          setProfile(null);
          const isSigningOutFromAdmin = window.location.pathname.startsWith("/admin");
          navigate(isSigningOutFromAdmin ? "/admin/login" : "/");
        }
      }
    );

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [navigate]);

  useEffect(() => {
    let isCurrent = true;
    const user = session?.user;

    if (!user) {
      lastSyncedUserIdRef.current = null;
      return () => {
        isCurrent = false;
      };
    }

    if (lastSyncedUserIdRef.current === user.id && profileUserIdRef.current === user.id) {
      return () => {
        isCurrent = false;
      };
    }

    lastSyncedUserIdRef.current = user.id;

    const syncProfile = async () => {
      await createProfile(user);

      if (getGuestCartCount() > 0) {
        await syncGuestCartToUserCart(user.id).catch((error) => {
          console.error("Guest cart sync error:", error?.message || error);
        });
      }

      if (isCurrent) {
        await fetchProfile(user.id);
      }
    };

    syncProfile().catch((error) => {
      console.error("Profile sync error:", error.message);

      if (isCurrent) {
        setProfile(null);
      }
    }).finally(() => {
      if (isCurrent) {
        setProfileLoading(false);
      }
    });

    return () => {
      isCurrent = false;
    };
  }, [session?.user]);

  return (
    <>
      <ScrollToTop />
      <AnalyticsTracker />

      {showSiteChrome && (
        <Header
          key={session?.user?.id ?? "guest"}
          user={session?.user}
          profile={profile}
        />
      )}

      {showSiteChrome && storePaused && (
        <div className="store-paused-banner" role="status">
          <span>
            New orders are temporarily paused while we catch up on handmade pieces
            {hasReopenDate ? ` — reopening ${storeReopenDate}. ` : " — reopening soon. "}
            You can still browse our catalog or{" "}
            <Link to="/profile">check your order status</Link>.
          </span>
        </div>
      )}

      <RouteErrorBoundary resetKey={location.pathname}>
        <Suspense fallback={<PageLoading />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/paused" element={<Paused />} />
          <Route path="/product/:productKey" element={<ProductDetails />} />
          <Route path="/about" element={<About />} />
          <Route path="/shop" element={<Shop />} />
          <Route path="/shop/:categorySlug" element={<Shop />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/payment-status" element={<PaymentStatus />} />
          <Route path="/reviews/*" element={<Navigate to="/shop" replace />} />
          <Route path="/gallery" element={<Gallery />} />
          <Route path="/faq" element={<Faq />} />
          <Route path="/guides" element={<GuidesIndex />} />
          <Route path="/guides/:guideSlug" element={<GuidePage />} />
          <Route path="/shipping-policy" element={<PolicyPage slugOverride="shipping-policy" />} />
          <Route path="/return-policy" element={<PolicyPage slugOverride="return-policy" />} />
          <Route path="/privacy-policy" element={<PolicyPage slugOverride="privacy-policy" />} />
          <Route path="/terms" element={<PolicyPage slugOverride="terms" />} />
          <Route
            path="/profile"
            element={
              <ProfileRoute
                user={session?.user}
                profile={profile}
                onProfileUpdated={setProfile}
              />
            }
          />
          <Route
            path="/admin/login"
            element={
              isCheckingAdminAccess ? (
                <main className="admin-login-page">
                  <p className="admin-status-message">Checking admin access...</p>
                </main>
              ) : profile?.role === "admin" ? (
                <Navigate to="/admin" replace />
              ) : (
                <AdminLogin />
              )
            }
          />
          <Route
            path="/admin/*"
            element={
              isCheckingAdminAccess ? (
                <main className="admin-login-page">
                  <p className="admin-status-message">Checking admin access...</p>
                </main>
              ) : session?.user && profile?.role === "admin" ? (
                <Admin />
              ) : (
                <Navigate to="/admin/login" replace />
              )
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
        </Suspense>
      </RouteErrorBoundary>

      {showSiteChrome && <Footer storePaused={storePaused} />}
    </>
  );
}

export default App
