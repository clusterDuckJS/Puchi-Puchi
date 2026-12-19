import { Suspense, useState } from "react";
import {
  LuActivity,
  LuExternalLink,
  LuImages,
  LuLayoutDashboard,
  LuLogOut,
  LuMenu,
  LuPackage,
  LuPanelLeftClose,
  LuPanelLeftOpen,
  LuPause,
  LuPlay,
  LuShoppingBag,
  LuStar,
  LuUserRound,
  LuX,
} from "react-icons/lu";
import { Navigate, NavLink, Route, Routes, useNavigate } from "react-router-dom";
import { lazyWithRetry } from "../../utils/lazyWithRetry";
import { updateStoreSettings, useStoreSettings } from "../../utils/storeSettings";
import { supabase } from "../../utils/supabase";
import { getGaInstrumentationStatus } from "./gaClient";
import AdminReviewsPage from "./AdminReviewsPage";
import GalleryAdminPage from "./GalleryAdminPage";
import OrdersPage from "./OrdersPage";
import OverviewPage from "./OverviewPage";
import ProductsPage from "./ProductsPage";
import UsersPage from "./UsersPage";
import "./admin.css";
import "./admin-dashboard.css";

const AnalyticsPage = lazyWithRetry(() => import("./AnalyticsPage"));

const adminNavGroups = [
  {
    heading: "Insights",
    items: [
      { to: "/admin", label: "Overview", icon: LuLayoutDashboard, end: true },
      { to: "/admin/analytics", label: "Analytics", icon: LuActivity },
    ],
  },
  {
    heading: "Operations",
    items: [
      { to: "/admin/orders", label: "Orders", icon: LuPackage },
      { to: "/admin/users", label: "Customers", icon: LuUserRound },
      { to: "/admin/reviews", label: "Reviews", icon: LuStar },
    ],
  },
  {
    heading: "Catalog",
    items: [
      { to: "/admin/products", label: "Products", icon: LuShoppingBag },
      { to: "/admin/gallery", label: "Gallery", icon: LuImages },
    ],
  },
];

function Admin() {
  const navigate = useNavigate();
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isTogglingStorePause, setIsTogglingStorePause] = useState(false);
  const [sidebarActionError, setSidebarActionError] = useState("");
  const storeSettings = useStoreSettings();
  const isStorePaused = Boolean(storeSettings.storePaused);
  const gaStatus = getGaInstrumentationStatus();

  const handleToggleStorePause = async () => {
    if (isTogglingStorePause) return;

    const nextPaused = !isStorePaused;
    if (nextPaused) {
      const confirmed = window.confirm(
        "Pause the storefront? Visitors will see the store paused screen instead of shopping and checkout.",
      );
      if (!confirmed) return;
    }

    setIsTogglingStorePause(true);
    setSidebarActionError("");
    try {
      await updateStoreSettings({ storePaused: nextPaused });
    } catch (error) {
      console.error("Store pause toggle error:", error);
      setSidebarActionError(error?.message || "Could not update store pause status.");
    } finally {
      setIsTogglingStorePause(false);
    }
  };

  const handleLogout = async () => {
    setSidebarActionError("");
    try {
      const { error } = await supabase.auth.signOut();

      if (error) {
        setSidebarActionError(error.message || "Could not log out.");
        return;
      }

      navigate("/admin/login", { replace: true });
    } catch (error) {
      setSidebarActionError(error?.message || "Could not log out.");
    }
  };

  return (
    <div className={`admin-shell ${isSidebarCollapsed ? "admin-shell-sidebar-collapsed" : ""}`}>
      <a href="#admin-main-heading" className="admin-skip-link visually-hidden">
        Skip to dashboard content
      </a>

      <aside className={`admin-sidebar ${isSidebarCollapsed ? "is-collapsed" : ""} ${isMobileMenuOpen ? "is-mobile-open" : ""}`}>
        <div className="admin-sidebar-heading">
          <div className="admin-sidebar-brand">
            <span className="admin-brand-mark" aria-hidden="true">PP</span>
            <div>
              <p className="admin-brand-title">Puchi Admin</p>
              <p className="admin-brand-sub">Studio &amp; Analytics</p>
            </div>
          </div>

          <button
            className="admin-sidebar-toggle desktop-only"
            type="button"
            onClick={() => setIsSidebarCollapsed((value) => !value)}
            aria-label={isSidebarCollapsed ? "Expand side panel" : "Collapse side panel"}
            aria-expanded={!isSidebarCollapsed}
          >
            {isSidebarCollapsed ? <LuPanelLeftOpen aria-hidden="true" /> : <LuPanelLeftClose aria-hidden="true" />}
          </button>

          <button
            className="admin-sidebar-toggle mobile-only"
            type="button"
            onClick={() => setIsMobileMenuOpen((value) => !value)}
            aria-label={isMobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={isMobileMenuOpen}
          >
            {isMobileMenuOpen ? <LuX aria-hidden="true" /> : <LuMenu aria-hidden="true" />}
          </button>
        </div>

        <nav className="admin-nav" aria-label="Primary admin">
          {adminNavGroups.map((group) => (
            <div className="admin-nav-group" key={group.heading}>
              <span className="admin-nav-group-label">{group.heading}</span>
              <div className="admin-nav-group-items">
                {group.items.map((item) => {
                  const Icon = item.icon;

                  return (
                    <NavLink
                      className={({ isActive }) => `admin-nav-item ${isActive ? "active" : ""}`}
                      end={item.end}
                      key={item.to}
                      to={item.to}
                      onClick={() => setIsMobileMenuOpen(false)}
                    >
                      <Icon aria-hidden="true" />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="admin-sidebar-footer">
          <div className="admin-status-pills">
            <span className={`admin-env-pill ${isStorePaused ? "is-warn" : "is-live"}`}>
              <i aria-hidden="true" />
              <span>{isStorePaused ? "Store paused" : "Store live"}</span>
            </span>
            <span className={`admin-env-pill ${gaStatus.isValid ? "is-ga" : "is-muted"}`}>
              <i aria-hidden="true" />
              <span>{gaStatus.isValid ? gaStatus.measurementId : "No GA tag"}</span>
            </span>
          </div>

          <button
            type="button"
            className={`admin-store-pause-btn ${isStorePaused ? "is-paused" : ""}`}
            onClick={handleToggleStorePause}
            disabled={isTogglingStorePause}
            title={isStorePaused ? "Reopen storefront to shoppers" : "Pause storefront and checkout"}
          >
            {isStorePaused ? <LuPlay aria-hidden="true" /> : <LuPause aria-hidden="true" />}
            <span>
              {isTogglingStorePause
                ? "Updating..."
                : isStorePaused
                  ? "Unpause Store"
                  : "Pause Store"}
            </span>
          </button>

          <a
            className="admin-storefront-link"
            href="/"
            target="_blank"
            rel="noreferrer"
          >
            <LuExternalLink aria-hidden="true" />
            <span>Open storefront</span>
          </a>

          {sidebarActionError && (
            <p className="admin-form-error text-error" role="alert" style={{ fontSize: "0.78rem", margin: 0 }}>
              {sidebarActionError}
            </p>
          )}

          <button
            className="admin-logout"
            type="button"
            onClick={handleLogout}
          >
            <LuLogOut aria-hidden="true" />
            <span>Log out</span>
          </button>
        </div>
      </aside>

      <main className="admin-content">
        <Suspense fallback={<p className="admin-status-message">Loading section...</p>}>
          <Routes>
            <Route index element={<OverviewPage />} />
            <Route path="analytics" element={<AnalyticsPage />} />
            <Route path="orders" element={<OrdersPage />} />
            <Route path="users" element={<UsersPage />} />
            <Route path="reviews" element={<AdminReviewsPage />} />
            <Route path="products" element={<ProductsPage />} />
            <Route path="gallery" element={<GalleryAdminPage />} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  );
}

export default Admin;
