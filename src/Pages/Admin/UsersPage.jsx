import { useCallback, useEffect, useMemo, useState } from "react";
import { formatShortDate } from "../../utils/orders";
import { isTimeoutError, withRequestTimeout } from "../../utils/request";
import { supabase } from "../../utils/supabase";
import { PageHeader, SearchField } from "./AdminShared";
import {
  currency,
  getProfileName,
  isCancelledOrder,
  USER_DISPLAY_ID_START,
  withSequentialDisplayIds,
} from "./adminUtils";

function UsersPage() {
  const [userRows, setUserRows] = useState([]);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState("recent");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const [profilesResult, ordersResult] = await Promise.all([
        withRequestTimeout(supabase
          .from("profiles")
          .select("id, first_name, last_name, email, created_at")
          .order("created_at", { ascending: false })),
        withRequestTimeout(supabase
          .from("orders")
          .select("id, user_id, total_amount, status, delivery_address")
          .neq("status", "pending")),
      ]);

      if (profilesResult.error) throw profilesResult.error;
      if (ordersResult.error) throw ordersResult.error;

      const orderStatsByUserId = (ordersResult.data || [])
        .filter((order) => (
          !isCancelledOrder(order.status) &&
          !order.delivery_address?.is_guest_order &&
          order.user_id
        ))
        .reduce((map, order) => {
          const current = map[order.user_id] || {
            count: 0,
            spent: 0,
          };

          return {
            ...map,
            [order.user_id]: {
              count: current.count + 1,
              spent: current.spent + (order.total_amount || 0),
            },
          };
        }, {});

      setUserRows(withSequentialDisplayIds(profilesResult.data || [], USER_DISPLAY_ID_START).map((profile) => {
        const stats = orderStatsByUserId[profile.id] || {
          count: 0,
          spent: 0,
        };

        return {
          ...profile,
          name: getProfileName(profile),
          orderCount: stats.count,
          totalSpent: stats.spent,
        };
      }));
    } catch (fetchError) {
      console.error("Admin users error:", fetchError);
      setError(
        isTimeoutError(fetchError)
          ? "Users are taking too long to load. Please refresh in a moment."
          : "We could not load users right now.",
      );
      setUserRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const customerSummary = useMemo(() => {
    const payingCustomers = userRows.filter((u) => u.orderCount > 0);
    const repeatBuyers = userRows.filter((u) => u.orderCount >= 2);
    const totalLtv = payingCustomers.reduce((sum, u) => sum + u.totalSpent, 0);

    return {
      total: userRows.length,
      payingCount: payingCustomers.length,
      repeatCount: repeatBuyers.length,
      avgLtv: payingCustomers.length > 0 ? Math.round(totalLtv / payingCustomers.length) : 0,
    };
  }, [userRows]);

  const filteredUsers = useMemo(() => {
    const searchTerm = query.trim().toLowerCase();

    const matching = !searchTerm
      ? userRows
      : userRows.filter((user) => (
        [
          user.id,
          user.display_id,
          user.name,
          user.email,
        ].filter(Boolean).join(" ").toLowerCase().includes(searchTerm)
      ));

    if (sortBy === "spent") {
      return [...matching].sort((a, b) => b.totalSpent - a.totalSpent || b.orderCount - a.orderCount);
    }

    if (sortBy === "orders") {
      return [...matching].sort((a, b) => b.orderCount - a.orderCount || b.totalSpent - a.totalSpent);
    }

    return matching;
  }, [query, sortBy, userRows]);

  return (
    <>
      <PageHeader
        eyebrow={`${customerSummary.total} registered account${customerSummary.total === 1 ? "" : "s"}`}
        title="Customers"
        description="Registered customers, lifetime spend, and repeat purchase behavior."
        action={
          <div className="admin-header-controls">
            <select
              className="admin-product-status-filter"
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value)}
              aria-label="Sort customers"
            >
              <option value="recent">Newest first</option>
              <option value="spent">Highest spend</option>
              <option value="orders">Most orders</option>
            </select>
            <SearchField placeholder="Search customers..." value={query} onChange={setQuery} />
          </div>
        }
      />

      {!loading && !error && (
        <div className="admin-mini-summary-row">
          <div className="admin-mini-stat">
            <span>Total Accounts</span>
            <strong>{customerSummary.total}</strong>
          </div>
          <div className="admin-mini-stat">
            <span>Paying Customers</span>
            <strong>{customerSummary.payingCount}</strong>
          </div>
          <div className="admin-mini-stat">
            <span>Repeat Buyers (2+)</span>
            <strong>{customerSummary.repeatCount}</strong>
          </div>
          <div className="admin-mini-stat">
            <span>Avg Customer LTV</span>
            <strong>{currency.format(customerSummary.avgLtv / 100)}</strong>
          </div>
        </div>
      )}

      {loading && <p className="admin-status-message">Loading customers...</p>}
      {!loading && error && <p className="admin-status-message text-error">{error}</p>}
      {!loading && !error && filteredUsers.length === 0 && (
        <p className="admin-status-message">No customers found.</p>
      )}

      {!loading && !error && filteredUsers.length > 0 && (
        <div className="admin-table-card" tabIndex={0} role="region" aria-label="Customers directory">
          <table>
            <caption className="visually-hidden">Registered customers directory</caption>
            <thead>
              <tr>
                <th scope="col">User ID</th>
                <th scope="col">Name</th>
                <th scope="col">Email</th>
                <th scope="col">Joined</th>
                <th scope="col">Orders</th>
                <th scope="col">Total Spent</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((user) => (
                <tr key={user.id}>
                  <td>#{user.display_id}</td>
                  <td><strong>{user.name}</strong></td>
                  <td>{user.email || "No email saved"}</td>
                  <td>{formatShortDate(user.created_at) || "Unknown"}</td>
                  <td>
                    <span className={`admin-status ${user.orderCount >= 2 ? "accent" : ""}`}>
                      {user.orderCount}
                    </span>
                  </td>
                  <td><strong>{currency.format(user.totalSpent / 100)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export default UsersPage;
