import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { GIFT_BOX_FEE } from "../../utils/cart";
import {
  formatOrderNumber,
  formatShortDate,
  getCountdownLabel,
  getOrderDueDate,
  getOrderTrackingCarrier,
  isMissingOrderNumberError,
  isMissingOrderTrackingDetailsError,
  normalizeOrderStatus,
  ORDER_STAGE_OPTIONS,
  ORDER_TRACKING_CARRIERS,
} from "../../utils/orders";
import { isTimeoutError, withRequestTimeout } from "../../utils/request";
import CustomReferenceLink from "../../Components/CustomReferenceLink/CustomReferenceLink";
import { supabase } from "../../utils/supabase";
import { PageHeader, SearchField } from "./AdminShared";
import { currency } from "./adminUtils";

const getAdminOrderRowClassName = (status) => {
  const normalizedStatus = normalizeOrderStatus(status);

  if (normalizedStatus === "cancelled" || normalizedStatus === "canceled") {
    return "admin-order-row-cancelled";
  }

  if (
    normalizedStatus === "dispatched" ||
    normalizedStatus === "shipped" ||
    normalizedStatus === "ready_to_ship"
  ) {
    return "admin-order-row-dispatched";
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
    <form className="admin-tracking-form" onSubmit={handleSubmit}>
      <input
        name="trackingId"
        type="text"
        value={currentTrackingId}
        onChange={(event) => updateField("trackingId", event.target.value)}
        placeholder="Tracking ID"
        aria-label={`${order.id} tracking ID`}
      />
      <textarea
        name="trackingNotes"
        value={currentTrackingNotes}
        onChange={(event) => updateField("trackingNotes", event.target.value)}
        placeholder="Delay notes or delivery updates"
        aria-label={`${order.id} tracking notes`}
      />
      <select
        name="trackingCarrier"
        value={currentTrackingCarrier}
        onChange={(event) => updateField("trackingCarrier", event.target.value)}
        aria-label={`${order.id} tracking carrier`}
      >
        {ORDER_TRACKING_CARRIERS.map((carrier) => (
          <option value={carrier.value} key={carrier.value}>{carrier.label}</option>
        ))}
      </select>
      <div className="admin-tracking-actions">
        <button type="submit" disabled={isSaving}>
          {isSaving ? "Saving..." : "Save"}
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [savingStatusId, setSavingStatusId] = useState("");
  const [savingTrackingId, setSavingTrackingId] = useState("");
  const [timelineSort, setTimelineSort] = useState("desc");

  const handleStageFilterChange = (nextStage) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (nextStage === "all") {
        next.delete("stage");
      } else {
        next.set("stage", nextStage);
      }
      return next;
    }, { replace: true });
  };

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const createOrdersRequest = ({ includeOrderNumber, includeTrackingDetails }) => supabase
        .from("orders")
        .select(`
          id,
          user_id,
          ${includeOrderNumber ? "order_number," : ""}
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
              base_text,
              base_fee,
              custom_text_type,
              product_box,
              status,
              notes
            )
          )
        `)
        .neq("status", "pending")
        .order("created_at", { ascending: false });

      let includeOrderNumber = true;
      let includeTrackingDetails = true;
      let ordersResult = null;

      for (let attempt = 0; attempt < 3; attempt += 1) {
        ordersResult = await withRequestTimeout(createOrdersRequest({
          includeOrderNumber,
          includeTrackingDetails,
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
    } catch (error) {
      console.error("Admin orders error:", error);
      setError(
        isTimeoutError(error)
          ? "Orders are taking too long to load. Please refresh in a moment."
          : "We could not load orders right now.",
      );
      setOrderRows([]);
      setProfilesById({});
    } finally {
      setLoading(false);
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
        () => {
          fetchOrders();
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
          fetchOrders();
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
          fetchOrders();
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

        if (stockError) throw stockError;
      } else if (currentOrder?.status === "cancelled") {
        const { error: stockError } = await supabase.rpc("deduct_order_stock", {
          target_order_id: orderId,
        });

        if (stockError) throw stockError;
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
    } catch (error) {
      console.error("Order status update error:", error);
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
    } catch (error) {
      console.error("Order tracking update error:", error);
      setError("We could not update those tracking details.");
      return false;
    } finally {
      setSavingTrackingId("");
    }
  };

  const getCustomer = useCallback((order) => {
    const profile = profilesById[order.user_id] || {};
    const name = [profile.first_name, profile.last_name].filter(Boolean).join(" ");

    return {
      name: order.customer_name || name || "Customer name missing",
      email: order.customer_email || profile.email || "Email missing",
      phone: order.customer_phone || profile.phone || "Phone missing",
    };
  }, [profilesById]);

  const filteredOrders = useMemo(() => {
    const searchTerm = query.trim().toLowerCase();

    return orderRows.filter((order) => {
      if (stageFilter !== "all" && getAdminOrderStatusValue(order.status) !== stageFilter) {
        return false;
      }

      if (!searchTerm) return true;

      const customer = getCustomer(order);
      const itemsText = (order.order_items || []).map((item) => {
        const customUpload = item.custom_uploads?.[0] || {};

        return [
          item.products?.name,
          item.product_variants?.name,
          customUpload.base_text,
        ].filter(Boolean).join(" ");
      }).join(" ");

      return [
        order.id,
        formatOrderNumber(order),
        customer.name,
        customer.email,
        customer.phone,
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
  }, [getCustomer, orderRows, query, stageFilter]);

  const sortedOrders = useMemo(() => {
    const direction = timelineSort === "asc" ? 1 : -1;

    return [...filteredOrders].sort((firstOrder, secondOrder) => {
      const firstTime = getOrderDueDate(firstOrder)?.getTime() || 0;
      const secondTime = getOrderDueDate(secondOrder)?.getTime() || 0;

      if (firstTime === secondTime) {
        return String(firstOrder.id).localeCompare(String(secondOrder.id)) * direction;
      }

      return (firstTime - secondTime) * direction;
    });
  }, [filteredOrders, timelineSort]);

  return (
    <>
      <PageHeader
        eyebrow={`${orderRows.length} non-pending order${orderRows.length === 1 ? "" : "s"}`}
        title="Orders"
        description="Manage all customer orders, tracking details, and workshop production stages."
        action={<SearchField placeholder="Search orders, names, tracking..." value={query} onChange={setQuery} />}
      />

      {!loading && !error && orderRows.length > 0 && (
        <div className="admin-filter-strip" role="group" aria-label="Filter orders by stage">
          <button
            type="button"
            className={`admin-filter-pill ${stageFilter === "all" ? "is-active" : ""}`}
            aria-pressed={stageFilter === "all"}
            onClick={() => handleStageFilterChange("all")}
          >
            <span>All</span>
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
                onClick={() => handleStageFilterChange(stage.value)}
              >
                <span>{stage.label}</span>
                <strong>{count}</strong>
              </button>
            );
          })}
        </div>
      )}

      {loading && <p className="admin-status-message">Loading orders...</p>}
      {!loading && error && <p className="admin-status-message text-error">{error}</p>}
      {!loading && !error && filteredOrders.length === 0 && (
        <p className="admin-status-message">No orders match the current filter.</p>
      )}

      {!loading && !error && filteredOrders.length > 0 && (
        <>
          <div className="admin-order-controls">
            <span className="admin-order-count-note">
              Showing {sortedOrders.length} of {orderRows.length} orders
            </span>
            <label className="admin-sort-control">
              <span>Sort timeline</span>
              <select
                value={timelineSort}
                onChange={(event) => setTimelineSort(event.target.value)}
                aria-label="Sort orders by production timeline"
              >
                <option value="desc">Descending</option>
                <option value="asc">Ascending</option>
              </select>
            </label>
          </div>

          <div className="admin-table-card" tabIndex={0} role="region" aria-label="Customer orders table">
            <table>
              <caption className="visually-hidden">Customer orders and production tracking</caption>
              <thead>
                <tr>
                  <th scope="col">Order ID</th>
                  <th scope="col">Delivery Address</th>
                  <th scope="col">Items</th>
                  <th scope="col">Total</th>
                  <th scope="col">Date</th>
                  <th scope="col">Timeline</th>
                  <th scope="col">Status</th>
                  <th scope="col">Tracking</th>
                </tr>
              </thead>
              <tbody>
                {sortedOrders.map((order) => {
                  const customer = getCustomer(order);
                  const address = order.delivery_address || {};
                  const itemCount = (order.order_items || []).reduce(
                    (count, item) => count + (item.quantity || 0),
                    0,
                  );

                  return (
                    <tr key={order.id} className={getAdminOrderRowClassName(order.status)}>
                      <td>#{formatOrderNumber(order)}</td>
                      <td>
                        <div className="admin-order-items">
                          <div className="admin-order-contact">
                            <strong>{customer.name}</strong>
                            <span>{customer.email}</span>
                          </div>
                          <strong>{formatAddressLine(address) || "Address not saved"}</strong>
                          {address.phone && <span>{address.phone}</span>}
                          <em>
                            Shipping: {formatChoiceLabel(order.shipping_method)}
                            {order.shipping_amount ? ` (${currency.format(order.shipping_amount / 100)})` : ""}
                          </em>
                          <em>
                            Armor: {order.has_insurance ? `Added (${currency.format((order.insurance_amount || 0) / 100)})` : "Not added"}
                          </em>
                          <em>
                            Crafting: {formatChoiceLabel(order.crafting_speed)}
                            {order.crafting_speed_fee ? ` (${currency.format(order.crafting_speed_fee / 100)})` : ""}
                          </em>
                          {address.delivery_notes && <span>Note: {address.delivery_notes}</span>}
                        </div>
                      </td>
                      <td>
                        <div className="admin-order-items">
                          <strong>{itemCount} item{itemCount === 1 ? "" : "s"}</strong>
                          {(order.order_items || []).map((item) => {
                            const product = item.products || {};
                            const variant = item.product_variants || {};
                            const customUpload = item.custom_uploads?.[0];
                            const customTextFee = customUpload
                              ? customUpload.base_fee - (customUpload.product_box ? GIFT_BOX_FEE : 0)
                              : 0;

                            return (
                              <div className="admin-order-item-detail" key={item.id}>
                                <span>
                                  {item.quantity || 1} x {product.name || "Puchi Puchi item"}
                                  {variant.name ? ` - ${variant.name}` : ""}
                                </span>
                                {customUpload?.base_text && (
                                  <em>
                                    {customUpload.custom_text_type === "name_plate" ? "Name plate" : "Name"}: {customUpload.base_text}
                                    {customTextFee ? ` (+${currency.format(customTextFee / 100)})` : ""}
                                  </em>
                                )}
                                {customUpload?.product_box && (
                                  <em>Product box (+{currency.format(GIFT_BOX_FEE / 100)})</em>
                                )}
                                {customUpload?.image_url && (
                                  <CustomReferenceLink
                                    value={customUpload.image_url}
                                    label="View custom pic"
                                  />
                                )}
                                {customUpload?.whatsapp_number && (
                                  <em>WhatsApp preview: {customUpload.whatsapp_number}</em>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </td>
                      <td>{currency.format((order.total_amount || 0) / 100)}</td>
                      <td>{formatShortDate(order.paid_at || order.created_at)}</td>
                      <td>
                        <span className="admin-order-countdown">
                          {getCountdownLabel(order)}
                        </span>
                      </td>
                      <td className="admin-order-stage-cell">
                        <select
                          value={getAdminOrderStatusValue(order.status)}
                          onChange={(event) => updateOrderStatus(order.id, event.target.value)}
                          aria-label={`${order.id} stage`}
                          disabled={savingStatusId === order.id}
                        >
                          {ORDER_STAGE_OPTIONS.map((stage) => (
                            <option value={stage.value} key={stage.value}>{stage.label}</option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <OrderTrackingForm
                          order={order}
                          isSaving={savingTrackingId === order.id}
                          onSave={updateOrderTracking}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

export default OrdersPage;
