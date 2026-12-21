import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  LuBox,
  LuCircleCheck,
  LuHeart,
  LuLogOut,
  LuMapPin,
  LuPackageCheck,
  LuPalette,
  LuPenLine,
  LuPlus,
  LuPrinter,
  LuSettings,
  LuSparkles,
  LuTrash2,
  LuTruck,
  LuUser,
  LuWandSparkles,
} from "react-icons/lu";
import { NavLink, useNavigate, useSearchParams } from "react-router-dom";
import SeoHead from "../../Components/SeoHead/SeoHead";
import { formatCartPrice, parseCartListField } from "../../utils/cart";
import { getLowestVariantPrice, getSelectedAddOnList, PRODUCT_PLACEHOLDER_IMAGE } from "../../utils/products";
import {
  formatOrderStatus,
  formatOrderNumber,
  formatShortDate,
  getCountdownLabel,
  getOrderStageIndex,
  getOrderTrackingCarrier,
  isMissingOrderNumberError,
  isMissingOrderTrackingDetailsError,
  ORDER_STAGE_OPTIONS,
} from "../../utils/orders";
import { isTimeoutError, withRequestTimeout } from "../../utils/request";
import CustomReferenceLink from "../../Components/CustomReferenceLink/CustomReferenceLink";
import { useStoreSettings } from "../../utils/storeSettings";
import { supabase } from "../../utils/supabase";
import { fetchWishlistProducts, toggleWishlistProduct, WISHLIST_UPDATED_EVENT } from "../../utils/wishlist";
import "./profile.css";

const ORDER_STEPS = [
  { ...ORDER_STAGE_OPTIONS[0], icon: LuCircleCheck },
  { ...ORDER_STAGE_OPTIONS[1], icon: LuWandSparkles },
  { ...ORDER_STAGE_OPTIONS[2], icon: LuPrinter },
  { ...ORDER_STAGE_OPTIONS[3], icon: LuSparkles },
  { ...ORDER_STAGE_OPTIONS[4], icon: LuPalette },
  { ...ORDER_STAGE_OPTIONS[5], icon: LuPackageCheck },
  { ...ORDER_STAGE_OPTIONS[6], icon: LuTruck },
  { ...ORDER_STAGE_OPTIONS[7], icon: LuCircleCheck },
];

const PROFILE_TABS = [
  { key: "orders", label: "My Orders", icon: LuBox },
  { key: "wishlist", label: "Wishlist", icon: LuHeart },
  { key: "addresses", label: "Addresses", icon: LuMapPin },
  { key: "settings", label: "Settings", icon: LuSettings },
];

const createBlankAddressForm = () => ({
  id: "",
  label: "",
  full_name: "",
  phone: "",
  address_line1: "",
  address_line2: "",
  city: "",
  state: "",
  pincode: "",
  country: "India",
  delivery_notes: "",
  is_default: false,
});

function OrderProgress({ order }) {
  const stageIndex = getOrderStageIndex(order.status);
  const status = String(order.status || "paid").toLowerCase();
  const isDelivered = status === "delivered";
  const isCancelled = status === "cancelled" || status === "canceled";

  return (
    <div className="profile-order-progress" aria-label="Order production progress">
      <div className="profile-progress-line" />
      {ORDER_STEPS.map((step, index) => {
        const Icon = step.icon;
        const isDone = !isCancelled && index <= stageIndex;

        return (
          <div className="profile-progress-step" key={step.value}>
            <span className={isDone ? "complete" : ""}>
              <Icon />
            </span>
            <small>{step.label}</small>
          </div>
        );
      })}
      <p className={isDelivered ? "profile-delivered" : "profile-current-stage"}>
        {isDelivered ? "Delivered successfully" : formatOrderStatus(order.status)}
      </p>
    </div>
  );
}

function OrderTimelineMeta({ order, dispatchWorkingDays }) {
  const trackingCarrier = getOrderTrackingCarrier(order.tracking_carrier);
  const trackingNotes = String(order.tracking_notes || "").trim();

  return (
    <div className="profile-order-timeline-meta">
      <span>{getCountdownLabel(order, dispatchWorkingDays)}</span>
      {order.tracking_id && (
        <>
          <span>
            Tracking ID: <strong>{order.tracking_id}</strong>
          </span>
          <p className="profile-tracking-note">
            Sent via {trackingCarrier.label}. Track it at{" "}
            <a href={trackingCarrier.trackingUrl} target="_blank" rel="noopener noreferrer">
              {trackingCarrier.displayUrl}
            </a>
            . Tracking can take up to 24 hours to become active.
          </p>
        </>
      )}
      {trackingNotes && (
        <div className="profile-order-update">
          <strong>Puchi update</strong>
          <p>{trackingNotes}</p>
        </div>
      )}
      {order.dispatched_at && (
        <span>Dispatched {formatShortDate(order.dispatched_at)}</span>
      )}
    </div>
  );
}

function OrdersTab({ orders, loading, error }) {
  const { storePaused, customDispatchWorkingDays } = useStoreSettings();

  if (loading) {
    return <p className="profile-state-card">Loading your orders...</p>;
  }

  if (error) {
    return <p className="profile-state-card text-error">{error}</p>;
  }

  if (orders.length === 0) {
    return (
      <div className="profile-empty-state">
        <LuBox />
        <h3>No orders yet</h3>
        <p>Your handmade chibi orders will appear here once checkout is complete.</p>
        <NavLink to={storePaused ? "/" : "/shop"}>
          {storePaused ? "Back to Home" : "Shop Figurines"}
        </NavLink>
      </div>
    );
  }

  return (
    <div className="profile-orders-list">
      {orders.map((order) => (
        <article className="profile-order-card" key={order.id}>
          <header className="profile-order-header">
            <div>
              <strong>#{formatOrderNumber(order)}</strong>
              <span>{formatShortDate(order.paid_at || order.created_at) || "Recently"}</span>
            </div>
            <em>{formatOrderStatus(order.status)}</em>
          </header>

          <section className="profile-order-tracker">
            <OrderProgress order={order} />
            <OrderTimelineMeta order={order} dispatchWorkingDays={customDispatchWorkingDays} />
          </section>

          <div className="profile-order-items">
            {(order.order_items || []).map((item) => {
              const product = item.products || {};
              const variant = item.product_variants || {};
              const customUpload = item.custom_uploads?.[0];
              const customUploadStatus = customUpload?.status ? formatOrderStatus(customUpload.status) : "";
              const customUploadNotes = String(customUpload?.notes || "").trim();
              const image = parseCartListField(variant.image_urls || variant.image_url)[0] || PRODUCT_PLACEHOLDER_IMAGE;
              const itemTotal = (item.quantity || 0) * (item.price || 0);

              return (
                <section className="profile-order-item" key={item.id}>
                  <div className="profile-order-item-row">
                    <img src={image} alt={product.name || "Puchi Puchi order item"} />
                    <div>
                      <h3>{product.name || "Puchi Puchi figurine"}</h3>
                      <p>
                        Qty: {item.quantity || 1}
                        {variant.name ? ` - ${variant.name}` : ""}
                      </p>
                      {customUpload?.image_url && (
                        <CustomReferenceLink
                          value={customUpload.image_url}
                          label="View uploaded reference"
                        />
                      )}
                      {customUpload?.whatsapp_number && <small>WhatsApp preview: {customUpload.whatsapp_number}</small>}
                      {customUpload?.customer_notes && <small>Your notes: {customUpload.customer_notes}</small>}
                      {getSelectedAddOnList(customUpload).map((addon, idx) => (
                        <Fragment key={`${addon.id || addon.label}-${idx}`}>
                          <small>
                            {addon.label}
                            {addon.text ? `: ${addon.text}` : ""}
                            {addon.price > 0 ? ` (+${formatCartPrice(addon.price)})` : " (Free)"}
                          </small>
                          {addon.image_url && (
                            <CustomReferenceLink
                              value={addon.image_url}
                              label={`View photo (${addon.label})`}
                            />
                          )}
                        </Fragment>
                      ))}
                      {(customUploadStatus || customUploadNotes) && (
                        <div className="profile-custom-update">
                          {customUploadStatus && <strong>Custom request: {customUploadStatus}</strong>}
                          {customUploadNotes && <span>{customUploadNotes}</span>}
                        </div>
                      )}
                    </div>
                    <strong>{formatCartPrice(itemTotal)}</strong>
                  </div>
                </section>
              );
            })}
          </div>

          <footer className="profile-order-footer">
            <span>Total</span>
            <strong>{formatCartPrice(order.total_amount)}</strong>
          </footer>
        </article>
      ))}
    </div>
  );
}

function AddressesTab({
  addresses,
  loading,
  error,
  form,
  isSaving,
  saveError,
  saveSuccess,
  onChange,
  onSubmit,
  onEdit,
  onCancel,
  onDelete,
  onSetDefault,
}) {
  return (
    <div className="profile-addresses">
      <form className="profile-address-form" onSubmit={onSubmit}>
        <div className="profile-address-form-heading">
          <div>
            <h3>{form.id ? "Edit Address" : "Add Address"}</h3>
            <p>Save shipping details for faster checkout.</p>
          </div>
          {form.id && (
            <button type="button" className="secondary" onClick={onCancel}>
              Cancel Edit
            </button>
          )}
        </div>

        <fieldset>
          <label htmlFor="addressLabel">Label</label>
          <input
            id="addressLabel"
            type="text"
            value={form.label}
            onChange={(event) => onChange("label", event.target.value)}
            placeholder="Home / Office"
          />
        </fieldset>

        <fieldset>
          <label htmlFor="addressFullName">Full Name</label>
          <input
            id="addressFullName"
            type="text"
            value={form.full_name}
            onChange={(event) => onChange("full_name", event.target.value)}
            required
          />
        </fieldset>

        <fieldset>
          <label htmlFor="addressPhone">Phone Number</label>
          <input
            id="addressPhone"
            type="tel"
            value={form.phone}
            onChange={(event) => onChange("phone", event.target.value)}
            required
          />
        </fieldset>

        <fieldset>
          <label htmlFor="addressPincode">Pincode</label>
          <input
            id="addressPincode"
            type="text"
            inputMode="numeric"
            value={form.pincode}
            onChange={(event) => onChange("pincode", event.target.value)}
            required
          />
        </fieldset>

        <fieldset className="profile-form-wide">
          <label htmlFor="addressLine1">Address Line 1</label>
          <input
            id="addressLine1"
            type="text"
            value={form.address_line1}
            onChange={(event) => onChange("address_line1", event.target.value)}
            placeholder="House / flat, building, street"
            required
          />
        </fieldset>

        <fieldset className="profile-form-wide">
          <label htmlFor="addressLine2">Address Line 2</label>
          <input
            id="addressLine2"
            type="text"
            value={form.address_line2}
            onChange={(event) => onChange("address_line2", event.target.value)}
            placeholder="Area, landmark, optional"
          />
        </fieldset>

        <fieldset>
          <label htmlFor="addressCity">City</label>
          <input
            id="addressCity"
            type="text"
            value={form.city}
            onChange={(event) => onChange("city", event.target.value)}
            required
          />
        </fieldset>

        <fieldset>
          <label htmlFor="addressState">State</label>
          <input
            id="addressState"
            type="text"
            value={form.state}
            onChange={(event) => onChange("state", event.target.value)}
            required
          />
        </fieldset>

        <fieldset>
          <label htmlFor="addressCountry">Country</label>
          <input
            id="addressCountry"
            type="text"
            value={form.country}
            onChange={(event) => onChange("country", event.target.value)}
            required
          />
        </fieldset>

        <label className="profile-address-default">
          <input
            type="checkbox"
            checked={form.is_default}
            onChange={(event) => onChange("is_default", event.target.checked)}
          />
          <span>Set as default address</span>
        </label>

        <fieldset className="profile-form-wide">
          <label htmlFor="addressNotes">Delivery Notes</label>
          <textarea
            id="addressNotes"
            value={form.delivery_notes}
            onChange={(event) => onChange("delivery_notes", event.target.value)}
            rows={3}
            placeholder="Gate code, landmark, preferred delivery time"
          />
        </fieldset>

        {saveError && <p className="profile-error text-error">{saveError}</p>}
        {saveSuccess && <p className="profile-error text-success">{saveSuccess}</p>}

        <button className="primary" type="submit" disabled={isSaving}>
          {isSaving ? "Saving..." : form.id ? "Save Address" : "Add Address"}
        </button>
      </form>

      <div className="profile-address-list">
        {loading && <p className="profile-state-card">Loading addresses...</p>}
        {!loading && error && <p className="profile-state-card text-error">{error}</p>}
        {!loading && !error && addresses.length === 0 && (
          <div className="profile-empty-state">
            <LuMapPin />
            <h3>No addresses saved</h3>
            <p>Add your delivery address and mark one as default.</p>
          </div>
        )}

        {!loading && !error && addresses.map((address) => (
          <article className="profile-address-saved-card" key={address.id}>
            <header>
              <div>
                <h3>{address.label || "Saved Address"}</h3>
                {address.is_default && <span>Default</span>}
              </div>
              <strong>{address.full_name}</strong>
            </header>

            <p>{address.address_line1}</p>
            {address.address_line2 && <p>{address.address_line2}</p>}
            <p>{address.city}, {address.state} - {address.pincode}</p>
            <p>{address.country}</p>
            <p>Phone: {address.phone}</p>
            {address.delivery_notes && <small>{address.delivery_notes}</small>}

            <div className="profile-address-actions">
              {!address.is_default && (
                <button type="button" onClick={() => onSetDefault(address.id)}>
                  Set Default
                </button>
              )}
              <button type="button" onClick={() => onEdit(address)}>
                <LuPenLine />
                <span>Edit</span>
              </button>
              <button type="button" className="danger" onClick={() => onDelete(address.id)}>
                <LuTrash2 />
                <span>Delete</span>
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

function Profile({ user, profile, onProfileUpdated }) {
  const navigate = useNavigate();
  const { storePaused } = useStoreSettings();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const initialTab = PROFILE_TABS.some((tab) => tab.key === requestedTab) ? requestedTab : "orders";
  const isRecoveryMode = searchParams.get("recovery") === "1";
  const [activeTab, setActiveTab] = useState(initialTab);
  const [firstName, setFirstName] = useState(profile?.first_name ?? "");
  const [lastName, setLastName] = useState(profile?.last_name ?? "");
  const [phone, setPhone] = useState(profile?.phone ?? "");
  const [saveError, setSaveError] = useState("");
  const [saveSuccess, setSaveSuccess] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState("");
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState("");
  const [addresses, setAddresses] = useState([]);
  const [addressesLoading, setAddressesLoading] = useState(true);
  const [addressesError, setAddressesError] = useState("");
  const [addressForm, setAddressForm] = useState(createBlankAddressForm);
  const [addressSaveError, setAddressSaveError] = useState("");
  const [addressSaveSuccess, setAddressSaveSuccess] = useState("");
  const [isSavingAddress, setIsSavingAddress] = useState(false);
  const [wishlistProducts, setWishlistProducts] = useState([]);
  const [wishlistLoading, setWishlistLoading] = useState(true);
  const [wishlistError, setWishlistError] = useState("");
  const [removingWishlistId, setRemovingWishlistId] = useState("");

  useEffect(() => {
    setFirstName(profile?.first_name ?? "");
    setLastName(profile?.last_name ?? "");
    setPhone(profile?.phone ?? "");
  }, [profile?.first_name, profile?.last_name, profile?.phone]);

  useEffect(() => {
    if (requestedTab && PROFILE_TABS.some((tab) => tab.key === requestedTab)) {
      setActiveTab(requestedTab);
    }
  }, [requestedTab]);

  const displayName = useMemo(() => (
    `${profile?.first_name ?? firstName} ${profile?.last_name ?? lastName}`.trim() ||
    user.user_metadata?.full_name ||
    "Your profile"
  ), [firstName, lastName, profile?.first_name, profile?.last_name, user.user_metadata?.full_name]);

  const loadOrders = useCallback(async () => {
    setOrdersLoading(true);
    setOrdersError("");

    try {
      const createOrdersRequest = ({ includeOrderNumber, includeTrackingDetails }) => supabase
        .from("orders")
        .select(`
          id,
          ${includeOrderNumber ? "order_number," : ""}
          total_amount,
          status,
          paid_at,
          tracking_id,
          crafting_speed,
          ${includeTrackingDetails ? "tracking_notes, tracking_carrier," : ""}
          dispatched_at,
          created_at,
          order_items (
            *,
            products (
              id,
              name,
              category
            ),
            product_variants (
              *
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
        .eq("user_id", user.id)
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

      const { data, error } = ordersResult;

      if (error) throw error;

      setOrders(data || []);
    } catch (error) {
      console.error("Profile orders error:", error);
      setOrders([]);
      setOrdersError(
        isTimeoutError(error)
          ? "Your orders are taking too long to load. Please refresh in a moment."
          : "We could not load your orders right now.",
      );
    } finally {
      setOrdersLoading(false);
    }
  }, [user.id]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    const channel = supabase
      .channel(`profile-orders-${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "orders",
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          const nextStatus = String(payload?.new?.status || "").toLowerCase();
          const prevStatus = String(payload?.old?.status || "").toLowerCase();
          if (nextStatus === "pending" && (!prevStatus || prevStatus === "pending")) {
            return;
          }
          loadOrders();
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadOrders, user.id]);

  const loadAddresses = useCallback(async () => {
    setAddressesLoading(true);
    setAddressesError("");

    try {
      const { data, error } = await withRequestTimeout(supabase
        .from("user_addresses")
        .select("*")
        .eq("user_id", user.id)
        .order("is_default", { ascending: false })
        .order("created_at", { ascending: false }));

      if (error) throw error;

      setAddresses(data || []);
    } catch (error) {
      console.error("Profile addresses error:", error);
      setAddresses([]);
      setAddressesError(
        isTimeoutError(error)
          ? "Your addresses are taking too long to load. Please refresh in a moment."
          : "We could not load your addresses right now.",
      );
    } finally {
      setAddressesLoading(false);
    }
  }, [user.id]);

  useEffect(() => {
    loadAddresses();
  }, [loadAddresses]);

  const loadWishlist = useCallback(async () => {
    setWishlistLoading(true);
    setWishlistError("");

    try {
      const savedProducts = await withRequestTimeout(fetchWishlistProducts(user.id));
      setWishlistProducts(savedProducts);
    } catch (error) {
      console.error("Profile wishlist error:", error);
      setWishlistProducts([]);
      setWishlistError(
        isTimeoutError(error)
          ? "Your wishlist is taking too long to load. Please refresh in a moment."
          : "We could not load your wishlist right now.",
      );
    } finally {
      setWishlistLoading(false);
    }
  }, [user.id]);

  useEffect(() => {
    loadWishlist();
    window.addEventListener(WISHLIST_UPDATED_EVENT, loadWishlist);

    return () => {
      window.removeEventListener(WISHLIST_UPDATED_EVENT, loadWishlist);
    };
  }, [loadWishlist]);

  const removeFromWishlist = async (productId) => {
    if (!productId || removingWishlistId) return;

    setRemovingWishlistId(productId);
    setWishlistError("");

    try {
      await toggleWishlistProduct({ userId: user.id, productId });
      setWishlistProducts((current) => current.filter((product) => product.id !== productId));
    } catch (error) {
      console.error("Wishlist remove error:", error);
      setWishlistError(error.message || "We could not update your wishlist right now.");
    } finally {
      setRemovingWishlistId("");
    }
  };

  const resetAddressForm = (clearMessages = true) => {
    setAddressForm(createBlankAddressForm());
    if (clearMessages) {
      setAddressSaveError("");
      setAddressSaveSuccess("");
    }
  };

  const handleAddressChange = (field, value) => {
    setAddressForm((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const createAddressPayload = () => ({
    user_id: user.id,
    label: addressForm.label.trim() || null,
    full_name: addressForm.full_name.trim(),
    phone: addressForm.phone.trim(),
    address_line1: addressForm.address_line1.trim(),
    address_line2: addressForm.address_line2.trim() || null,
    city: addressForm.city.trim(),
    state: addressForm.state.trim(),
    pincode: addressForm.pincode.trim(),
    country: addressForm.country.trim() || "India",
    delivery_notes: addressForm.delivery_notes.trim() || null,
    is_default: Boolean(addressForm.is_default || addresses.length === 0),
    updated_at: new Date().toISOString(),
  });

  const saveAddress = async (event) => {
    event.preventDefault();
    setAddressSaveError("");
    setAddressSaveSuccess("");
    setIsSavingAddress(true);

    try {
      const payload = createAddressPayload();
      const phoneDigits = payload.phone.replace(/\D/g, "");
      const isIndia = payload.country.toLowerCase() === "india";

      if (!payload.full_name || !payload.address_line1 || !payload.city || !payload.state || !payload.country) {
        setAddressSaveError("Please fill out all required address fields.");
        return;
      }

      if (phoneDigits.length < 10 || phoneDigits.length > 15) {
        setAddressSaveError("Please enter a valid phone number (10-15 digits).");
        return;
      }

      if (isIndia) {
        const pincodeDigits = payload.pincode.replace(/\D/g, "");
        if (pincodeDigits.length !== 6) {
          setAddressSaveError("Please enter a valid 6-digit Indian pincode.");
          return;
        }
        payload.pincode = pincodeDigits;
      } else if (!/^[a-z0-9][a-z0-9\s-]{1,10}[a-z0-9]$/i.test(payload.pincode)) {
        setAddressSaveError("Please enter a valid postal code.");
        return;
      }

      const request = addressForm.id
        ? supabase
          .from("user_addresses")
          .update(payload)
          .eq("id", addressForm.id)
          .eq("user_id", user.id)
          .select("id")
          .single()
        : supabase
          .from("user_addresses")
          .insert(payload)
          .select("id")
          .single();

      const { data: savedRow, error } = await request;

      if (error) throw error;

      if (payload.is_default && savedRow?.id) {
        const { error: clearError } = await supabase
          .from("user_addresses")
          .update({ is_default: false })
          .eq("user_id", user.id)
          .neq("id", savedRow.id);

        if (clearError) {
          console.error("Default address cleanup error:", clearError);
        }
      }

      setAddressSaveSuccess(addressForm.id ? "Address saved." : "Address added.");
      resetAddressForm(false);
      await loadAddresses();
    } catch (error) {
      console.error("Address save error:", error);
      setAddressSaveError(error.message || "We could not save that address.");
    } finally {
      setIsSavingAddress(false);
    }
  };

  const editAddress = (address) => {
    setAddressForm({
      id: address.id,
      label: address.label || "",
      full_name: address.full_name || "",
      phone: address.phone || "",
      address_line1: address.address_line1 || "",
      address_line2: address.address_line2 || "",
      city: address.city || "",
      state: address.state || "",
      pincode: address.pincode || "",
      country: address.country || "India",
      delivery_notes: address.delivery_notes || "",
      is_default: Boolean(address.is_default),
    });
    setAddressSaveError("");
    setAddressSaveSuccess("");
  };

  const deleteAddress = async (addressId) => {
    const shouldDelete = window.confirm("Delete this address?");

    if (!shouldDelete) return;

    setAddressSaveError("");
    setAddressSaveSuccess("");

    const { error } = await supabase
      .from("user_addresses")
      .delete()
      .eq("id", addressId)
      .eq("user_id", user.id);

    if (error) {
      setAddressSaveError(error.message);
      return;
    }

    if (addressForm.id === addressId) {
      resetAddressForm();
    }

    setAddressSaveSuccess("Address deleted.");
    await loadAddresses();
  };

  const setDefaultAddress = async (addressId) => {
    setAddressSaveError("");
    setAddressSaveSuccess("");

    const { error } = await supabase
      .from("user_addresses")
      .update({ is_default: true, updated_at: new Date().toISOString() })
      .eq("id", addressId)
      .eq("user_id", user.id);

    if (error) {
      setAddressSaveError(error.message);
      return;
    }

    const { error: clearError } = await supabase
      .from("user_addresses")
      .update({ is_default: false })
      .eq("user_id", user.id)
      .neq("id", addressId);

    if (clearError) {
      setAddressSaveError(clearError.message);
      await loadAddresses();
      return;
    }

    setAddressSaveSuccess("Default address updated.");
    await loadAddresses();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaveError("");
    setSaveSuccess("");

    const trimmedFirst = firstName.trim();
    const trimmedLast = lastName.trim();
    const trimmedPhone = phone.trim();
    const phoneDigits = trimmedPhone.replace(/\D/g, "");

    if (!trimmedFirst || !trimmedLast) {
      setSaveError("Please enter your first and last name.");
      return;
    }

    if (phoneDigits.length < 10 || phoneDigits.length > 15) {
      setSaveError("Please enter a valid phone number (10-15 digits).");
      return;
    }

    setIsSaving(true);
    try {
      const updates = {
        first_name: trimmedFirst,
        last_name: trimmedLast,
        phone: trimmedPhone,
      };

      const { data, error } = await supabase
        .from("profiles")
        .update(updates)
        .eq("id", user.id)
        .select()
        .single();

      if (error) {
        setSaveError(error.message);
        return;
      }

      onProfileUpdated?.(data);
      setSaveSuccess("Profile saved.");
    } catch (error) {
      setSaveError(error?.message || "We could not save your profile right now.");
    } finally {
      setIsSaving(false);
    }
  };

  const handlePasswordUpdate = async (event) => {
    event.preventDefault();
    setPasswordError("");
    setPasswordSuccess("");

    if (newPassword.length < 8) {
      setPasswordError("Password must be at least 8 characters long.");
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setPasswordError("Passwords do not match.");
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });

      if (error) {
        setPasswordError(error.message);
        return;
      }

      setNewPassword("");
      setConfirmNewPassword("");
      setPasswordSuccess("Password updated successfully.");

      if (isRecoveryMode) {
        const next = new URLSearchParams(searchParams);
        next.delete("recovery");
        setSearchParams(next, { replace: true });
      }
    } catch (error) {
      setPasswordError(error?.message || "We could not update your password right now.");
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handleLogout = async () => {
    setSaveError("");
    try {
      const { error } = await supabase.auth.signOut();

      if (error) {
        setSaveError(error.message || "Could not log out. Please try again.");
        return;
      }

      navigate("/");
    } catch (error) {
      setSaveError(error?.message || "Could not log out. Please try again.");
    }
  };

  const handleSelectProfileTab = (tabKey) => {
    setActiveTab(tabKey);
    const next = new URLSearchParams(searchParams);
    next.set("tab", tabKey);
    setSearchParams(next, { replace: true });
  };

  return (
    <main className="profile-page">
      <SeoHead
        title="My Account | Puchi Puchi"
        description="Manage your Puchi Puchi orders, wishlist, and addresses."
        canonicalPath="/profile"
        noindex
      />
      <section className="profile-shell">
        <header className="profile-hero">
          <h1>My Account <span aria-hidden="true">✨</span></h1>
          <p>Welcome back, {displayName.split(" ")[0] || "friend"}!</p>
        </header>

        <div className="profile-layout">
          <aside className="profile-sidebar">
            <div className="profile-summary">
              <span className="profile-avatar">
                <LuUser />
              </span>
              <strong>{displayName}</strong>
              <p>{user.email}</p>
            </div>

            <nav className="profile-nav" role="tablist" aria-label="Profile sections" aria-orientation="vertical">
              {PROFILE_TABS.map((item) => {
                const Icon = item.icon;
                const isSelected = activeTab === item.key;

                return (
                  <button
                    className={isSelected ? "active" : ""}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    key={item.key}
                    onClick={() => handleSelectProfileTab(item.key)}
                  >
                    <Icon aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
              <button type="button" className="profile-logout" onClick={handleLogout}>
                <LuLogOut />
                <span>Log Out</span>
              </button>
            </nav>
          </aside>

          <div className="profile-panel">
            {activeTab === "orders" && (
              <>
                <div className="profile-panel-heading">
                  <h2>My Orders</h2>
                  <span>{orders.length} order{orders.length === 1 ? "" : "s"}</span>
                </div>
                <OrdersTab orders={orders} loading={ordersLoading} error={ordersError} />
              </>
            )}

            {activeTab === "wishlist" && (
              <>
                <div className="profile-panel-heading">
                  <h2>Wishlist</h2>
                  <span>{wishlistProducts.length} saved</span>
                </div>

                {wishlistLoading && <p className="profile-state-card">Loading wishlist...</p>}
                {!wishlistLoading && wishlistError && <p className="profile-state-card text-error">{wishlistError}</p>}

                {!wishlistLoading && !wishlistError && wishlistProducts.length === 0 && (
                  <div className="profile-empty-state">
                    <LuHeart />
                    <h3>No saved figurines yet</h3>
                    <p>Tap the heart on any product page to save your favorites here.</p>
                    <NavLink to={storePaused ? "/" : "/shop"}>
                      {storePaused ? "Back to Home" : "Browse Shop"}
                    </NavLink>
                  </div>
                )}

                {!wishlistLoading && !wishlistError && wishlistProducts.length > 0 && (
                  <div className="profile-wishlist-grid">
                    {wishlistProducts.map((product) => {
                      const variants = product.product_variants || [];
                      const activeVariants = variants.filter((variant) => variant.is_active !== false);
                      const firstVariant = activeVariants[0] || variants[0];
                      const image = parseCartListField(firstVariant?.image_urls || firstVariant?.image_url)[0] ||
                        product.image_url ||
                        PRODUCT_PLACEHOLDER_IMAGE;
                      const minPrice = getLowestVariantPrice(variants);

                      return (
                        <article className="profile-wishlist-card" key={product.id}>
                          <img src={image} alt={product.name} loading="lazy" decoding="async" />
                          <div className="profile-wishlist-info">
                            <h3>{product.name}</h3>
                            <strong>
                              {activeVariants.length > 1
                                ? `From ${formatCartPrice(minPrice)}`
                                : formatCartPrice(minPrice)}
                            </strong>
                            <div className="profile-wishlist-actions">
                              {!storePaused && (
                                <NavLink to={`/product/${product.slug || product.id}`}>
                                  View Details
                                </NavLink>
                              )}
                              <button
                                type="button"
                                className="danger"
                                disabled={removingWishlistId === product.id}
                                onClick={() => removeFromWishlist(product.id)}
                              >
                                <LuTrash2 />
                                <span>{removingWishlistId === product.id ? "Removing..." : "Remove"}</span>
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {activeTab === "addresses" && (
              <>
                <div className="profile-panel-heading">
                  <h2>Addresses</h2>
                  <span>{addresses.length} saved</span>
                </div>
                <AddressesTab
                  addresses={addresses}
                  loading={addressesLoading}
                  error={addressesError}
                  form={addressForm}
                  isSaving={isSavingAddress}
                  saveError={addressSaveError}
                  saveSuccess={addressSaveSuccess}
                  onChange={handleAddressChange}
                  onSubmit={saveAddress}
                  onEdit={editAddress}
                  onCancel={resetAddressForm}
                  onDelete={deleteAddress}
                  onSetDefault={setDefaultAddress}
                />
              </>
            )}

            {activeTab === "settings" && (
              <>
                <div className="profile-panel-heading">
                  <h2>Settings</h2>
                  <span>Profile details</span>
                </div>
                <form className="profile-form" onSubmit={handleSubmit}>
                  <fieldset>
                    <label htmlFor="profileFirstName">First Name</label>
                    <input
                      id="profileFirstName"
                      type="text"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      required
                    />
                  </fieldset>

                  <fieldset>
                    <label htmlFor="profileLastName">Last Name</label>
                    <input
                      id="profileLastName"
                      type="text"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      required
                    />
                  </fieldset>

                  <fieldset>
                    <label htmlFor="profilePhone">Phone</label>
                    <input
                      id="profilePhone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      required
                    />
                  </fieldset>

                  {saveError && <p className="profile-error text-error">{saveError}</p>}
                  {saveSuccess && <p className="profile-error text-success">{saveSuccess}</p>}

                  <button className="primary" type="submit" disabled={isSaving}>
                    {isSaving ? "Saving..." : "Save Profile"}
                  </button>
                </form>

                <form className="profile-form mt-2" onSubmit={handlePasswordUpdate}>
                  <h3>{isRecoveryMode ? "Set Your New Password" : "Change Password"}</h3>
                  <fieldset>
                    <label htmlFor="profileNewPassword">New Password</label>
                    <input
                      id="profileNewPassword"
                      type="password"
                      minLength={8}
                      autoComplete="new-password"
                      placeholder="At least 8 characters"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                    />
                  </fieldset>

                  <fieldset>
                    <label htmlFor="profileConfirmNewPassword">Confirm New Password</label>
                    <input
                      id="profileConfirmNewPassword"
                      type="password"
                      minLength={8}
                      autoComplete="new-password"
                      placeholder="Confirm new password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      required
                    />
                  </fieldset>

                  {passwordError && <p className="profile-error text-error">{passwordError}</p>}
                  {passwordSuccess && <p className="profile-error text-success">{passwordSuccess}</p>}

                  <button className="secondary" type="submit" disabled={isUpdatingPassword}>
                    {isUpdatingPassword ? "Updating..." : "Update Password"}
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}

export default Profile;
