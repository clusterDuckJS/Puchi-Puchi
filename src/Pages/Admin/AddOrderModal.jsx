import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  LuCheck,
  LuImagePlus,
  LuInstagram,
  LuMessageCircle,
  LuPlus,
  LuShoppingBag,
  LuTrash2,
  LuUpload,
  LuX,
} from "react-icons/lu";
import {
  CUSTOM_BASE_FEE,
  FREE_STANDARD_SHIPPING_THRESHOLD,
  GIFT_BOX_FEE,
  INSURANCE_AMOUNT,
  PRIORITY_CRAFTING_MULTIPLIER,
  SHIPPING_OPTIONS,
  uploadCustomOrderImage,
} from "../../utils/cart";
import {
  getOrderTrackingCarrier,
  ORDER_STAGE_OPTIONS,
  ORDER_TRACKING_CARRIERS,
} from "../../utils/orders";
import { getVariantDisplayPrice } from "../../utils/products";
import { supabase } from "../../utils/supabase";
import { formatWorkingDaysLabel, useStoreSettings } from "../../utils/storeSettings";
import { centsToRupees, currency, getProfileName, rupeesToCents } from "./adminUtils";
import { isMissingOrderSourceColumnsError } from "./orderUtils";

const CHANNEL_OPTIONS = [
  { value: "whatsapp", label: "WhatsApp", icon: LuMessageCircle },
  { value: "instagram", label: "Instagram", icon: LuInstagram },
  { value: "website", label: "Website / Direct", icon: LuShoppingBag },
  { value: "other", label: "Other", icon: LuPlus },
];

const createBlankOrderLine = (products = []) => {
  const firstProduct = products.find((p) => p.is_active !== false) || products[0] || null;
  const variants = (firstProduct?.product_variants || []).filter((v) => v.is_active !== false);
  const firstVariant = variants[0] || firstProduct?.product_variants?.[0] || null;
  const basePricePaise = getVariantDisplayPrice(firstVariant) ?? 0;

  return {
    key: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    productId: firstProduct?.id || "",
    variantId: firstVariant?.id || "",
    quantity: "1",
    unitPriceRupees: basePricePaise ? centsToRupees(basePricePaise) : "",
    customTextType: "none",
    baseText: "",
    productBox: false,
    whatsappNumber: "",
    imageUrl: "",
    uploading: false,
  };
};

const getTodayDateInput = () => new Date().toISOString().slice(0, 10);

function AddOrderModal({ open, onClose, onCreated }) {
  const dialogRef = useRef(null);
  const pointerDownOutsideRef = useRef(false);
  const headingId = useId();
  const formId = useId();
  const storeSettings = useStoreSettings();
  const dispatchLabel = formatWorkingDaysLabel(storeSettings?.customDispatchWorkingDays);

  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(false);

  const [orderSource, setOrderSource] = useState("whatsapp");
  const [socialHandle, setSocialHandle] = useState("");
  const [stage, setStage] = useState("paid");
  const [orderDate, setOrderDate] = useState(getTodayDateInput);
  const [linkedUserId, setLinkedUserId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");

  const [addressLine1, setAddressLine1] = useState("");
  const [addressLine2, setAddressLine2] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [pincode, setPincode] = useState("");
  const [deliveryNotes, setDeliveryNotes] = useState("");

  const [lines, setLines] = useState([createBlankOrderLine()]);
  const [shippingMethod, setShippingMethod] = useState("standard");
  const [customShippingRupees, setCustomShippingRupees] = useState("");
  const [hasInsurance, setHasInsurance] = useState(false);
  const [craftingSpeed, setCraftingSpeed] = useState("standard");
  const [customTotalRupees, setCustomTotalRupees] = useState("");
  const [trackingId, setTrackingId] = useState("");
  const [trackingCarrier, setTrackingCarrier] = useState("india_post");
  const [orderNotes, setOrderNotes] = useState("");
  const [deductStock, setDeductStock] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  // Sync native <dialog> modal open/close state
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Load products & customer profiles when opened
  useEffect(() => {
    if (!open) return;

    let active = true;
    setCatalogLoading(true);
    setError("");

    Promise.all([
      supabase
        .from("products")
        .select(`
          id,
          name,
          is_active,
          product_variants (
            id,
            name,
            price,
            discount_price,
            stock,
            is_active
          )
        `)
        .order("name", { ascending: true }),
      supabase
        .from("profiles")
        .select("id, first_name, last_name, email, phone")
        .order("created_at", { ascending: false }),
    ]).then(([productsRes, profilesRes]) => {
      if (!active) return;

      if (productsRes.error || profilesRes.error) {
        setError(productsRes.error?.message || profilesRes.error?.message || "Could not load catalog or customers.");
      }

      const loadedProducts = productsRes.data || [];
      setProducts(loadedProducts);
      setCustomers(profilesRes.data || []);

      setLines((current) => {
        if (current.length === 1 && !current[0].productId && loadedProducts.length > 0) {
          return [createBlankOrderLine(loadedProducts)];
        }
        return current;
      });
      setCatalogLoading(false);
    }).catch((err) => {
      if (!active) return;
      console.error("AddOrderModal preload error:", err);
      setCatalogLoading(false);
    });

    return () => {
      active = false;
    };
  }, [open]);

  const productsById = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products],
  );

  const resetForm = (loadedProducts = products) => {
    setOrderSource("whatsapp");
    setSocialHandle("");
    setStage("paid");
    setOrderDate(getTodayDateInput());
    setLinkedUserId("");
    setCustomerName("");
    setCustomerPhone("");
    setCustomerEmail("");
    setAddressLine1("");
    setAddressLine2("");
    setCity("");
    setStateName("");
    setPincode("");
    setDeliveryNotes("");
    setLines([createBlankOrderLine(loadedProducts)]);
    setShippingMethod("standard");
    setCustomShippingRupees("");
    setHasInsurance(false);
    setCraftingSpeed("standard");
    setCustomTotalRupees("");
    setTrackingId("");
    setTrackingCarrier("india_post");
    setOrderNotes("");
    setDeductStock(true);
    setError("");
  };

  const handleClose = () => {
    if (submitting) return;
    resetForm();
    onClose?.();
  };

  const isPointerOutsideDialog = (event, dialog) => {
    const rect = dialog.getBoundingClientRect();
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    );
  };

  const handleLinkedCustomerChange = (nextUserId) => {
    setLinkedUserId(nextUserId);
    if (!nextUserId) return;

    const match = customers.find((c) => c.id === nextUserId);
    if (!match) return;

    const fullName = getProfileName(match);
    if (fullName && fullName !== "Customer") setCustomerName(fullName);
    if (match.phone) setCustomerPhone(match.phone);
    if (match.email) setCustomerEmail(match.email);
  };

  const updateLine = (lineKey, patch) => {
    setLines((current) => current.map((line) => (
      line.key === lineKey ? { ...line, ...patch } : line
    )));
  };

  const handleProductSelect = (lineKey, nextProductId) => {
    const product = productsById.get(nextProductId);
    const activeVariants = (product?.product_variants || []).filter((v) => v.is_active !== false);
    const firstVariant = activeVariants[0] || product?.product_variants?.[0] || null;
    const pricePaise = getVariantDisplayPrice(firstVariant) ?? 0;

    updateLine(lineKey, {
      productId: nextProductId,
      variantId: firstVariant?.id || "",
      unitPriceRupees: pricePaise ? centsToRupees(pricePaise) : "",
    });
  };

  const handleVariantSelect = (lineKey, productId, nextVariantId) => {
    const product = productsById.get(productId);
    const variant = (product?.product_variants || []).find((v) => v.id === nextVariantId);
    const pricePaise = getVariantDisplayPrice(variant) ?? 0;

    updateLine(lineKey, {
      variantId: nextVariantId,
      unitPriceRupees: pricePaise ? centsToRupees(pricePaise) : "",
    });
  };

  const handleReferenceUpload = async (lineKey, file) => {
    if (!file) return;
    setError("");
    updateLine(lineKey, { uploading: true });

    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData.user) {
        throw new Error("Please log in again before uploading a reference image.");
      }

      const { path } = await uploadCustomOrderImage({
        file,
        userId: authData.user.id,
      });

      updateLine(lineKey, { imageUrl: path, uploading: false });
    } catch (uploadError) {
      console.error("Manual order image upload error:", uploadError);
      setError(uploadError.message || "Could not upload that reference image.");
      updateLine(lineKey, { uploading: false });
    }
  };

  const addLine = () => {
    setLines((current) => [...current, createBlankOrderLine(products)]);
  };

  const removeLine = (lineKey) => {
    setLines((current) => (current.length > 1 ? current.filter((l) => l.key !== lineKey) : current));
  };

  const pricing = useMemo(() => {
    let itemsSubtotalPaise = 0;

    for (const line of lines) {
      const qty = Math.max(1, Number(line.quantity) || 1);
      const basePaise = Math.max(0, rupeesToCents(line.unitPriceRupees || 0) || 0);
      const namePlateFee = line.customTextType === "name_plate" && line.baseText.trim()
        ? CUSTOM_BASE_FEE
        : 0;
      const boxFee = line.productBox ? GIFT_BOX_FEE : 0;
      itemsSubtotalPaise += qty * (basePaise + namePlateFee + boxFee);
    }

    const defaultShippingPaise =
      shippingMethod === "standard" && itemsSubtotalPaise >= FREE_STANDARD_SHIPPING_THRESHOLD
        ? 0
        : SHIPPING_OPTIONS[shippingMethod].price;

    const shippingPaise = customShippingRupees !== ""
      ? Math.max(0, rupeesToCents(customShippingRupees) || 0)
      : defaultShippingPaise;

    const insurancePaise = hasInsurance ? INSURANCE_AMOUNT : 0;
    const craftingSpeedFeePaise = craftingSpeed === "priority"
      ? Math.round(itemsSubtotalPaise * PRIORITY_CRAFTING_MULTIPLIER)
      : 0;

    const calculatedTotalPaise = itemsSubtotalPaise + shippingPaise + insurancePaise + craftingSpeedFeePaise;
    const finalTotalPaise = customTotalRupees !== ""
      ? Math.max(0, rupeesToCents(customTotalRupees) || 0)
      : calculatedTotalPaise;

    return {
      itemsSubtotalPaise,
      shippingPaise,
      insurancePaise,
      craftingSpeedFeePaise,
      calculatedTotalPaise,
      finalTotalPaise,
    };
  }, [craftingSpeed, customShippingRupees, customTotalRupees, hasInsurance, lines, shippingMethod]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    const trimmedName = customerName.trim();
    if (!trimmedName) {
      setError("Customer name is required.");
      return;
    }

    const normalizedLines = lines.map((line) => {
      const basePaise = rupeesToCents(line.unitPriceRupees);
      const hasText = Boolean(line.baseText.trim());
      const customTextType = hasText
        ? (line.customTextType === "name_plate" ? "name_plate" : "name")
        : null;
      const namePlateFee = customTextType === "name_plate" ? CUSTOM_BASE_FEE : 0;
      const boxFee = line.productBox ? GIFT_BOX_FEE : 0;

      return {
        ...line,
        qty: Math.max(1, Number(line.quantity) || 1),
        basePaise,
        unitTotalPaise: (Number.isFinite(basePaise) ? basePaise : 0) + namePlateFee + boxFee,
        addOnFeePaise: namePlateFee + boxFee,
        customTextType,
      };
    });

    if (normalizedLines.some((line) => !line.productId || !Number.isFinite(line.basePaise) || line.basePaise <= 0)) {
      setError("Each line item needs a product and a valid price greater than ₹0.");
      return;
    }

    setSubmitting(true);

    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData.user) {
        throw new Error("Admin session expired. Please log in again.");
      }

      const adminUserId = authData.user.id;
      const isGuestOrder = !linkedUserId;
      const paidIso = orderDate
        ? new Date(`${orderDate}T12:00:00`).toISOString()
        : new Date().toISOString();

      const deliveryAddressPayload = {
        label: orderSource === "instagram" ? "Instagram Order" : orderSource === "whatsapp" ? "WhatsApp Order" : "Direct Order",
        full_name: trimmedName,
        phone: customerPhone.trim() || null,
        address_line1: addressLine1.trim() || null,
        address_line2: addressLine2.trim() || null,
        city: city.trim() || null,
        state: stateName.trim() || null,
        pincode: pincode.trim() || null,
        country: "India",
        delivery_notes: deliveryNotes.trim() || null,
        order_source: orderSource,
        social_handle: socialHandle.trim() || null,
        admin_notes: orderNotes.trim() || null,
        is_guest_order: isGuestOrder,
      };

      const baseOrderPayload = {
        user_id: linkedUserId || null,
        status: stage,
        total_amount: pricing.finalTotalPaise,
        paid_at: paidIso,
        created_at: paidIso,
        dispatched_at: stage === "dispatched" ? new Date().toISOString() : null,
        customer_name: trimmedName,
        customer_email: customerEmail.trim() || null,
        customer_phone: customerPhone.trim() || null,
        delivery_address: deliveryAddressPayload,
        shipping_method: shippingMethod,
        shipping_amount: pricing.shippingPaise,
        has_insurance: hasInsurance,
        insurance_amount: pricing.insurancePaise,
        crafting_speed: craftingSpeed,
        crafting_speed_fee: pricing.craftingSpeedFeePaise,
        tracking_id: trackingId.trim() || null,
        tracking_carrier: getOrderTrackingCarrier(trackingCarrier).value,
        tracking_notes: orderNotes.trim() ? orderNotes.trim().slice(0, 600) : null,
        order_source: orderSource,
        social_handle: socialHandle.trim() || null,
        order_notes: orderNotes.trim() || null,
      };

      let insertPayload = { ...baseOrderPayload };
      let createdOrder = null;

      for (let attempt = 0; attempt < 3; attempt += 1) {
        const { data, error: insertError } = await supabase
          .from("orders")
          .insert(insertPayload)
          .select("id, order_number")
          .single();

        if (!insertError) {
          createdOrder = data;
          break;
        }

        const msg = String(insertError.message || "").toLowerCase();

        // Fallback if remote DB still has NOT NULL on orders.user_id
        if (insertPayload.user_id === null && msg.includes("user_id") && msg.includes("null")) {
          insertPayload = { ...insertPayload, user_id: adminUserId };
          continue;
        }

        // Fallback if remote DB hasn't applied the manual social order migration yet
        if (isMissingOrderSourceColumnsError(insertError)) {
          const {
            order_source: _os,
            social_handle: _sh,
            order_notes: _on,
            ...legacyPayload
          } = insertPayload;
          insertPayload = legacyPayload;
          continue;
        }

        throw insertError;
      }

      if (!createdOrder?.id) {
        throw new Error("Could not create the order record.");
      }

      // Assign sequential order number (RPC first, direct fallback via admin RLS)
      if (!createdOrder.order_number) {
        const { error: rpcError } = await supabase.rpc("assign_order_number", {
          target_order_id: createdOrder.id,
        });

        if (rpcError) {
          const { data: latestNumbered } = await supabase
            .from("orders")
            .select("order_number")
            .not("order_number", "is", null)
            .order("order_number", { ascending: false })
            .limit(1)
            .maybeSingle();

          const nextNumber = Math.max(177, Number(latestNumbered?.order_number || 176) + 1);
          await supabase
            .from("orders")
            .update({ order_number: nextNumber })
            .eq("id", createdOrder.id);
        }
      }

      // Insert order items & custom personalization rows
      for (const line of normalizedLines) {
        const { data: createdItem, error: itemError } = await supabase
          .from("order_items")
          .insert({
            order_id: createdOrder.id,
            product_id: line.productId,
            variant_id: line.variantId || null,
            quantity: line.qty,
            price: line.unitTotalPaise,
          })
          .select("id")
          .single();

        if (itemError) throw itemError;

        const hasCustomFields =
          Boolean(line.imageUrl.trim()) ||
          Boolean(line.baseText.trim()) ||
          Boolean(line.productBox) ||
          Boolean(line.whatsappNumber.trim());

        if (hasCustomFields && createdItem?.id) {
          const selectedAddOns = [];
          const trimmedBaseText = line.baseText.trim().slice(0, 40);
          if (trimmedBaseText && line.customTextType === "name_plate") {
            selectedAddOns.push({
              id: "name_plate",
              label: "Add name plate",
              price: CUSTOM_BASE_FEE,
              text: trimmedBaseText,
            });
          } else if (trimmedBaseText && line.customTextType === "name") {
            selectedAddOns.push({
              id: "custom_name",
              label: "Add name on base",
              price: 0,
              text: trimmedBaseText,
            });
          }
          if (line.productBox) {
            selectedAddOns.push({
              id: "product_box",
              label: "Add gift / product box",
              price: GIFT_BOX_FEE,
              text: null,
            });
          }

          const { error: customError } = await supabase
            .from("custom_uploads")
            .insert({
              order_item_id: createdItem.id,
              image_url: line.imageUrl.trim() || null,
              whatsapp_number: (line.whatsappNumber || customerPhone).trim().slice(0, 32) || null,
              base_text: trimmedBaseText || null,
              base_fee: line.addOnFeePaise,
              custom_text_type: line.customTextType,
              product_box: Boolean(line.productBox),
              selected_add_ons: selectedAddOns,
              status: "approved",
            });

          if (customError) throw customError;
        }
      }

      if (deductStock && stage !== "cancelled") {
        const { error: stockError } = await supabase.rpc("deduct_order_stock", {
          target_order_id: createdOrder.id,
        });

        if (stockError) {
          console.warn("Manual order stock deduction warning:", stockError);
        }
      }

      resetForm();
      await onCreated?.();
      onClose?.();
    } catch (submitError) {
      console.error("Create manual order error:", submitError);
      setError(submitError.message || "We could not create that order. Please check the fields and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="admin-order-dialog"
      aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        handleClose();
      }}
      onPointerDown={(event) => {
        const dialog = dialogRef.current;
        if (dialog) {
          pointerDownOutsideRef.current = isPointerOutsideDialog(event, dialog);
        }
      }}
      onPointerUp={(event) => {
        const dialog = dialogRef.current;
        if (dialog && pointerDownOutsideRef.current && isPointerOutsideDialog(event, dialog)) {
          handleClose();
        }
        pointerDownOutsideRef.current = false;
      }}
    >
      <div className="admin-order-dialog-shell">
        <header className="admin-order-dialog-header">
          <div>
            <span className="admin-page-eyebrow">Social &amp; Direct Orders</span>
            <h1 id={headingId}>Add Order</h1>
            <p>Log orders received via WhatsApp, Instagram DMs, or direct payments into the studio queue.</p>
          </div>
          <button
            type="button"
            className="admin-dialog-close-btn"
            onClick={handleClose}
            aria-label="Close add order dialog"
            disabled={submitting}
          >
            <LuX aria-hidden="true" />
          </button>
        </header>

        <form id={formId} className="admin-add-order-form" onSubmit={handleSubmit}>
          {/* Section 1: Channel & Stage */}
          <fieldset className="admin-dialog-section">
            <legend>Order Channel &amp; Status</legend>

            <div className="admin-channel-radio-grid">
              {CHANNEL_OPTIONS.map((channel) => {
                const Icon = channel.icon;
                const radioId = `${formId}-channel-${channel.value}`;
                return (
                  <div className="admin-channel-radio" key={channel.value}>
                    <input
                      id={radioId}
                      type="radio"
                      name="orderSource"
                      value={channel.value}
                      checked={orderSource === channel.value}
                      onChange={() => setOrderSource(channel.value)}
                    />
                    <label htmlFor={radioId}>
                      <Icon aria-hidden="true" />
                      <span>{channel.label}</span>
                    </label>
                  </div>
                );
              })}
            </div>

            <div className="admin-form-grid">
              <div className="admin-field">
                <label htmlFor={`${formId}-handle`}>
                  {orderSource === "instagram"
                    ? "Instagram @handle"
                    : orderSource === "whatsapp"
                      ? "WhatsApp chat label / ref"
                      : "Reference / source note"}
                </label>
                <input
                  id={`${formId}-handle`}
                  name="socialHandle"
                  type="text"
                  value={socialHandle}
                  onChange={(e) => setSocialHandle(e.target.value)}
                  placeholder={orderSource === "instagram" ? "@puchipuchi.fan" : "Optional chat reference"}
                  maxLength={100}
                />
              </div>

              <div className="admin-field">
                <label htmlFor={`${formId}-stage`}>Initial workshop stage</label>
                <select
                  id={`${formId}-stage`}
                  name="stage"
                  value={stage}
                  onChange={(e) => setStage(e.target.value)}
                >
                  {ORDER_STAGE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>

              <div className="admin-field">
                <label htmlFor={`${formId}-date`}>Order date</label>
                <input
                  id={`${formId}-date`}
                  name="orderDate"
                  type="date"
                  value={orderDate}
                  onChange={(e) => setOrderDate(e.target.value)}
                  required
                />
              </div>
            </div>
          </fieldset>

          {/* Section 2: Customer & Delivery */}
          <fieldset className="admin-dialog-section">
            <legend>Customer &amp; Delivery Address</legend>

            <div className="admin-form-grid">
              <div className="admin-field admin-form-wide">
                <label htmlFor={`${formId}-existing-user`}>Link existing customer account (optional)</label>
                <select
                  id={`${formId}-existing-user`}
                  name="linkedUserId"
                  value={linkedUserId}
                  onChange={(e) => handleLinkedCustomerChange(e.target.value)}
                >
                  <option value="">Guest / social order (no website account required)</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {getProfileName(c)} {c.email ? `(${c.email})` : ""} {c.phone ? `· ${c.phone}` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="admin-field">
                <label htmlFor={`${formId}-cust-name`}>
                  Customer full name <span aria-hidden="true">*</span>
                </label>
                <input
                  id={`${formId}-cust-name`}
                  name="customerName"
                  type="text"
                  autoComplete="name"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  required
                  autoFocus
                />
              </div>

              <div className="admin-field">
                <label htmlFor={`${formId}-cust-phone`}>Phone / WhatsApp number</label>
                <input
                  id={`${formId}-cust-phone`}
                  name="customerPhone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                />
              </div>

              <div className="admin-field admin-form-wide">
                <label htmlFor={`${formId}-cust-email`}>Email (optional)</label>
                <input
                  id={`${formId}-cust-email`}
                  name="customerEmail"
                  type="email"
                  autoComplete="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="customer@example.com"
                />
              </div>

              <div className="admin-field admin-form-wide">
                <label htmlFor={`${formId}-addr1`}>Address line 1</label>
                <input
                  id={`${formId}-addr1`}
                  name="addressLine1"
                  type="text"
                  autoComplete="address-line1"
                  value={addressLine1}
                  onChange={(e) => setAddressLine1(e.target.value)}
                  placeholder="House / flat, building, street"
                />
              </div>

              <div className="admin-field">
                <label htmlFor={`${formId}-addr2`}>Address line 2 / landmark</label>
                <input
                  id={`${formId}-addr2`}
                  name="addressLine2"
                  type="text"
                  autoComplete="address-line2"
                  value={addressLine2}
                  onChange={(e) => setAddressLine2(e.target.value)}
                />
              </div>

              <div className="admin-field">
                <label htmlFor={`${formId}-city`}>City</label>
                <input
                  id={`${formId}-city`}
                  name="city"
                  type="text"
                  autoComplete="address-level2"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
              </div>

              <div className="admin-field">
                <label htmlFor={`${formId}-state`}>State</label>
                <input
                  id={`${formId}-state`}
                  name="state"
                  type="text"
                  autoComplete="address-level1"
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                />
              </div>

              <div className="admin-field">
                <label htmlFor={`${formId}-pincode`}>PIN / postal code</label>
                <input
                  id={`${formId}-pincode`}
                  name="pincode"
                  type="text"
                  inputMode="numeric"
                  autoComplete="postal-code"
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                />
              </div>

              <div className="admin-field admin-form-wide">
                <label htmlFor={`${formId}-delivery-notes`}>Delivery notes</label>
                <input
                  id={`${formId}-delivery-notes`}
                  name="deliveryNotes"
                  type="text"
                  value={deliveryNotes}
                  onChange={(e) => setDeliveryNotes(e.target.value)}
                  placeholder="Optional delivery instructions"
                />
              </div>
            </div>
          </fieldset>

          {/* Section 3: Order Items */}
          <fieldset className="admin-dialog-section">
            <div className="admin-dialog-section-head">
              <legend>Items &amp; Personalization</legend>
              <button
                type="button"
                className="admin-btn-ghost-sm"
                onClick={addLine}
                disabled={catalogLoading}
              >
                <LuPlus aria-hidden="true" />
                <span>Add item</span>
              </button>
            </div>

            {catalogLoading ? (
              <p className="admin-empty-panel">Loading product catalog...</p>
            ) : (
              <div className="admin-dialog-items">
                {lines.map((line, index) => {
                  const selectedProduct = productsById.get(line.productId);
                  const variants = selectedProduct?.product_variants || [];

                  return (
                    <div className="admin-dialog-item-card" key={line.key}>
                      <div className="admin-dialog-item-head">
                        <strong>Item {index + 1}</strong>
                        {lines.length > 1 && (
                          <button
                            type="button"
                            className="admin-dialog-remove-btn"
                            onClick={() => removeLine(line.key)}
                            aria-label={`Remove item ${index + 1}`}
                          >
                            <LuTrash2 aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      <div className="admin-form-grid">
                        <div className="admin-field">
                          <label htmlFor={`${formId}-prod-${line.key}`}>Product</label>
                          <select
                            id={`${formId}-prod-${line.key}`}
                            value={line.productId}
                            onChange={(e) => handleProductSelect(line.key, e.target.value)}
                            required
                          >
                            <option value="">Choose product</option>
                            {products.map((product) => (
                              <option key={product.id} value={product.id}>
                                {product.name}{product.is_active === false ? " (Hidden)" : ""}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="admin-field">
                          <label htmlFor={`${formId}-var-${line.key}`}>Variant / size</label>
                          <select
                            id={`${formId}-var-${line.key}`}
                            value={line.variantId}
                            onChange={(e) => handleVariantSelect(line.key, line.productId, e.target.value)}
                          >
                            {variants.length === 0 ? (
                              <option value="">No variants</option>
                            ) : (
                              variants.map((variant) => (
                                <option key={variant.id} value={variant.id}>
                                  {variant.name || "Standard"} · Stock: {variant.stock ?? 0}
                                </option>
                              ))
                            )}
                          </select>
                        </div>

                        <div className="admin-field">
                          <label htmlFor={`${formId}-qty-${line.key}`}>Quantity</label>
                          <input
                            id={`${formId}-qty-${line.key}`}
                            type="number"
                            min="1"
                            step="1"
                            value={line.quantity}
                            onChange={(e) => updateLine(line.key, { quantity: e.target.value })}
                            required
                          />
                        </div>

                        <div className="admin-field">
                          <label htmlFor={`${formId}-price-${line.key}`}>Base price (₹)</label>
                          <input
                            id={`${formId}-price-${line.key}`}
                            type="number"
                            min="1"
                            step="0.01"
                            value={line.unitPriceRupees}
                            onChange={(e) => updateLine(line.key, { unitPriceRupees: e.target.value })}
                            placeholder="499"
                            required
                          />
                        </div>

                        <div className="admin-field">
                          <label htmlFor={`${formId}-texttype-${line.key}`}>Name option</label>
                          <select
                            id={`${formId}-texttype-${line.key}`}
                            value={line.customTextType}
                            onChange={(e) => updateLine(line.key, { customTextType: e.target.value })}
                          >
                            <option value="none">No custom text</option>
                            <option value="name">Custom name (Free)</option>
                            <option value="name_plate">Name plate (+₹100)</option>
                          </select>
                        </div>

                        <div className="admin-field">
                          <label htmlFor={`${formId}-basetext-${line.key}`}>Custom name / text</label>
                          <input
                            id={`${formId}-basetext-${line.key}`}
                            type="text"
                            maxLength={40}
                            disabled={line.customTextType === "none"}
                            value={line.baseText}
                            onChange={(e) => updateLine(line.key, { baseText: e.target.value })}
                            placeholder={line.customTextType === "none" ? "Select a name option first" : "Text on base / plate"}
                          />
                        </div>

                        <div className="admin-field admin-form-wide">
                          <label htmlFor={`${formId}-img-${line.key}`}>Reference photo (upload or path/URL)</label>
                          <div className="admin-dialog-upload-row">
                            <input
                              id={`${formId}-img-${line.key}`}
                              type="text"
                              value={line.imageUrl}
                              onChange={(e) => updateLine(line.key, { imageUrl: e.target.value })}
                              placeholder="Upload image or paste path/URL"
                            />
                            <label className={`admin-file-upload-button ${line.uploading ? "is-disabled" : ""}`}>
                              <input
                                type="file"
                                accept="image/*"
                                disabled={line.uploading || submitting}
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  e.target.value = "";
                                  handleReferenceUpload(line.key, file);
                                }}
                              />
                              {line.uploading ? <LuUpload aria-hidden="true" /> : <LuImagePlus aria-hidden="true" />}
                              <span>{line.uploading ? "Uploading..." : "Upload"}</span>
                            </label>
                          </div>
                        </div>

                        <div className="admin-dialog-inline-checks admin-form-wide">
                          <label className="admin-check">
                            <input
                              type="checkbox"
                              checked={line.productBox}
                              onChange={(e) => updateLine(line.key, { productBox: e.target.checked })}
                            />
                            <span>Product gift box (+₹150)</span>
                          </label>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </fieldset>

          {/* Section 4: Shipping, Tracking & Final Total */}
          <fieldset className="admin-dialog-section">
            <legend>Shipping, Tracking &amp; Totals</legend>

            <div className="admin-form-grid">
              <div className="admin-field">
                <label htmlFor={`${formId}-ship-method`}>Shipping method</label>
                <select
                  id={`${formId}-ship-method`}
                  value={shippingMethod}
                  onChange={(e) => setShippingMethod(e.target.value)}
                >
                  <option value="standard">Standard (₹80 / free ≥ ₹1,000)</option>
                  <option value="priority">Priority (₹200)</option>
                </select>
              </div>

              <div className="admin-field">
                <label htmlFor={`${formId}-ship-fee`}>Shipping fee override (₹)</label>
                <input
                  id={`${formId}-ship-fee`}
                  type="number"
                  min="0"
                  step="1"
                  value={customShippingRupees}
                  onChange={(e) => setCustomShippingRupees(e.target.value)}
                  placeholder={`Auto: ${currency.format(pricing.shippingPaise / 100)}`}
                />
              </div>

              <div className="admin-field">
                <label htmlFor={`${formId}-craft-speed`}>Crafting speed</label>
                <select
                  id={`${formId}-craft-speed`}
                  value={craftingSpeed}
                  onChange={(e) => setCraftingSpeed(e.target.value)}
                >
                  <option value="standard">Standard ({dispatchLabel})</option>
                  <option value="priority">Priority (+50%)</option>
                </select>
              </div>

              <div className="admin-field">
                <label htmlFor={`${formId}-total-override`}>Final total override (₹)</label>
                <input
                  id={`${formId}-total-override`}
                  type="number"
                  min="0"
                  step="1"
                  value={customTotalRupees}
                  onChange={(e) => setCustomTotalRupees(e.target.value)}
                  placeholder={`Auto: ${currency.format(pricing.calculatedTotalPaise / 100)}`}
                />
              </div>

              <div className="admin-field">
                <label htmlFor={`${formId}-tracking-id`}>Tracking ID (optional)</label>
                <input
                  id={`${formId}-tracking-id`}
                  type="text"
                  value={trackingId}
                  onChange={(e) => setTrackingId(e.target.value)}
                  placeholder="AWB / consignment number"
                />
              </div>

              <div className="admin-field">
                <label htmlFor={`${formId}-carrier`}>Carrier</label>
                <select
                  id={`${formId}-carrier`}
                  value={trackingCarrier}
                  onChange={(e) => setTrackingCarrier(e.target.value)}
                >
                  {ORDER_TRACKING_CARRIERS.map((carrier) => (
                    <option key={carrier.value} value={carrier.value}>{carrier.label}</option>
                  ))}
                </select>
              </div>

              <div className="admin-field admin-form-wide">
                <label htmlFor={`${formId}-notes`}>Internal / DM notes</label>
                <textarea
                  id={`${formId}-notes`}
                  rows={2}
                  maxLength={600}
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  placeholder="Paid via UPI / Instagram screenshot verified / custom pose notes..."
                />
              </div>
            </div>

            <div className="admin-dialog-inline-checks">
              <label className="admin-check">
                <input
                  type="checkbox"
                  checked={hasInsurance}
                  onChange={(e) => setHasInsurance(e.target.checked)}
                />
                <span>Shipping Armor Guarantee (+₹100)</span>
              </label>

              <label className="admin-check">
                <input
                  type="checkbox"
                  checked={deductStock}
                  onChange={(e) => setDeductStock(e.target.checked)}
                />
                <span>Deduct variant stock from catalog</span>
              </label>
            </div>

            <div className="admin-order-total-banner">
              <div>
                <span>Items: {currency.format(pricing.itemsSubtotalPaise / 100)}</span>
                <span>Shipping: {currency.format(pricing.shippingPaise / 100)}</span>
                {pricing.insurancePaise > 0 && (
                  <span>Armor: {currency.format(pricing.insurancePaise / 100)}</span>
                )}
                {pricing.craftingSpeedFeePaise > 0 && (
                  <span>Priority Craft: {currency.format(pricing.craftingSpeedFeePaise / 100)}</span>
                )}
              </div>
              <strong>Total: {currency.format(pricing.finalTotalPaise / 100)}</strong>
            </div>
          </fieldset>

          {error && (
            <p className="admin-form-error text-error" role="alert">
              {error}
            </p>
          )}

          <div className="admin-dialog-actions">
            <button
              type="button"
              className="secondary"
              onClick={handleClose}
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="admin-add-product"
              disabled={submitting || lines.some((l) => l.uploading)}
            >
              <LuCheck aria-hidden="true" />
              <span>{submitting ? "Creating order..." : `Create Order (${currency.format(pricing.finalTotalPaise / 100)})`}</span>
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}

export default AddOrderModal;
