import { useState } from "react";
import {
  LuImages,
  LuLayoutDashboard,
  LuLogOut,
  LuPackage,
  LuPanelLeftClose,
  LuPanelLeftOpen,
  LuShoppingBag,
  LuStar,
  LuUserRound,
} from "react-icons/lu";
import { NavLink, Route, Routes, useNavigate } from "react-router-dom";
import { supabase } from "../../utils/supabase";
import AdminReviewsPage from "./AdminReviewsPage";
import GalleryAdminPage from "./GalleryAdminPage";
import OrdersPage from "./OrdersPage";
import OverviewPage from "./OverviewPage";
import ProductsPage from "./ProductsPage";
import UsersPage from "./UsersPage";
import "./admin.css";

const adminNav = [
  { to: "/admin", label: "Overview", icon: LuLayoutDashboard, end: true },
  { to: "/admin/orders", label: "Orders", icon: LuPackage },
  { to: "/admin/users", label: "Users", icon: LuUserRound },
  { to: "/admin/reviews", label: "Reviews", icon: LuStar },
  { to: "/admin/products", label: "Products", icon: LuShoppingBag },
  { to: "/admin/gallery", label: "Gallery", icon: LuImages },
];

function Admin() {
  const navigate = useNavigate();
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut();

    if (!error) {
      navigate("/admin/login", { replace: true });
    }
  };

  return (
    <main className={`admin-shell ${isSidebarCollapsed ? "admin-shell-sidebar-collapsed" : ""}`}>
      <aside className={`admin-sidebar ${isSidebarCollapsed ? "is-collapsed" : ""}`}>
        <div className="admin-sidebar-heading">
          <div className="admin-sidebar-brand">
            <h1>Puchi Admin</h1>
            <p>Internal dashboard</p>
          </div>
          <button
            className="admin-sidebar-toggle"
            type="button"
            onClick={() => setIsSidebarCollapsed((value) => !value)}
            aria-label={isSidebarCollapsed ? "Expand side panel" : "Collapse side panel"}
            title={isSidebarCollapsed ? "Expand side panel" : "Collapse side panel"}
          >
            {isSidebarCollapsed ? <LuPanelLeftOpen /> : <LuPanelLeftClose />}
          </button>
        </div>

        <nav className="admin-nav" aria-label="Admin navigation">
          {adminNav.map((item) => {
            const Icon = item.icon;

            return (
              <NavLink
                className={({ isActive }) => `admin-nav-item ${isActive ? "active" : ""}`}
                end={item.end}
                key={item.to}
                to={item.to}
                title={isSidebarCollapsed ? item.label : undefined}
              >
                <Icon />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <button
          className="admin-logout"
          type="button"
          onClick={handleLogout}
          title={isSidebarCollapsed ? "Log out" : undefined}
        >
          <LuLogOut />
          <span>Log out</span>
        </button>
      </aside>

      <section className="admin-content">
        <Routes>
          <Route index element={<OverviewPage />} />
          <Route path="orders" element={<OrdersPage />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="reviews" element={<AdminReviewsPage />} />
          <Route path="products" element={<ProductsPage />} />
          <Route path="gallery" element={<GalleryAdminPage />} />
        </Routes>
      </section>
    </main>
  );
}

export default Admin;
