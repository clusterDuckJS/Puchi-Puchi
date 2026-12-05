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
          .select("id, user_id, total_amount, status")
          .neq("status", "pending")),
      ]);

      if (profilesResult.error) throw profilesResult.error;
      if (ordersResult.error) throw ordersResult.error;

      const orderStatsByUserId = (ordersResult.data || [])
        .filter((order) => !isCancelledOrder(order.status))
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
    } catch (error) {
      console.error("Admin users error:", error);
      setError(
        isTimeoutError(error)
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

  const filteredUsers = useMemo(() => {
    const searchTerm = query.trim().toLowerCase();

    if (!searchTerm) return userRows;

    return userRows.filter((user) => (
      [
        user.id,
        user.display_id,
        user.name,
        user.email,
      ].filter(Boolean).join(" ").toLowerCase().includes(searchTerm)
    ));
  }, [query, userRows]);

  return (
    <>
      <PageHeader
        title="Users"
        description="All registered customers."
        action={<SearchField placeholder="Search users..." value={query} onChange={setQuery} />}
      />

      {loading && <p className="admin-status-message">Loading users...</p>}
      {!loading && error && <p className="admin-status-message text-error">{error}</p>}
      {!loading && !error && filteredUsers.length === 0 && (
        <p className="admin-status-message">No users found.</p>
      )}

      {!loading && !error && filteredUsers.length > 0 && (
        <div className="admin-table-card">
          <table>
            <thead>
              <tr>
                <th>User ID</th>
                <th>Name</th>
                <th>Email</th>
                <th>Joined</th>
                <th>Orders</th>
                <th>Total Spent</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((user) => (
                <tr key={user.id}>
                  <td>{user.display_id}</td>
                  <td>{user.name}</td>
                  <td>{user.email || "No email saved"}</td>
                  <td>{formatShortDate(user.created_at) || "Unknown"}</td>
                  <td>{user.orderCount}</td>
                  <td>{currency.format(user.totalSpent / 100)}</td>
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
