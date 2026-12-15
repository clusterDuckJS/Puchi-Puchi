import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  LuArrowDown,
  LuArrowUp,
  LuArrowUpDown,
  LuExternalLink,
  LuMail,
  LuMapPin,
  LuMessageCircle,
  LuPhone,
  LuUserRound,
  LuX,
} from "react-icons/lu";
import { Link } from "react-router-dom";
import { formatOrderNumber, formatShortDate, isMissingOrderNumberError } from "../../utils/orders";
import { isTimeoutError, withRequestTimeout } from "../../utils/request";
import { supabase } from "../../utils/supabase";
import { PageHeader, SearchField } from "./AdminShared";
import { currency } from "./adminUtils";
import { formatPercent } from "./analyticsMetrics";
import { buildUnifiedCustomers } from "./crmMetrics";
import { formatWhatsAppLink, isMissingOrderSourceColumnsError } from "./orderUtils";

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

function CustomerInspectorDialog({ customer, onClose }) {
  const dialogRef = useRef(null);
  const pointerDownOutsideRef = useRef(false);
  const headingId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (customer && !dialog.open) {
      dialog.showModal();
    } else if (!customer && dialog.open) {
      dialog.close();
    }
  }, [customer]);

  const isPointerOutside = (event, dialog) => {
    const rect = dialog.getBoundingClientRect();
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    );
  };

  const whatsAppHref = formatWhatsAppLink(customer?.phone);
  const address = customer?.latestAddress;
  const formattedAddress = address
    ? [address.address_line1, address.address_line2, address.city, address.state, address.pincode]
      .filter(Boolean)
      .join(", ")
    : "";
  const avgOrderPaise = customer?.orderCount > 0
    ? Math.round(customer.totalSpent / customer.orderCount)
    : 0;

  return (
    <dialog
      ref={dialogRef}
      className="admin-order-dialog admin-customer-dialog"
      aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onPointerDown={(event) => {
        const dialog = dialogRef.current;
        if (dialog) pointerDownOutsideRef.current = isPointerOutside(event, dialog);
      }}
      onPointerUp={(event) => {
        const dialog = dialogRef.current;
        if (dialog && pointerDownOutsideRef.current && isPointerOutside(event, dialog)) {
          onClose();
        }
        pointerDownOutsideRef.current = false;
      }}
    >
      {customer && (
        <div className="admin-order-dialog-shell">
          <header className="admin-order-dialog-header">
            <div className="admin-customer-dialog-identity">
              <span className="admin-avatar-circle is-large" aria-hidden="true">
                {customer.name.trim().charAt(0).toUpperCase() || "C"}
              </span>
              <div>
                <div className="admin-review-author-row">
                  <span className="admin-page-eyebrow">{customer.displayId}</span>
                  {customer.orderCount >= 2 && (
                    <span className="admin-status accent">VIP Repeat Buyer</span>
                  )}
                </div>
                <h1 id={headingId}>{customer.name}</h1>
                <p>
                  {customer.socialHandle ? `${customer.socialHandle} · ` : ""}
                  {customer.isGuest ? "Social / Direct Customer" : `Joined ${formatShortDate(customer.joinedAt) || "Unknown"}`}
                </p>
              </div>
            </div>
            <button
              type="button"
              className="admin-dialog-close-btn"
              onClick={onClose}
              aria-label="Close customer profile"
              autofocus
            >
              <LuX aria-hidden="true" />
            </button>
          </header>

          <div className="admin-mini-summary-row admin-customer-dialog-stats">
            <div className="admin-mini-stat">
              <span>Lifetime Spend</span>
              <strong>{currency.format(customer.totalSpent / 100)}</strong>
            </div>
            <div className="admin-mini-stat">
              <span>Paid Orders</span>
              <strong>{customer.orderCount}</strong>
            </div>
            <div className="admin-mini-stat">
              <span>Avg Order Value</span>
              <strong>{currency.format(avgOrderPaise / 100)}</strong>
            </div>
            <div className="admin-mini-stat">
              <span>Last Order</span>
              <strong>{customer.lastOrderAt ? formatShortDate(customer.lastOrderAt) : "Never"}</strong>
            </div>
          </div>

          <div className="admin-dashboard-grid admin-customer-dialog-grid">
            <section className="admin-panel">
              <h2>Contact &amp; Delivery</h2>
              <div className="admin-customer-contact-stack">
                {customer.email && (
                  <a href={`mailto:${customer.email}`} className="admin-customer-contact-row">
                    <LuMail aria-hidden="true" />
                    <span>{customer.email}</span>
                  </a>
                )}
                {customer.phone && (
                  <div className="admin-order-phone-links">
                    <a href={`tel:${customer.phone}`}>
                      <LuPhone aria-hidden="true" />
                      <span>{customer.phone}</span>
                    </a>
                    {whatsAppHref && (
                      <a
                        href={whatsAppHref}
                        target="_blank"
                        rel="noreferrer"
                        className="admin-wa-chat-link"
                      >
                        <LuMessageCircle aria-hidden="true" />
                        <span>Open WhatsApp</span>
                      </a>
                    )}
                  </div>
                )}
                {formattedAddress ? (
                  <p className="admin-customer-address-row">
                    <LuMapPin aria-hidden="true" />
                    <span>{formattedAddress}</span>
                  </p>
                ) : (
                  <p className="admin-empty-panel">No shipping address on file yet.</p>
                )}
              </div>

              {customer.topCategories.length > 0 && (
                <div className="admin-customer-fav-cats">
                  <span>Favorite collections:</span>
                  <div>
                    {customer.topCategories.map((cat) => (
                      <span key={cat} className="admin-stock-chip">{cat}</span>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <section className="admin-panel">
              <div className="admin-panel-head">
                <div>
                  <h2>Order History ({customer.orders.length})</h2>
                </div>
                <Link className="admin-panel-link" to="/admin/orders" onClick={onClose}>
                  <span>All orders</span>
                  <LuExternalLink aria-hidden="true" />
                </Link>
              </div>

              {customer.orders.length > 0 ? (
                <div className="admin-order-list">
                  {customer.orders.map((order) => (
                    <div className="admin-order-row" key={order.id}>
                      <div className="admin-order-row-main">
                        <div className="admin-order-row-title">
                          <p>#{formatOrderNumber(order)}</p>
                          <span className="admin-status">{order.statusLabel}</span>
                          <span className={`admin-channel-badge channel-${order.channelValue}`}>
                            {order.channelLabel}
                          </span>
                        </div>
                        <span>
                          {formatShortDate(order.paid_at || order.created_at)} · {(order.order_items || []).map((i) => `${i.quantity || 1}x ${i.products?.name || "Item"}`).join(", ")}
                        </span>
                      </div>
                      <strong>{currency.format((order.total_amount || 0) / 100)}</strong>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="admin-empty-panel">No orders placed yet.</p>
              )}
            </section>
          </div>
        </div>
      )}
    </dialog>
  );
}

function UsersPage() {
  const [customers, setCustomers] = useState([]);
  const [query, setQuery] = useState("");
  const [segment, setSegment] = useState("all");
  const [sortState, setSortState] = useState({ key: "joinedAt", direction: "descending" });
  const [sortAnnouncement, setSortAnnouncement] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchCustomers = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const createOrdersRequest = ({ includeOrderNumber, includeOrderSource }) => supabase
        .from("orders")
        .select(`
          id,
          user_id,
          ${includeOrderNumber ? "order_number," : ""}
          ${includeOrderSource ? "order_source, social_handle," : ""}
          total_amount,
          status,
          paid_at,
          created_at,
          customer_name,
          customer_email,
          customer_phone,
          delivery_address,
          order_items (
            id,
            quantity,
            products ( id, name, category, categories )
          )
        `)
        .neq("status", "pending");

      let includeOrderNumber = true;
      let includeOrderSource = true;
      let ordersResult = null;

      const profilesPromise = withRequestTimeout(supabase
        .from("profiles")
        .select("id, first_name, last_name, email, phone, created_at")
        .order("created_at", { ascending: false }));

      for (let attempt = 0; attempt < 3; attempt += 1) {
        ordersResult = await withRequestTimeout(createOrdersRequest({
          includeOrderNumber,
          includeOrderSource,
        }));

        if (!ordersResult.error) break;
        if (includeOrderNumber && isMissingOrderNumberError(ordersResult.error)) {
          includeOrderNumber = false;
          continue;
        }
        if (includeOrderSource && isMissingOrderSourceColumnsError(ordersResult.error)) {
          includeOrderSource = false;
          continue;
        }
        break;
      }

      const profilesResult = await profilesPromise;

      if (profilesResult.error) throw profilesResult.error;
      if (ordersResult.error) throw ordersResult.error;

      setCustomers(buildUnifiedCustomers({
        profiles: profilesResult.data || [],
        orders: ordersResult.data || [],
      }));
    } catch (fetchError) {
      console.error("Admin users error:", fetchError);
      setError(
        isTimeoutError(fetchError)
          ? "Customers are taking too long to load. Please refresh in a moment."
          : "We could not load customers right now.",
      );
      setCustomers([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);

  const customerSummary = useMemo(() => {
    const registered = customers.filter((c) => !c.isGuest);
    const socialGuests = customers.filter((c) => c.isGuest);
    const payingCustomers = customers.filter((c) => c.orderCount > 0);
    const repeatBuyers = customers.filter((c) => c.orderCount >= 2);
    const noOrderAccounts = registered.filter((c) => c.orderCount === 0);
    const totalLtv = payingCustomers.reduce((sum, c) => sum + c.totalSpent, 0);
    const topCustomer = [...payingCustomers].sort((a, b) => b.totalSpent - a.totalSpent)[0] || null;

    return {
      total: customers.length,
      registeredCount: registered.length,
      socialGuestCount: socialGuests.length,
      payingCount: payingCustomers.length,
      repeatCount: repeatBuyers.length,
      noOrdersCount: noOrderAccounts.length,
      payingConversion: registered.length > 0
        ? registered.filter((c) => c.orderCount > 0).length / registered.length
        : 0,
      avgLtv: payingCustomers.length > 0 ? Math.round(totalLtv / payingCustomers.length) : 0,
      topCustomer,
    };
  }, [customers]);

  const handleSort = (key, label) => {
    setSortState((current) => {
      const nextDirection = current.key === key && current.direction === "ascending"
        ? "descending"
        : "ascending";
      setSortAnnouncement(`Sorted by ${label}, ${nextDirection}`);
      return { key, direction: nextDirection };
    });
  };

  const filteredAndSorted = useMemo(() => {
    const searchTerm = query.trim().toLowerCase();

    const filtered = customers.filter((customer) => {
      if (segment === "repeat" && customer.orderCount < 2) return false;
      if (segment === "paying" && customer.orderCount === 0) return false;
      if (segment === "prospects" && (customer.isGuest || customer.orderCount > 0)) return false;
      if (segment === "social" && !customer.isGuest && !customer.channelsUsed.some((c) => c === "whatsapp" || c === "instagram")) {
        return false;
      }

      if (!searchTerm) return true;

      return [
        customer.id,
        customer.displayId,
        customer.name,
        customer.email,
        customer.phone,
        customer.socialHandle,
        customer.city,
        customer.state,
        ...customer.topCategories,
      ].filter(Boolean).join(" ").toLowerCase().includes(searchTerm);
    });

    const factor = sortState.direction === "ascending" ? 1 : -1;

    return [...filtered].sort((a, b) => {
      if (sortState.key === "name") {
        return factor * collator.compare(a.name, b.name);
      }
      if (sortState.key === "displayId") {
        return factor * collator.compare(a.displayId, b.displayId);
      }
      if (sortState.key === "orderCount") {
        return factor * (a.orderCount - b.orderCount);
      }
      if (sortState.key === "totalSpent") {
        return factor * (a.totalSpent - b.totalSpent);
      }
      if (sortState.key === "lastOrderAt") {
        const aTime = a.lastOrderAt ? new Date(a.lastOrderAt).getTime() : 0;
        const bTime = b.lastOrderAt ? new Date(b.lastOrderAt).getTime() : 0;
        return factor * (aTime - bTime);
      }
      const aJoin = a.joinedAt ? new Date(a.joinedAt).getTime() : 0;
      const bJoin = b.joinedAt ? new Date(b.joinedAt).getTime() : 0;
      return factor * (aJoin - bJoin);
    });
  }, [customers, query, segment, sortState]);

  const renderSortIcon = (columnKey) => {
    if (sortState.key !== columnKey) return <LuArrowUpDown aria-hidden="true" />;
    return sortState.direction === "ascending"
      ? <LuArrowUp aria-hidden="true" />
      : <LuArrowDown aria-hidden="true" />;
  };

  return (
    <>
      <PageHeader
        eyebrow={`${customerSummary.registeredCount} registered · ${customerSummary.socialGuestCount} social guests`}
        title="Customers"
        description="Unified customer directory across Website, WhatsApp, and Instagram orders with lifetime value and order history."
        action={
          <SearchField
            placeholder="Search name, phone, @handle, city..."
            value={query}
            onChange={setQuery}
            label="Search customers"
          />
        }
      />

      {!loading && !error && (
        <div className="admin-mini-summary-row">
          <div className="admin-mini-stat">
            <span>Total Customers</span>
            <strong>{customerSummary.total}</strong>
            <small>{customerSummary.registeredCount} accounts · {customerSummary.socialGuestCount} social</small>
          </div>
          <div className="admin-mini-stat">
            <span>Paying Customers</span>
            <strong>{customerSummary.payingCount}</strong>
            <small>{formatPercent(customerSummary.payingConversion, 0)} account conversion</small>
          </div>
          <div className="admin-mini-stat">
            <span>Repeat Buyers (2+)</span>
            <strong>{customerSummary.repeatCount}</strong>
            <small>{formatPercent(customerSummary.payingCount > 0 ? customerSummary.repeatCount / customerSummary.payingCount : 0, 0)} of buyers</small>
          </div>
          <div className="admin-mini-stat">
            <span>Avg Customer LTV</span>
            <strong>{currency.format(customerSummary.avgLtv / 100)}</strong>
            <small>
              {customerSummary.topCustomer
                ? `Top: ${customerSummary.topCustomer.name} (${currency.format(customerSummary.topCustomer.totalSpent / 100)})`
                : "No orders yet"}
            </small>
          </div>
        </div>
      )}

      {!loading && !error && customers.length > 0 && (
        <div className="admin-orders-toolbar">
          <div className="admin-filter-strip" role="group" aria-label="Filter customers by segment">
            {[
              ["all", "All Customers", customers.length],
              ["paying", "Paying", customerSummary.payingCount],
              ["repeat", "Repeat VIP (2+)", customerSummary.repeatCount],
              ["social", "WhatsApp / IG", customers.filter((c) => c.isGuest || c.channelsUsed.some((ch) => ch === "whatsapp" || ch === "instagram")).length],
              ["prospects", "No Orders Yet", customerSummary.noOrdersCount],
            ].map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                className={`admin-filter-pill ${segment === key ? "is-active" : ""}`}
                aria-pressed={segment === key}
                onClick={() => setSegment(key)}
              >
                <span>{label}</span>
                <strong>{count}</strong>
              </button>
            ))}
          </div>
          <span className="admin-order-count-note">
            Showing {filteredAndSorted.length} of {customers.length} customers
          </span>
        </div>
      )}

      <span className="visually-hidden" role="status">{sortAnnouncement}</span>

      {loading && <p className="admin-status-message">Loading customers...</p>}
      {!loading && error && <p className="admin-status-message text-error" role="alert">{error}</p>}
      {!loading && !error && filteredAndSorted.length === 0 && (
        <div className="admin-empty-analytics">
          <LuUserRound aria-hidden="true" />
          <h2>No customers match this segment</h2>
          <p>Try clearing your search or choosing a different customer segment.</p>
        </div>
      )}

      {!loading && !error && filteredAndSorted.length > 0 && (
        <div
          className="admin-table-card"
          tabIndex={0}
          role="region"
          aria-labelledby="customers-directory-caption"
        >
          <table className="admin-sortable-table">
            <caption id="customers-directory-caption" className="visually-hidden">
              Unified customers directory
            </caption>
            <thead>
              <tr>
                <th
                  scope="col"
                  aria-sort={sortState.key === "displayId" ? sortState.direction : undefined}
                >
                  <button
                    type="button"
                    aria-description="Sortable"
                    onClick={() => handleSort("displayId", "ID")}
                  >
                    <span>ID / Type</span>
                    {renderSortIcon("displayId")}
                  </button>
                </th>
                <th
                  scope="col"
                  aria-sort={sortState.key === "name" ? sortState.direction : undefined}
                >
                  <button
                    type="button"
                    aria-description="Sortable"
                    onClick={() => handleSort("name", "Customer")}
                  >
                    <span>Customer</span>
                    {renderSortIcon("name")}
                  </button>
                </th>
                <th scope="col">Contact &amp; City</th>
                <th
                  scope="col"
                  aria-sort={sortState.key === "joinedAt" ? sortState.direction : undefined}
                >
                  <button
                    type="button"
                    aria-description="Sortable"
                    onClick={() => handleSort("joinedAt", "Joined")}
                  >
                    <span>Joined</span>
                    {renderSortIcon("joinedAt")}
                  </button>
                </th>
                <th
                  scope="col"
                  aria-sort={sortState.key === "orderCount" ? sortState.direction : undefined}
                >
                  <button
                    type="button"
                    aria-description="Sortable"
                    onClick={() => handleSort("orderCount", "Orders")}
                  >
                    <span>Orders</span>
                    {renderSortIcon("orderCount")}
                  </button>
                </th>
                <th
                  scope="col"
                  aria-sort={sortState.key === "lastOrderAt" ? sortState.direction : undefined}
                >
                  <button
                    type="button"
                    aria-description="Sortable"
                    onClick={() => handleSort("lastOrderAt", "Last Order")}
                  >
                    <span>Last Order</span>
                    {renderSortIcon("lastOrderAt")}
                  </button>
                </th>
                <th
                  scope="col"
                  aria-sort={sortState.key === "totalSpent" ? sortState.direction : undefined}
                >
                  <button
                    type="button"
                    aria-description="Sortable"
                    onClick={() => handleSort("totalSpent", "Total Spent")}
                  >
                    <span>Lifetime Spend</span>
                    {renderSortIcon("totalSpent")}
                  </button>
                </th>
                <th scope="col">Profile</th>
              </tr>
            </thead>
            <tbody>
              {filteredAndSorted.map((customer) => {
                const initial = customer.name.trim().charAt(0).toUpperCase() || "C";
                const whatsAppHref = formatWhatsAppLink(customer.phone);

                return (
                  <tr key={customer.key}>
                    <td>
                      <span className={`admin-channel-badge ${customer.isGuest ? `channel-${customer.channel}` : "channel-website"}`}>
                        {customer.displayId}
                      </span>
                    </td>
                    <td>
                      <div className="admin-customer-name-cell">
                        <span className="admin-avatar-circle" aria-hidden="true">{initial}</span>
                        <div>
                          <strong>{customer.name}</strong>
                          {customer.socialHandle && <small>{customer.socialHandle}</small>}
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="admin-customer-contact-cell">
                        {customer.email && <span>{customer.email}</span>}
                        {customer.phone && (
                          <div className="admin-order-phone-links">
                            <span>{customer.phone}</span>
                            {whatsAppHref && (
                              <a
                                href={whatsAppHref}
                                target="_blank"
                                rel="noreferrer"
                                className="admin-wa-chat-link"
                              >
                                <LuMessageCircle aria-hidden="true" />
                                <span>WA</span>
                              </a>
                            )}
                          </div>
                        )}
                        {customer.city && (
                          <small>
                            {customer.city}{customer.state ? `, ${customer.state}` : ""}
                          </small>
                        )}
                        {!customer.email && !customer.phone && !customer.city && (
                          <span>No contact info</span>
                        )}
                      </div>
                    </td>
                    <td>{formatShortDate(customer.joinedAt) || "Unknown"}</td>
                    <td>
                      <div className="admin-customer-orders-cell">
                        <span className={`admin-status ${customer.orderCount >= 2 ? "accent" : ""}`}>
                          {customer.orderCount}
                        </span>
                        {customer.orderCount >= 2 && <small>Repeat</small>}
                      </div>
                    </td>
                    <td>{customer.lastOrderAt ? formatShortDate(customer.lastOrderAt) : "—"}</td>
                    <td><strong>{currency.format(customer.totalSpent / 100)}</strong></td>
                    <td>
                      <button
                        type="button"
                        className="admin-btn-ghost-sm"
                        onClick={() => setSelectedCustomer(customer)}
                        aria-label={`Inspect ${customer.name}`}
                      >
                        View
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <CustomerInspectorDialog
        customer={selectedCustomer}
        onClose={() => setSelectedCustomer(null)}
      />
    </>
  );
}

export default UsersPage;
