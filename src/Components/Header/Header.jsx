import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { LuLogOut, LuMenu, LuSearch, LuShoppingBag, LuUser, LuX } from "react-icons/lu";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import LOGO from "../../assets/puchi_logo_tran.svg";
import { CART_UPDATED_EVENT, getCartItemCount } from "../../utils/cart";
import { STORE_PAUSED } from "../../utils/siteStatus";
import { supabase } from "../../utils/supabase";
import "./header.css";

const AuthForm = lazy(() => import("../Auth/AuthForm"));
const AuthModal = lazy(() => import("../Auth/AuthModal"));

function Header({ profile, user }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [openAuth, setOpenAuth] = useState(false);
  const [authMode, setAuthMode] = useState("login");
  const [openMenu, setOpenMenu] = useState(false);
  const [searchDraft, setSearchDraft] = useState(null);
  const [openSearchInput, setOpenSearchInput] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [cartCount, setCartCount] = useState(0);
  const searchInputRef = useRef(null);
  const firstName = profile?.first_name || user?.user_metadata?.first_name;
  const shopSearchQuery = location.pathname === "/shop"
    ? (new URLSearchParams(location.search).get("search") || "")
    : "";
  const searchQuery = searchDraft !== null ? searchDraft : shopSearchQuery;
  const openSearch = openSearchInput || Boolean(shopSearchQuery);

  useEffect(() => {
    if (STORE_PAUSED) return undefined;

    let isCurrent = true;

    const refreshCartCount = async () => {
      if (!user?.id) {
        setCartCount(0);
        return;
      }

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

    refreshCartCount();
    window.addEventListener(CART_UPDATED_EVENT, refreshCartCount);

    const channel = user?.id
      ? supabase
        .channel(`header-cart-${user.id}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "orders",
            filter: `user_id=eq.${user.id}`,
          },
          refreshCartCount,
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "order_items",
          },
          refreshCartCount,
        )
        .subscribe()
      : null;

    return () => {
      isCurrent = false;
      window.removeEventListener(CART_UPDATED_EVENT, refreshCartCount);

      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [user?.id]);

  useEffect(() => {
    if (openSearchInput) {
      searchInputRef.current?.focus();
    }
  }, [openSearchInput]);

  const closeMobileMenu = () => {
    setOpenMenu(false);
  };

  const openAuthModal = (mode) => {
    closeMobileMenu();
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

    const query = searchQuery.trim();

    if (!query) {
      setOpenSearchInput(true);
      searchInputRef.current?.focus();
      return;
    }

    setSearchDraft(null);
    navigateToSearch(query);
    closeMobileMenu();
  };

  const handleSearchButtonClick = () => {
    if (!openSearch) {
      setOpenSearchInput(true);
      return;
    }

    const query = searchQuery.trim();

    if (!query) {
      searchInputRef.current?.focus();
      return;
    }

    setSearchDraft(null);
    navigateToSearch(query);
    closeMobileMenu();
  };

  const handleSearchChange = (event) => {
    const nextQuery = event.target.value;
    setSearchDraft(nextQuery);

    if (location.pathname === "/shop") {
      navigateToSearch(nextQuery, { replace: true });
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
      <header className={`site-header ${openSearch ? "search-open" : ""} ${STORE_PAUSED ? "paused-header" : ""}`}>
        <NavLink to="/" className="logo-link" aria-label="Puchi Puchi Home" onClick={closeMobileMenu}>
          <img className="logo" src={LOGO} alt="Puchi Puchi Logo" />
        </NavLink>

        {!STORE_PAUSED && (
          <button
            className="mobile-menu-btn"
            type="button"
            aria-label={openMenu ? "Close menu" : "Open menu"}
            aria-expanded={openMenu}
            onClick={() => setOpenMenu((isOpen) => !isOpen)}
          >
            {openMenu ? <LuX /> : <LuMenu />}
          </button>
        )}

        <div className={`header-menu ${STORE_PAUSED ? "paused-menu" : ""} ${openMenu ? "open" : ""}`}>
          {!STORE_PAUSED ? (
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
            {!STORE_PAUSED && (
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
                        setOpenSearchInput(false);
                        setSearchDraft(null);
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
                <NavLink to="/profile" className="user-greeting" onClick={closeMobileMenu}>
                  <LuUser />
                  <span>{firstName || "Account"}</span>
                </NavLink>
                <button
                  className="logout-btn"
                  type="button"
                  onClick={() => {
                    closeMobileMenu();
                    handleLogout();
                  }}
                  disabled={isLoggingOut}
                >
                  <LuLogOut size={18}/>
                  {/* <span>{isLoggingOut ? "Logging out" : "Log out"}</span> */}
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
                <button
                  className="header-icon-btn"
                  type="button"
                  aria-label="Account"
                  onClick={() => openAuthModal("login")}
                >
                  <LuUser />
                </button>
              </>
            )}

            {!STORE_PAUSED && (
              <NavLink
                to="/cart"
                className="header-icon-btn cart-btn"
                aria-label="Cart"
                onClick={closeMobileMenu}
              >
                <LuShoppingBag />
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
