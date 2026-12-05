import { useCallback, useEffect, useState } from "react";
import {
  LuBoxes,
  LuChartNoAxesCombined,
  LuIndianRupee,
  LuShoppingBag,
  LuUsers,
} from "react-icons/lu";
import { formatOrderNumber, isMissingOrderNumberError, normalizeOrderStatus } from "../../utils/orders";
import { isTimeoutError, withRequestTimeout } from "../../utils/request";
import { supabase } from "../../utils/supabase";
import { PageHeader } from "./AdminShared";
import { currency, getProfileName, isCancelledOrder } from "./adminUtils";

function OverviewPage() {
  const [metrics, setMetrics] = useState([]);
  const [topProducts, setTopProducts] = useState([]);
  const [recentOrders, setRecentOrders] = useState([]);
  const [profilesById, setProfilesById] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const createOrdersRequest = (includeOrderNumber) => withRequestTimeout(supabase
        .from("orders")
        .select(`
          id,
          user_id,
          ${includeOrderNumber ? "order_number," : ""}
          total_amount,
          status,
          paid_at,
          tracking_id,
          dispatched_at,
          selected_address_id,
          delivery_address,
          shipping_method,
          shipping_amount,
          has_insurance,
          insurance_amount,
          crafting_speed,
          crafting_speed_fee,
          inventory_deducted_at,
          customer_name,
          customer_email,
          customer_phone,
          created_at,
          order_items (
            quantity,
            products (
              id,
              name
            )
          )
        `)
        .neq("status", "pending")
        .order("created_at", { ascending: false }));

      const [
        ordersResult,
        productsResult,
        profilesResult,
      ] = await Promise.all([
        createOrdersRequest(true),
        withRequestTimeout(supabase
          .from("products")
          .select("id", { count: "exact", head: true })
          .eq("is_active", true)),
        withRequestTimeout(supabase
          .from("profiles")
          .select("id, first_name, last_name, email", { count: "exact" })),
      ]);

      const safeOrdersResult = ordersResult.error && isMissingOrderNumberError(ordersResult.error)
        ? await createOrdersRequest(false)
        : ordersResult;

      if (safeOrdersResult.error) throw safeOrdersResult.error;
      if (productsResult.error) throw productsResult.error;
      if (profilesResult.error) throw profilesResult.error;

      const orders = safeOrdersResult.data || [];
      const nonCancelledOrders = orders.filter((order) => !isCancelledOrder(order.status));
      const profiles = profilesResult.data || [];
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);

      const profileMap = profiles.reduce((map, profile) => ({
        ...map,
        [profile.id]: profile,
      }), {});
      const productSales = new Map();

      nonCancelledOrders.forEach((order) => {
        (order.order_items || []).forEach((item) => {
          const product = item.products || {};
          const productId = product.id || product.name;

          if (!productId) return;

          const current = productSales.get(productId) || {
            name: product.name || "Puchi Puchi item",
            quantity: 0,
          };

          productSales.set(productId, {
            ...current,
            quantity: current.quantity + (item.quantity || 0),
          });
        });
      });

      const totalRevenue = nonCancelledOrders.reduce((sum, order) => sum + (order.total_amount || 0), 0);
      const activeOrders = nonCancelledOrders.filter(
        (order) => normalizeOrderStatus(order.status) !== "delivered",
      ).length;
      const ordersToday = nonCancelledOrders.filter((order) => (
        order.created_at && new Date(order.created_at) >= todayStart
      )).length;

      setMetrics([
        { label: "Total Revenue", value: currency.format(totalRevenue / 100), icon: LuIndianRupee },
        { label: "Active Orders", value: String(activeOrders), icon: LuBoxes },
        { label: "Orders Today", value: String(ordersToday), icon: LuChartNoAxesCombined },
        { label: "Total Users", value: String(profilesResult.count || profiles.length), icon: LuUsers },
        { label: "Products", value: String(productsResult.count || 0), icon: LuShoppingBag },
      ]);
      setTopProducts(
        Array.from(productSales.values())
          .sort((a, b) => b.quantity - a.quantity)
          .slice(0, 5)
          .map((product) => ({
            name: product.name,
            sold: `${product.quantity} sold`,
          })),
      );
      setRecentOrders(orders.slice(0, 5));
      setProfilesById(profileMap);
    } catch (error) {
      console.error("Admin overview error:", error);
      setError(
        isTimeoutError(error)
          ? "Overview data is taking too long to load. Please refresh in a moment."
          : "We could not load overview data right now.",
      );
      setMetrics([]);
      setTopProducts([]);
      setRecentOrders([]);
      setProfilesById({});
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  return (
    <>
      <PageHeader
        title="Overview"
        description="Welcome back! Here's what's happening at Puchi Puchi today."
      />

      {loading && <p className="admin-status-message">Loading overview...</p>}
      {!loading && error && <p className="admin-status-message text-error">{error}</p>}

      {!loading && !error && (
        <>
          <div className="admin-metrics">
            {metrics.map((metric) => {
              const Icon = metric.icon;

              return (
                <article className="admin-metric" key={metric.label}>
                  <span className="admin-metric-icon">
                    <Icon />
                  </span>
                  <strong>{metric.value}</strong>
                  <span>{metric.label}</span>
                </article>
              );
            })}
          </div>

          <div className="admin-dashboard-grid">
            <section className="admin-panel">
              <h2>Top Products</h2>
              {topProducts.length > 0 ? (
                <div className="admin-product-list">
                  {topProducts.map((product, index) => (
                    <div className="admin-product-row" key={product.name}>
                      <span className="admin-rank">{index + 1}</span>
                      <span className="admin-product-name">{product.name}</span>
                      <span className="admin-sold-count">{product.sold}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="admin-empty-panel">No completed order items yet.</p>
              )}
            </section>

            <section className="admin-panel">
              <h2>Recent Orders</h2>
              {recentOrders.length > 0 ? (
                <div className="admin-order-list">
                  {recentOrders.map((order) => {
                    const customer = order.customer_name || getProfileName(profilesById[order.user_id]);

                    return (
                      <div className="admin-order-row" key={order.id}>
                        <div>
                          <p>#{formatOrderNumber(order)}</p>
                          <span>{customer}</span>
                        </div>
                        <strong>{currency.format((order.total_amount || 0) / 100)}</strong>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="admin-empty-panel">No orders yet.</p>
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
}

export default OverviewPage;
