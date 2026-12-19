import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { LuHeart, LuLogOut, LuMenu, LuSearch, LuShoppingBag, LuUser, LuX } from "react-icons/lu";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import LOGO from "../../assets/puchi_logo_tran.svg";
import { CART_SYNC_PING_KEY, CART_UPDATED_EVENT, getCartItemCount } from "../../utils/cart";
import { getGuestCartCount, GUEST_CART_STORAGE_KEY } from "../../utils/guestCart";
import { useStoreSettings } from "../../utils/storeSettings";
import { supabase } from "../../utils/supabase";
import "./header.css";

const AuthForm = lazy(() => import("../Auth/AuthForm"));
const AuthModal = lazy(() => import("../Auth/AuthModal"));

function Header({ profile, user }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [openAuth, setOpenAuth] = useState(false);
  const [authMode, setAuthMode] = useState("login");
  const [openMenuPath, setOpenMenuPath] = useState("");
  const [openMobileSearchPath, setOpenMobileSearchPath] = useState("");
  const [searchDraftState, setSearchDraftState] = useState(null);
  const [openSearchPath, setOpenSearchPath] = useState("");
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [cartCount, setCartCount] = useState(0);
  const { storePaused } = useStoreSettings();
  const searchInputRef = useRef(null);
  const mobileSearchInputRef = useRef(null);
  const searchDebounceRef = useRef(null);
  const firstName = profile?.first_name || user?.user_metadata?.first_name;
  const openMenu = openMenuPath === location.pathname;
  const openMobileSearch = openMobileSearchPath === location.pathname;
  const shopSearchQuery = location.pathname === "/shop"
    ? (new URLSearchParams(location.search).get("search") || "")
    : "";
  const searchQuery = searchDraftState && searchDraftState.path === location.pathname
    ? searchDraftState.value
    : shopSearchQuery;
  const openSearchInput = openSearchPath === location.pathname;
  const openSearch = openSearchInput || Boolean(shopSearchQuery);

  useEffect(() => {
    if (storePaused) return undefined;

    let isCurrent = true;

    let lastFetchedAt = 0;

    const refreshCartCount = async () => {
      if (!user?.id) {
        setCartCount(getGuestCartCount());
        return;
      }

      lastFetchedAt = Date.now();
      try {
        const count = await getCartItemCount(user.id);

        if (isCurrent) {
          setCartCount(count);
        }
      } catch (error) {
        console.error("Cart count error:", error);

        if (isCurrent) {
          setCartCount(0);
        }
      }
    };

    const handleStorage = (event) => {
      if (event.key === CART_SYNC_PING_KEY || (!user?.id && event.key === GUEST_CART_STORAGE_KEY)) {
        refreshCartCount();
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible" && user?.id && Date.now() - lastFetchedAt > 15000) {
        refreshCartCount();
      }
    };

    refreshCartCount();
    window.addEventListener(CART_UPDATED_EVENT, refreshCartCount);
    window.addEventListener("storage", handleStorage);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      isCurrent = false;
      window.removeEventListener(CART_UPDATED_EVENT, refreshCartCount);
      window.removeEventListener("storage", handleStorage);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [storePaused, user?.id]);

  useEffect(() => {
    if (openSearchInput) {
      searchInputRef.current?.focus();
    }
  }, [openSearchInput]);

  useEffect(() => {
    if (openMobileSearch) {
      mobileSearchInputRef.current?.focus();
    }
  }, [openMobileSearch]);

  useEffect(() => {
    if (searchDebounceRef.current) {
      window.clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
  }, [location.pathname]);

  useEffect(() => {
    const handleSearchClear = () => {
      if (searchDebounceRef.current) {
        window.clearTimeout(searchDebounceRef.current);
        searchDebounceRef.current = null;
      }
      setSearchDraftState(null);
      setOpenSearchPath("");
    };

    window.addEventListener("puchi-clear-search", handleSearchClear);
    return () => {
      window.removeEventListener("puchi-clear-search", handleSearchClear);
      if (searchDebounceRef.current) {
        window.clearTimeout(searchDebounceRef.current);
      }
    };
  }, []);

  const closeMobileMenu = () => {
    setOpenMenuPath("");
  };

  const openAuthModal = (mode) => {
    closeMobileMenu();
    if (!user && location.pathname === "/profile") {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    setAuthMode(mode);
    setOpenAuth(true);
  };

  const navigateToSearch = (query, options = {}) => {
    const trimmedQuery = query.trim();
    const target = trimmedQuery ? `/shop?search=${encodeURIComponent(trimmedQuery)}` : "/shop";

    navigate(target, { replace: options.replace ?? false });
  };

  const submitSearch = (event) => {
    event.preventDefault();

    if (searchDebounceRef.current) {
      window.clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }

    const query = searchQuery.trim();

    if (!query) {
      setOpenSearchPath(location.pathname);
      searchInputRef.current?.focus();
      return;
    }

    setSearchDraftState(null);
    navigateToSearch(query);
    setOpenMobileSearchPath("");
    closeMobileMenu();
  };

  const handleSearchButtonClick = () => {
    if (!openSearch) {
      setOpenSearchPath(location.pathname);
      return;
    }

    if (searchDebounceRef.current) {
      window.clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }

    const query = searchQuery.trim();

    if (!query) {
      searchInputRef.current?.focus();
      return;
    }

    setSearchDraftState(null);
    navigateToSearch(query);
    setOpenMobileSearchPath("");
    closeMobileMenu();
  };

  const handleSearchChange = (event) => {
    const nextQuery = event.target.value;
    setSearchDraftState({ path: location.pathname, value: nextQuery });

    if (searchDebounceRef.current) {
      window.clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }

    if (location.pathname === "/shop") {
      searchDebounceRef.current = window.setTimeout(() => {
        navigateToSearch(nextQuery, { replace: true });
        searchDebounceRef.current = null;
      }, 300);
    }
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);

    try {
      const { error } = await supabase.auth.signOut();

      if (error) {
        console.error("Logout error:", error.message);
        setIsLoggingOut(false);
      }
    } catch (error) {
      console.error("Logout error:", error);
      setIsLoggingOut(false);
    }
  };

  return (
    <>
      <header className={`site-header ${openSearch ? "search-open" : ""} ${storePaused ? "paused-header" : ""}`}>
        <NavLink to="/" className="logo-link" aria-label="Puchi Puchi Home" onClick={closeMobileMenu}>
          <img className="logo" src={LOGO} alt="Puchi Puchi Logo" />
        </NavLink>

        {!storePaused && (
          <div className="mobile-quick-actions">
            <button
              className="mobile-action-btn"
              type="button"
              aria-label={openMobileSearch ? "Close search" : "Search products"}
              aria-expanded={openMobileSearch}
              onClick={() => {
                setOpenMenuPath("");
                setOpenMobileSearchPath((current) => (current === location.pathname ? "" : location.pathname));
              }}
            >
              {openMobileSearch ? <LuX aria-hidden="true" /> : <LuSearch aria-hidden="true" />}
            </button>
            <NavLink
              to="/cart"
              className="mobile-action-btn cart-btn"
              aria-label={cartCount > 0 ? `Cart, ${cartCount} items` : "Cart"}
              onClick={() => {
                setOpenMobileSearchPath("");
                closeMobileMenu();
              }}
            >
              <LuShoppingBag aria-hidden="true" />
              {cartCount > 0 && <span className="cart-count">{cartCount}</span>}
            </NavLink>
            <button
              className="mobile-menu-btn"
              type="button"
              aria-label={openMenu ? "Close menu" : "Open menu"}
              aria-expanded={openMenu}
              onClick={() => {
                setOpenMobileSearchPath("");
                setOpenMenuPath((current) => (current === location.pathname ? "" : location.pathname));
              }}
            >
              {openMenu ? <LuX aria-hidden="true" /> : <LuMenu aria-hidden="true" />}
            </button>
          </div>
        )}

        {!storePaused && openMobileSearch && (
          <search className="mobile-search-bar" aria-label="Search store">
            <form onSubmit={submitSearch}>
              <input
                ref={mobileSearchInputRef}
                type="search"
                value={searchQuery}
                onChange={handleSearchChange}
                placeholder="Search figurines..."
                aria-label="Search products"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    setOpenMobileSearchPath("");
                  }
                }}
              />
              <button type="submit" className="mobile-search-submit" aria-label="Submit search">
                <LuSearch aria-hidden="true" />
              </button>
            </form>
          </search>
        )}

        <div className={`header-menu ${storePaused ? "paused-menu" : ""} ${openMenu ? "open" : ""}`}>
          {!storePaused ? (
            <nav className="header-links">
              <NavLink to="/" end className="nav-link" onClick={closeMobileMenu}>
                Home
              </NavLink>
              <NavLink to="/shop" className="nav-link" onClick={closeMobileMenu}>
                Shop
              </NavLink>
              <NavLink to="/gallery" className="nav-link" onClick={closeMobileMenu}>
                Gallery
              </NavLink>
              <NavLink to="/about" className="nav-link" onClick={closeMobileMenu}>
                About
              </NavLink>
              <NavLink to="/faq" className="nav-link" onClick={closeMobileMenu}>
                FAQ
              </NavLink>
            </nav>
          ) : (
            <div className="header-paused-spacer" aria-hidden="true" />
          )}

          <div className="header-account">
            {!storePaused && (
              <form className={`header-search ${openSearch ? "open" : ""}`} onSubmit={submitSearch}>
                {openSearch && (
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={searchQuery}
                    onChange={handleSearchChange}
                    placeholder="Search products"
                    aria-label="Search products"
                    onKeyDown={(event) => {
                      if (event.key === "Escape") {
                        if (searchDebounceRef.current) {
                          window.clearTimeout(searchDebounceRef.current);
                          searchDebounceRef.current = null;
                        }
                        setOpenSearchPath("");
                        setSearchDraftState(null);
                        if (location.pathname === "/shop" && shopSearchQuery) {
                          navigate("/shop", { replace: true });
                        }
                      }
                    }}
                  />
                )}
                <button
                  className="header-icon-btn"
                  type="button"
                  aria-label={openSearch ? "Submit search" : "Search"}
                  onClick={handleSearchButtonClick}
                >
                  <LuSearch />
                </button>
              </form>
            )}

            {user ? (
              <>
                {!storePaused && (
                  <NavLink
                    to="/profile?tab=wishlist"
                    className="header-icon-btn wishlist-nav-btn"
                    aria-label="Wishlist"
                    title="Wishlist"
                    onClick={closeMobileMenu}
                  >
                    <LuHeart aria-hidden="true" />
                  </NavLink>
                )}
                <NavLink to="/profile" className="user-greeting" onClick={closeMobileMenu}>
                  <LuUser aria-hidden="true" />
                  <span>{firstName || "Account"}</span>
                </NavLink>
                <button
                  className="logout-btn"
                  type="button"
                  aria-label="Log out"
                  title="Log out"
                  onClick={() => {
                    closeMobileMenu();
                    handleLogout();
                  }}
                  disabled={isLoggingOut}
                >
                  <LuLogOut size={18} aria-hidden="true" />
                  <span className="logout-label-mobile">Log out</span>
                </button>
              </>
            ) : (
              <>
                <button
                  className="login-link"
                  type="button"
                  onClick={() => openAuthModal("login")}
                >
                  Log In
                </button>
                <button
                  className="signup-btn"
                  type="button"
                  onClick={() => openAuthModal("signup")}
                >
                  Sign Up
                </button>
              </>
            )}

            {!storePaused && (
              <NavLink
                to="/cart"
                className="header-icon-btn cart-btn desktop-cart-btn"
                aria-label={cartCount > 0 ? `Cart, ${cartCount} items` : "Cart"}
                onClick={closeMobileMenu}
              >
                <LuShoppingBag aria-hidden="true" />
                {cartCount > 0 && <span className="cart-count">{cartCount}</span>}
              </NavLink>
            )}
          </div>
        </div>
      </header>

      {openAuth && (
        <Suspense fallback={null}>
          <AuthModal isOpen={openAuth} onClose={() => setOpenAuth(false)}>
            <AuthForm initialMode={authMode} onAuthSuccess={() => setOpenAuth(false)} />
          </AuthModal>
        </Suspense>
      )}
    </>
  );
}

export default Header;
