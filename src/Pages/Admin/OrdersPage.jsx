import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  LuCheck,
  LuCopy,
  LuGlobe,
  LuInstagram,
  LuMessageCircle,
  LuPackageCheck,
  LuPhone,
  LuPlus,
  LuTruck,
} from "react-icons/lu";
import { useSearchParams } from "react-router-dom";
import CustomReferenceLink from "../../Components/CustomReferenceLink/CustomReferenceLink";
import { getSelectedAddOnList } from "../../utils/products";
import {
  formatOrderNumber,
  formatShortDate,
  getCountdownLabel,
  getOrderDueDate,
  getOrderPlacedAt,
  getOrderTrackingCarrier,
  getWorkingDaysRemaining,
  isMissingOrderNumberError,
  isMissingOrderTrackingDetailsError,
  normalizeOrderStatus,
  ORDER_STAGE_OPTIONS,
  ORDER_TRACKING_CARRIERS,
} from "../../utils/orders";
import { isTimeoutError, withRequestTimeout } from "../../utils/request";
import { useStoreSettings } from "../../utils/storeSettings";
import { supabase } from "../../utils/supabase";
import AddOrderModal from "./AddOrderModal";
import { PageHeader, SearchField } from "./AdminShared";
import { currency, isCancelledOrder } from "./adminUtils";
import {
  formatOrderSummaryForMessage,
  formatWhatsAppLink,
  getOrderSourceInfo,
  isMissingOrderSourceColumnsError,
  ORDER_CHANNELS,
} from "./orderUtils";

const getAdminOrderCardStateClass = (status) => {
  const normalizedStatus = normalizeOrderStatus(status);

  if (normalizedStatus === "cancelled" || normalizedStatus === "canceled") {
    return "is-cancelled";
  }

  if (
    normalizedStatus === "dispatched" ||
    normalizedStatus === "shipped" ||
    normalizedStatus === "ready_to_ship" ||
    normalizedStatus === "delivered"
  ) {
    return "is-dispatched";
  }

  return "";
};

const getAdminOrderStatusValue = (status) => (
  status === "ready_to_ship" || status === "shipped" ? "dispatched" : status || "paid"
);

const formatChoiceLabel = (value) => (
  String(value || "standard")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
);

const formatAddressLine = (address) => (
  [
    address?.address_line1,
    address?.address_line2,
    address?.city,
    address?.state,
    address?.pincode,
  ].filter(Boolean).join(", ")
);

const CHANNEL_ICON_MAP = {
  website: LuGlobe,
  whatsapp: LuMessageCircle,
  instagram: LuInstagram,
  other: LuPackageCheck,
};

function OrderTrackingForm({ order, isSaving, onSave }) {
  const remoteTrackingId = order.tracking_id || "";
  const remoteTrackingNotes = order.tracking_notes || "";
  const remoteTrackingCarrier = getOrderTrackingCarrier(order.tracking_carrier).value;

  const [draft, setDraft] = useState(() => ({
    trackingId: remoteTrackingId,
    trackingNotes: remoteTrackingNotes,
    trackingCarrier: remoteTrackingCarrier,
    dirty: false,
    savedNotice: false,
  }));

  const currentTrackingId = draft.dirty ? draft.trackingId : remoteTrackingId;
  const currentTrackingNotes = draft.dirty ? draft.trackingNotes : remoteTrackingNotes;
  const currentTrackingCarrier = draft.dirty ? draft.trackingCarrier : remoteTrackingCarrier;

  const updateField = (field, value) => {
    setDraft((current) => ({
      ...current,
      trackingId: current.dirty ? current.trackingId : remoteTrackingId,
      trackingNotes: current.dirty ? current.trackingNotes : remoteTrackingNotes,
      trackingCarrier: current.dirty ? current.trackingCarrier : remoteTrackingCarrier,
      [field]: value,
      dirty: true,
      savedNotice: false,
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const ok = await onSave(order.id, {
      trackingId: currentTrackingId,
      trackingNotes: currentTrackingNotes,
      trackingCarrier: currentTrackingCarrier,
    });

    if (ok) {
      setDraft({
        trackingId: currentTrackingId.trim(),
        trackingNotes: currentTrackingNotes.trim(),
        trackingCarrier: currentTrackingCarrier,
        dirty: false,
        savedNotice: true,
      });
    }
  };

  return (
    <form className="admin-tracking-form admin-order-tracking-compact" onSubmit={handleSubmit}>
      <div className="admin-tracking-row-2">
        <input
          name="trackingId"
          type="text"
          value={currentTrackingId}
          onChange={(event) => updateField("trackingId", event.target.value)}
          placeholder="Tracking ID"
          aria-label={`Order ${formatOrderNumber(order)} tracking ID`}
        />
        <select
          name="trackingCarrier"
          value={currentTrackingCarrier}
          onChange={(event) => updateField("trackingCarrier", event.target.value)}
          aria-label={`Order ${formatOrderNumber(order)} tracking carrier`}
        >
          {ORDER_TRACKING_CARRIERS.map((carrier) => (
            <option value={carrier.value} key={carrier.value}>{carrier.label}</option>
          ))}
        </select>
      </div>
      <textarea
        name="trackingNotes"
        value={currentTrackingNotes}
        onChange={(event) => updateField("trackingNotes", event.target.value)}
        placeholder="Delay notes or delivery updates"
        aria-label={`Order ${formatOrderNumber(order)} tracking notes`}
      />
      <div className="admin-tracking-actions">
        <button type="submit" disabled={isSaving}>
          <LuTruck aria-hidden="true" />
          <span>{isSaving ? "Saving..." : "Save tracking"}</span>
        </button>
        {draft.savedNotice && <span className="admin-tracking-saved">Saved</span>}
      </div>
    </form>
  );
}

function OrdersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [orderRows, setOrderRows] = useState([]);
  const [profilesById, setProfilesById] = useState({});
  const [query, setQuery] = useState("");
  const stageFilter = searchParams.get("stage") || "all";
  const channelFilter = searchParams.get("channel") || "all";
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [savingStatusId, setSavingStatusId] = useState("");
  const [savingTrackingId, setSavingTrackingId] = useState("");
  const [sortBy, setSortBy] = useState("timeline_desc");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [copiedOrderId, setCopiedOrderId] = useState("");
  const { customDispatchWorkingDays: dispatchDays } = useStoreSettings();

  const updateParamFilter = (key, value) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value === "all") {
        next.delete(key);
      } else {
        next.set(key, value);
      }
      return next;
    }, { replace: true });
  };

  const fetchOrders = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setError("");
    }

    try {
      const createOrdersRequest = ({
        includeOrderNumber,
        includeTrackingDetails,
        includeOrderSource,
      }) => supabase
        .from("orders")
        .select(`
          id,
          user_id,
          ${includeOrderNumber ? "order_number," : ""}
          ${includeOrderSource ? "order_source, social_handle, order_notes," : ""}
          total_amount,
          status,
          paid_at,
          tracking_id,
          ${includeTrackingDetails ? "tracking_notes, tracking_carrier," : ""}
          dispatched_at,
          selected_address_id,
          delivery_address,
          shipping_method,
          shipping_amount,
          has_insurance,
          insurance_amount,
          crafting_speed,
          crafting_speed_fee,
          customer_name,
          customer_email,
          customer_phone,
          created_at,
          order_items (
            id,
            quantity,
            price,
            products (
              id,
              name,
              category,
              categories
            ),
            product_variants (
              name,
              image_url,
              image_urls
            ),
            custom_uploads (
              id,
              image_url,
              whatsapp_number,
              customer_notes,
              base_text,
              base_fee,
              custom_text_type,
              product_box,
              selected_add_ons,
              status,
              notes
            )
          )
        `)
        .neq("status", "pending")
        .order("created_at", { ascending: false });

      let includeOrderNumber = true;
      let includeTrackingDetails = true;
      let includeOrderSource = true;
      let ordersResult = null;

      for (let attempt = 0; attempt < 4; attempt += 1) {
        ordersResult = await withRequestTimeout(createOrdersRequest({
          includeOrderNumber,
          includeTrackingDetails,
          includeOrderSource,
        }));

        if (!ordersResult.error) break;

        if (includeOrderNumber && isMissingOrderNumberError(ordersResult.error)) {
          includeOrderNumber = false;
          continue;
        }

        if (includeTrackingDetails && isMissingOrderTrackingDetailsError(ordersResult.error)) {
          includeTrackingDetails = false;
          continue;
        }

        if (includeOrderSource && isMissingOrderSourceColumnsError(ordersResult.error)) {
          includeOrderSource = false;
          continue;
        }

        break;
      }

      const { data, error: ordersError } = ordersResult;

      if (ordersError) throw ordersError;

      const fetchedOrders = data || [];
      setOrderRows(fetchedOrders);

      const userIds = [...new Set(fetchedOrders.map((order) => order.user_id).filter(Boolean))];

      if (userIds.length === 0) {
        setProfilesById({});
        return;
      }

      const { data: profiles, error: profilesError } = await withRequestTimeout(supabase
        .from("profiles")
        .select("id, first_name, last_name, email, phone")
        .in("id", userIds));

      if (profilesError) throw profilesError;

      setProfilesById(
        (profiles || []).reduce((map, profile) => ({
          ...map,
          [profile.id]: profile,
        }), {}),
      );
    } catch (fetchError) {
      console.error("Admin orders error:", fetchError);
      if (!silent) {
        setError(
          isTimeoutError(fetchError)
            ? "Orders are taking too long to load. Please refresh in a moment."
            : "We could not load orders right now.",
        );
        setOrderRows([]);
        setProfilesById({});
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    const channel = supabase
      .channel("admin-orders")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "orders",
        },
        (payload) => {
          const nextStatus = String(payload?.new?.status || "").toLowerCase();
          const prevStatus = String(payload?.old?.status || "").toLowerCase();
          if (nextStatus === "pending" && (!prevStatus || prevStatus === "pending")) {
            return;
          }
          fetchOrders({ silent: true });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "order_items",
        },
        () => {
          fetchOrders({ silent: true });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "custom_uploads",
        },
        () => {
          fetchOrders({ silent: true });
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchOrders]);

  const updateOrderStatus = async (orderId, status) => {
    setSavingStatusId(orderId);
    setError("");

    try {
      const currentOrder = orderRows.find((order) => order.id === orderId);
      const payload = { status };

      if (status === "dispatched" && !currentOrder?.dispatched_at) {
        payload.dispatched_at = new Date().toISOString();
      }

      const { error: updateError } = await supabase
        .from("orders")
        .update(payload)
        .eq("id", orderId);

      if (updateError) throw updateError;

      if (status === "cancelled") {
        const { error: stockError } = await supabase.rpc("restore_order_stock", {
          target_order_id: orderId,
        });

        if (stockError) {
          await supabase
            .from("orders")
            .update({ status: currentOrder?.status || "paid" })
            .eq("id", orderId);
          throw stockError;
        }
      } else if (currentOrder?.status === "cancelled") {
        const { error: stockError } = await supabase.rpc("deduct_order_stock", {
          target_order_id: orderId,
        });

        if (stockError) {
          await supabase
            .from("orders")
            .update({ status: currentOrder?.status || "cancelled" })
            .eq("id", orderId);
          throw stockError;
        }
      }

      setOrderRows((current) => current.map((order) => (
        order.id === orderId
          ? {
            ...order,
            ...payload,
            inventory_deducted_at: status === "cancelled"
              ? null
              : currentOrder?.status === "cancelled"
                ? new Date().toISOString()
                : order.inventory_deducted_at,
          }
          : order
      )));
    } catch (updateErr) {
      console.error("Order status update error:", updateErr);
      setError("We could not update that order stage.");
    } finally {
      setSavingStatusId("");
    }
  };

  const updateOrderTracking = async (orderId, trackingDetails) => {
    setSavingTrackingId(orderId);
    setError("");

    try {
      const payload = {
        tracking_id: trackingDetails.trackingId.trim() || null,
        tracking_notes: trackingDetails.trackingNotes.trim() || null,
        tracking_carrier: getOrderTrackingCarrier(trackingDetails.trackingCarrier).value,
      };

      const { error: updateError } = await supabase
        .from("orders")
        .update(payload)
        .eq("id", orderId);

      if (updateError) throw updateError;

      setOrderRows((current) => current.map((order) => (
        order.id === orderId ? { ...order, ...payload } : order
      )));
      return true;
    } catch (trackErr) {
      console.error("Order tracking update error:", trackErr);
      setError("We could not update those tracking details.");
      return false;
    } finally {
      setSavingTrackingId("");
    }
  };

  const getCustomer = useCallback((order) => {
    const sourceInfo = getOrderSourceInfo(order);
    const profile = sourceInfo.isGuestOrder ? {} : (profilesById[order.user_id] || {});
    const name = [profile.first_name, profile.last_name].filter(Boolean).join(" ");

    return {
      name: order.customer_name || name || "Customer name missing",
      email: order.customer_email || profile.email || "",
      phone: order.customer_phone || profile.phone || order.delivery_address?.phone || "",
    };
  }, [profilesById]);

  const orderSummary = useMemo(() => {
    let activeCount = 0;
    let overdueCount = 0;
    let dispatchedCount = 0;
    let socialCount = 0;

    for (const order of orderRows) {
      const status = getAdminOrderStatusValue(order.status);
      const source = getOrderSourceInfo(order).value;

      if (source === "whatsapp" || source === "instagram") {
        socialCount += 1;
      }

      if (status === "dispatched" || status === "delivered") {
        dispatchedCount += 1;
      } else if (!isCancelledOrder(status)) {
        activeCount += 1;
        if (getWorkingDaysRemaining(order, new Date(), dispatchDays) === 0) {
          overdueCount += 1;
        }
      }
    }

    return {
      activeCount,
      overdueCount,
      dispatchedCount,
      socialCount,
    };
  }, [dispatchDays, orderRows]);

  const filteredOrders = useMemo(() => {
    const searchTerm = query.trim().toLowerCase();

    return orderRows.filter((order) => {
      if (stageFilter !== "all" && getAdminOrderStatusValue(order.status) !== stageFilter) {
        return false;
      }

      const sourceInfo = getOrderSourceInfo(order);
      if (channelFilter !== "all" && sourceInfo.value !== channelFilter) {
        return false;
      }

      if (!searchTerm) return true;

      const customer = getCustomer(order);
      const itemsText = (order.order_items || []).map((item) => {
        const customUpload = item.custom_uploads?.[0] || {};
        const addOnsText = getSelectedAddOnList(customUpload)
          .map((addon) => `${addon.label} ${addon.text || ""}`)
          .join(" ");

        return [
          item.products?.name,
          item.product_variants?.name,
          customUpload.base_text,
          customUpload.customer_notes,
          addOnsText,
        ].filter(Boolean).join(" ");
      }).join(" ");

      return [
        order.id,
        formatOrderNumber(order),
        customer.name,
        customer.email,
        customer.phone,
        sourceInfo.label,
        sourceInfo.handle,
        sourceInfo.notes,
        order.status,
        order.tracking_id,
        order.tracking_notes,
        getOrderTrackingCarrier(order.tracking_carrier).label,
        order.delivery_address?.full_name,
        order.delivery_address?.phone,
        formatAddressLine(order.delivery_address),
        order.has_insurance ? "armor guarantee" : "no armor",
        order.shipping_method,
        order.crafting_speed,
        itemsText,
      ].filter(Boolean).join(" ").toLowerCase().includes(searchTerm);
    });
  }, [channelFilter, getCustomer, orderRows, query, stageFilter]);

  const sortedOrders = useMemo(() => {
    return [...filteredOrders].sort((firstOrder, secondOrder) => {
      if (sortBy === "amount_desc") {
        return (secondOrder.total_amount || 0) - (firstOrder.total_amount || 0);
      }

      if (sortBy === "placed_desc") {
        const firstPlaced = new Date(getOrderPlacedAt(firstOrder) || 0).getTime();
        const secondPlaced = new Date(getOrderPlacedAt(secondOrder) || 0).getTime();
        return secondPlaced - firstPlaced;
      }

      const direction = sortBy === "timeline_asc" ? 1 : -1;
      const firstTime = getOrderDueDate(firstOrder, dispatchDays)?.getTime() || 0;
      const secondTime = getOrderDueDate(secondOrder, dispatchDays)?.getTime() || 0;

      if (firstTime === secondTime) {
        return String(firstOrder.id).localeCompare(String(secondOrder.id)) * direction;
      }

      return (firstTime - secondTime) * direction;
    });
  }, [dispatchDays, filteredOrders, sortBy]);

  const filteredRevenuePaise = useMemo(() => (
    sortedOrders
      .filter((order) => !isCancelledOrder(order.status))
      .reduce((sum, order) => sum + (order.total_amount || 0), 0)
  ), [sortedOrders]);

  const handleCopySummary = async (order, customer) => {
    const summaryText = formatOrderSummaryForMessage({
      order,
      customer,
      currencyFormatter: currency,
    });

    try {
      await navigator.clipboard.writeText(summaryText);
      setCopiedOrderId(order.id);
      window.setTimeout(() => {
        setCopiedOrderId((current) => (current === order.id ? "" : current));
      }, 1800);
    } catch {
      // Clipboard unavailable.
    }
  };

  return (
    <>
      <PageHeader
        eyebrow={`${orderRows.length} order${orderRows.length === 1 ? "" : "s"} · ${orderSummary.overdueCount} due today/overdue`}
        title="Orders"
        description="Manage workshop production, courier tracking, and orders placed on Website, WhatsApp, or Instagram."
        action={
          <div className="admin-header-controls">
            <SearchField
              placeholder="Search #order, @handle, name..."
              value={query}
              onChange={setQuery}
              label="Search orders"
            />
            <button
              type="button"
              className="admin-add-product"
              onClick={() => setIsAddModalOpen(true)}
            >
              <LuPlus aria-hidden="true" />
              <span>Add Order</span>
            </button>
          </div>
        }
      />

      {!loading && !error && (
        <div className="admin-mini-summary-row">
          <div className="admin-mini-stat">
            <span>Active in Studio</span>
            <strong>{orderSummary.activeCount}</strong>
          </div>
          <div className="admin-mini-stat">
            <span>Filtered Value</span>
            <strong>{currency.format(filteredRevenuePaise / 100)}</strong>
          </div>
          <div className="admin-mini-stat">
            <span>Dispatched / Delivered</span>
            <strong>{orderSummary.dispatchedCount}</strong>
          </div>
          <div className="admin-mini-stat">
            <span>WhatsApp &amp; IG Orders</span>
            <strong>{orderSummary.socialCount}</strong>
          </div>
        </div>
      )}

      {!loading && !error && orderRows.length > 0 && (
        <div className="admin-orders-toolbar">
          <div className="admin-filter-strip" role="group" aria-label="Filter orders by channel">
            <button
              type="button"
              className={`admin-filter-pill ${channelFilter === "all" ? "is-active" : ""}`}
              aria-pressed={channelFilter === "all"}
              onClick={() => updateParamFilter("channel", "all")}
            >
              <span>All Channels</span>
              <strong>{orderRows.length}</strong>
            </button>
            {ORDER_CHANNELS.map((channel) => {
              const Icon = CHANNEL_ICON_MAP[channel.value] || LuGlobe;
              const count = orderRows.filter((o) => getOrderSourceInfo(o).value === channel.value).length;
              return (
                <button
                  key={channel.value}
                  type="button"
                  className={`admin-filter-pill ${channelFilter === channel.value ? "is-active" : ""}`}
                  aria-pressed={channelFilter === channel.value}
                  onClick={() => updateParamFilter("channel", channel.value)}
                >
                  <Icon aria-hidden="true" />
                  <span>{channel.label}</span>
                  <strong>{count}</strong>
                </button>
              );
            })}
          </div>

          <div className="admin-filter-strip" role="group" aria-label="Filter orders by stage">
            <button
              type="button"
              className={`admin-filter-pill ${stageFilter === "all" ? "is-active" : ""}`}
              aria-pressed={stageFilter === "all"}
              onClick={() => updateParamFilter("stage", "all")}
            >
              <span>All Stages</span>
              <strong>{orderRows.length}</strong>
            </button>
            {ORDER_STAGE_OPTIONS.map((stage) => {
              const count = orderRows.filter((o) => getAdminOrderStatusValue(o.status) === stage.value).length;
              return (
                <button
                  key={stage.value}
                  type="button"
                  className={`admin-filter-pill ${stageFilter === stage.value ? "is-active" : ""}`}
                  aria-pressed={stageFilter === stage.value}
                  onClick={() => updateParamFilter("stage", stage.value)}
                >
                  <span>{stage.label}</span>
                  <strong>{count}</strong>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {loading && <p className="admin-status-message">Loading orders...</p>}
      {!loading && error && <p className="admin-status-message text-error">{error}</p>}
      {!loading && !error && sortedOrders.length === 0 && (
        <div className="admin-empty-analytics">
          <LuPackageCheck aria-hidden="true" />
          <h2>No orders match the current filters</h2>
          <p>Try clearing a stage or channel filter, or log a new WhatsApp or Instagram order.</p>
          <button
            type="button"
            className="admin-add-product"
            onClick={() => setIsAddModalOpen(true)}
          >
            <LuPlus aria-hidden="true" />
            <span>Add WhatsApp / IG Order</span>
          </button>
        </div>
      )}

      {!loading && !error && sortedOrders.length > 0 && (
        <>
          <div className="admin-order-controls">
            <span className="admin-order-count-note">
              Showing {sortedOrders.length} of {orderRows.length} orders
            </span>
            <label className="admin-sort-control">
              <span>Sort by</span>
              <select
                value={sortBy}
                onChange={(event) => setSortBy(event.target.value)}
                aria-label="Sort orders"
              >
                <option value="timeline_desc">Due date (latest)</option>
                <option value="timeline_asc">Due date (earliest)</option>
                <option value="placed_desc">Newest placed</option>
                <option value="amount_desc">Highest total</option>
              </select>
            </label>
          </div>

          <div className="admin-orders-list">
            {sortedOrders.map((order) => {
              const customer = getCustomer(order);
              const address = order.delivery_address || {};
              const sourceInfo = getOrderSourceInfo(order);
              const ChannelIcon = CHANNEL_ICON_MAP[sourceInfo.value] || LuGlobe;
              const whatsAppHref = formatWhatsAppLink(customer.phone);
              const isOverdue =
                !isCancelledOrder(order.status) &&
                getAdminOrderStatusValue(order.status) !== "dispatched" &&
                getAdminOrderStatusValue(order.status) !== "delivered" &&
                getWorkingDaysRemaining(order, new Date(), dispatchDays) === 0;
              const itemCount = (order.order_items || []).reduce(
                (count, item) => count + (item.quantity || 0),
                0,
              );

              return (
                <article
                  key={order.id}
                  className={`admin-order-card ${getAdminOrderCardStateClass(order.status)}`}
                >
                  <header className="admin-order-card-head">
                    <div className="admin-order-card-badges">
                      <span className="admin-order-num-pill">#{formatOrderNumber(order)}</span>
                      <span className={`admin-channel-badge channel-${sourceInfo.value}`}>
                        <ChannelIcon aria-hidden="true" />
                        <span>{sourceInfo.label}</span>
                        {sourceInfo.handle && <em>· {sourceInfo.handle}</em>}
                      </span>
                      {order.crafting_speed === "priority" && (
                        <span className="admin-tag-chip is-priority">Priority Craft</span>
                      )}
                      {order.shipping_method === "priority" && (
                        <span className="admin-tag-chip is-priority">Priority Ship</span>
                      )}
                      {order.has_insurance && (
                        <span className="admin-tag-chip is-armor">Armor</span>
                      )}
                    </div>

                    <div className="admin-order-card-meta">
                      <span className={`admin-sla-pill ${isOverdue ? "is-overdue" : ""}`}>
                        {getCountdownLabel(order, dispatchDays)}
                      </span>
                      <span className="admin-order-date-pill">
                        {formatShortDate(order.paid_at || order.created_at)}
                      </span>
                      <button
                        type="button"
                        className="admin-copy-summary-btn"
                        onClick={() => handleCopySummary(order, customer)}
                        aria-label={`Copy summary for order ${formatOrderNumber(order)}`}
                      >
                        {copiedOrderId === order.id ? <LuCheck aria-hidden="true" /> : <LuCopy aria-hidden="true" />}
                        <span>{copiedOrderId === order.id ? "Copied" : "Copy DM"}</span>
                      </button>
                      <strong className="admin-order-card-total">
                        {currency.format((order.total_amount || 0) / 100)}
                      </strong>
                    </div>
                  </header>

                  <div className="admin-order-card-body">
                    {/* Column 1: Customer & Shipping */}
                    <div className="admin-order-col">
                      <h3>Customer &amp; Delivery</h3>
                      <div className="admin-order-contact">
                        <strong>{customer.name}</strong>
                        {customer.email && <span>{customer.email}</span>}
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
                                <span>Chat</span>
                              </a>
                            )}
                          </div>
                        )}
                      </div>

                      <p className="admin-order-address-text">
                        {formatAddressLine(address) || "No shipping address saved"}
                      </p>

                      {address.delivery_notes && (
                        <p className="admin-order-note-line">
                          Delivery note: {address.delivery_notes}
                        </p>
                      )}

                      {sourceInfo.notes && (
                        <p className="admin-order-note-line">
                          Order note: {sourceInfo.notes}
                        </p>
                      )}

                      <div className="admin-order-fee-summary">
                        <span>
                          Shipping: {formatChoiceLabel(order.shipping_method)}
                          {order.shipping_amount ? ` (${currency.format(order.shipping_amount / 100)})` : " (Free)"}
                        </span>
                        <span>
                          Armor: {order.has_insurance ? currency.format((order.insurance_amount || 0) / 100) : "No"}
                        </span>
                        <span>
                          Craft: {formatChoiceLabel(order.crafting_speed)}
                          {order.crafting_speed_fee ? ` (${currency.format(order.crafting_speed_fee / 100)})` : ""}
                        </span>
                      </div>
                    </div>

                    {/* Column 2: Items & Personalization */}
                    <div className="admin-order-col">
                      <h3>Items ({itemCount})</h3>
                      <div className="admin-order-items-stack">
                        {(order.order_items || []).map((item) => {
                          const product = item.products || {};
                          const variant = item.product_variants || {};
                          const customUpload = item.custom_uploads?.[0];
                          const selectedAddOns = getSelectedAddOnList(customUpload);

                          return (
                            <div className="admin-order-item-detail" key={item.id}>
                              <div className="admin-order-item-top">
                                <span>
                                  {item.quantity || 1} &times; {product.name || "Puchi Puchi item"}
                                  {variant.name ? ` — ${variant.name}` : ""}
                                </span>
                                {item.price > 0 && (
                                  <strong>{currency.format((item.price * (item.quantity || 1)) / 100)}</strong>
                                )}
                              </div>

                              {selectedAddOns.map((addon, idx) => (
                                <Fragment key={`${addon.id || addon.label}-${idx}`}>
                                  <em>
                                    {addon.label}
                                    {addon.text ? `: ${addon.text}` : ""}
                                    {addon.price > 0 ? ` (+${currency.format(addon.price / 100)})` : " (Free)"}
                                  </em>
                                  {addon.image_url && (
                                    <CustomReferenceLink
                                      value={addon.image_url}
                                      label={`View photo (${addon.label})`}
                                    />
                                  )}
                                </Fragment>
                              ))}

                              {customUpload?.image_url && (
                                <CustomReferenceLink
                                  value={customUpload.image_url}
                                  label="View custom pic"
                                />
                              )}

                              {customUpload?.whatsapp_number && (
                                <em>WhatsApp preview: {customUpload.whatsapp_number}</em>
                              )}

                              {customUpload?.customer_notes && (
                                <em>Customer note: {customUpload.customer_notes}</em>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Column 3: Stage & Tracking */}
                    <div className="admin-order-col">
                      <h3>Workshop Stage &amp; Tracking</h3>
                      <label className="admin-order-stage-field">
                        <span>Production stage</span>
                        <select
                          value={getAdminOrderStatusValue(order.status)}
                          onChange={(event) => updateOrderStatus(order.id, event.target.value)}
                          disabled={savingStatusId === order.id}
                        >
                          {ORDER_STAGE_OPTIONS.map((stage) => (
                            <option value={stage.value} key={stage.value}>{stage.label}</option>
                          ))}
                        </select>
                      </label>

                      <OrderTrackingForm
                        order={order}
                        isSaving={savingTrackingId === order.id}
                        onSave={updateOrderTracking}
                      />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      <AddOrderModal
        open={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onCreated={fetchOrders}
      />
    </>
  );
}

export default OrdersPage;
