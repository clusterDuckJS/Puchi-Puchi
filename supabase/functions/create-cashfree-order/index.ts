import { serve } from "https://deno.land/std@0.224.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.99.3"

const ALLOWED_ORIGINS = new Set([
  "https://puchipuchi.in",
  "https://www.puchipuchi.in",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
])

const getCorsHeaders = (origin?: string | null) => ({
  "Access-Control-Allow-Origin": origin && ALLOWED_ORIGINS.has(origin) ? origin : "https://puchipuchi.in",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
})

const SHIPPING_OPTIONS = {
  standard: 8000,
  priority: 20000,
}

const INSURANCE_AMOUNT = 10000
const NAME_PLATE_FEE = 10000
const PRODUCT_BOX_FEE = 15000
const PRIORITY_CRAFTING_MULTIPLIER = 0.5
const FREE_STANDARD_SHIPPING_THRESHOLD = 100000
const DEFAULT_SITE_URL = "https://puchipuchi.in"

const resolveSafeSiteUrl = (envSiteUrl?: string | null, originHeader?: string | null) => {
  if (envSiteUrl) return envSiteUrl

  if (originHeader) {
    try {
      const parsed = new URL(originHeader)
      const isAllowed =
        ALLOWED_ORIGINS.has(parsed.origin) ||
        parsed.hostname === "localhost" ||
        parsed.hostname === "127.0.0.1"

      if (isAllowed) return parsed.origin
    } catch {
      // Ignore malformed Origin headers and fall back to production domain.
    }
  }

  return DEFAULT_SITE_URL
}

const getAuthoritativeVariantPrice = (variant: { price?: number | null; discount_price?: number | null } | null) => {
  const regularPrice = Number(variant?.price)
  const validRegularPrice = Number.isFinite(regularPrice) && regularPrice > 0 ? Math.round(regularPrice) : 0
  const discountPrice = Number(variant?.discount_price)

  if (
    Number.isFinite(discountPrice) &&
    discountPrice > 0 &&
    (validRegularPrice === 0 || discountPrice < validRegularPrice)
  ) {
    return Math.round(discountPrice)
  }

  return validRegularPrice
}

const buildJsonResponse = (body: Record<string, unknown>, status = 200, origin?: string | null) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...getCorsHeaders(origin),
      "Content-Type": "application/json",
    },
  })

const getCashfreeErrorMessage = (data: Record<string, unknown>) => {
  if (typeof data.message === "string") return data.message
  if (typeof data.error === "string") return data.error
  if (typeof data.type === "string") return data.type

  return "Cashfree order creation failed."
}

const normalizePhone = (phone?: string | null) => {
  const digits = phone?.replace(/\D/g, "") || ""

  if (digits.length === 12 && digits.startsWith("91")) {
    return digits.slice(2)
  }

  return digits
}

serve(async (request) => {
  const origin = request.headers.get("origin")
  const jsonResponse = (body: Record<string, unknown>, status = 200) =>
    buildJsonResponse(body, status, origin)

  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: getCorsHeaders(origin) })
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405)
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")
  const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
  const cashfreeAppId = Deno.env.get("CASHFREE_APP_ID")
  const cashfreeSecretKey = Deno.env.get("CASHFREE_SECRET_KEY")
  const cashfreeApiVersion = Deno.env.get("CASHFREE_API_VERSION") || "2025-01-01"
  const cashfreeBaseUrl = Deno.env.get("CASHFREE_BASE_URL") || "https://api.cashfree.com/pg"
  const siteUrl = resolveSafeSiteUrl(Deno.env.get("SITE_URL"), request.headers.get("origin"))
  const cashfreeWebhookUrl = Deno.env.get("CASHFREE_WEBHOOK_URL") ||
    `${supabaseUrl?.replace(/\/$/, "")}/functions/v1/cashfree-webhook`

  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceRoleKey) {
    return jsonResponse({ error: "Supabase function secrets are missing." }, 500)
  }

  if (!cashfreeAppId || !cashfreeSecretKey) {
    return jsonResponse({ error: "Cashfree credentials are missing." }, 500)
  }

  const serviceClient = createClient(supabaseUrl, supabaseServiceRoleKey)
  const { data: storeSettingsRow, error: storeSettingsError } = await serviceClient
    .from("store_settings")
    .select("store_paused, store_reopen_date")
    .eq("id", "default")
    .maybeSingle()

  const storePausedEnv = Deno.env.get("STORE_PAUSED")
  const isStorePaused = !storeSettingsError && storeSettingsRow
    ? Boolean(storeSettingsRow.store_paused)
    : storePausedEnv === "true"

  if (isStorePaused) {
    const reopenLabel = typeof storeSettingsRow?.store_reopen_date === "string" &&
      storeSettingsRow.store_reopen_date.trim() &&
      storeSettingsRow.store_reopen_date.trim().toLowerCase() !== "soon"
      ? `until ${storeSettingsRow.store_reopen_date.trim()}`
      : "right now"

    return jsonResponse({
      error: `Our tiny workshop is currently paused ${reopenLabel}.`,
    }, 503)
  }

  const authorization = request.headers.get("Authorization")

  if (!authorization) {
    return jsonResponse({ error: "Please log in before checkout." }, 401)
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: { Authorization: authorization },
    },
  })
  const { data: userData, error: userError } = await userClient.auth.getUser()

  if (userError || !userData.user) {
    return jsonResponse({ error: "Please log in before checkout." }, 401)
  }

  const user = userData.user
  const body = await request.json().catch(() => ({}))
  const orderId = typeof body.orderId === "string" ? body.orderId : ""
  const addressId = typeof body.addressId === "string" ? body.addressId : ""
  const shippingMethod = body.shippingMethod === "priority" ? "priority" : "standard"
  const hasInsurance = body.hasInsurance === true
  const craftingSpeed = body.craftingSpeed === "priority" ? "priority" : "standard"

  if (!orderId) {
    return jsonResponse({ error: "Cart order is missing." }, 400)
  }

  if (!addressId) {
    return jsonResponse({ error: "Please select a delivery address before checkout." }, 400)
  }

  const { data: order, error: orderError } = await serviceClient
    .from("orders")
    .select("id, user_id, status")
    .eq("id", orderId)
    .eq("user_id", user.id)
    .eq("status", "pending")
    .single()

  if (orderError || !order) {
    return jsonResponse({ error: "We could not find your pending cart." }, 404)
  }

  const { data: items, error: itemsError } = await serviceClient
    .from("order_items")
    .select(`
      id,
      quantity,
      price,
      variant_id,
      products (
        name,
        is_custom,
        category,
        categories,
        is_active,
        allow_custom_name,
        allow_name_plate,
        allow_product_box,
        add_ons
      ),
      product_variants (
        name,
        price,
        discount_price,
        stock,
        is_active
      ),
      custom_uploads (
        id,
        base_text,
        base_fee,
        custom_text_type,
        product_box,
        selected_add_ons
      )
    `)
    .eq("order_id", order.id)

  if (itemsError) {
    return jsonResponse({ error: "We could not read your cart items." }, 500)
  }

  const isCustomProductRecord = (product?: {
    is_custom?: boolean | null
    category?: string | null
    categories?: string[] | string | null
  } | null) => {
    if (!product) return false
    if (product.is_custom === true) return true
    const rawCategories = Array.isArray(product.categories)
      ? product.categories.join(" ")
      : String(product.categories || "")
    const combined = `${product.category || ""} ${rawCategories}`.toLowerCase().replace(/[^a-z0-9]/g, "")
    return combined.includes("madejustforyou")
  }

  const variantQuantities = new Map<string, {
    quantity: number
    stock: number
    isCustom: boolean
    isActive: boolean
    name: string
  }>()

  let subtotal = 0
  let hasCustomItems = false
  let customItemsQuantity = 0
  let pricesUpdated = false

  for (const item of items || []) {
    if (!item.variant_id) continue

    const variant = Array.isArray(item.product_variants)
      ? item.product_variants[0]
      : item.product_variants
    const product = Array.isArray(item.products)
      ? item.products[0]
      : item.products
    const customUpload = Array.isArray(item.custom_uploads)
      ? item.custom_uploads[0]
      : item.custom_uploads
    const itemName = [product?.name, variant?.name].filter(Boolean).join(" - ") || "This item"
    const quantity = Math.max(0, Number(item.quantity) || 0)

    if (quantity <= 0) {
      return jsonResponse({ error: `${itemName} has an invalid quantity.` }, 400)
    }

    const baseVariantPrice = getAuthoritativeVariantPrice(variant)

    if (product?.is_active === false || variant?.is_active === false || baseVariantPrice <= 0) {
      return jsonResponse({ error: `${itemName} is no longer available.` }, 400)
    }

    type ProductAddOnRecord = {
      id?: string
      label?: string
      price?: number
      requires_text?: boolean
    }
    const configuredAddOns: ProductAddOnRecord[] = Array.isArray(product?.add_ons)
      ? product.add_ons
      : [
          ...(product?.allow_name_plate === true ? [{ id: "name_plate", label: "Add name plate", price: NAME_PLATE_FEE, requires_text: true }] : []),
          ...(product?.allow_custom_name === true ? [{ id: "custom_name", label: "Add name on base", price: 0, requires_text: true }] : []),
          ...(product?.allow_product_box === true ? [{ id: "product_box", label: "Add gift / product box", price: PRODUCT_BOX_FEE, requires_text: false }] : []),
        ]

    const selectedAddOns = Array.isArray(customUpload?.selected_add_ons)
      ? customUpload.selected_add_ons
      : []

    let authoritativeAddOnFee = 0

    if (selectedAddOns.length > 0) {
      const seenSelected = new Set<string>()
      for (const selected of selectedAddOns) {
        const selectedId = String(selected?.id || "")
        const selectedLabel = String(selected?.label || "").trim().toLowerCase()
        const matched = configuredAddOns.find((cfg) => (
          (selectedId && String(cfg?.id || "") === selectedId) ||
          (selectedLabel && String(cfg?.label || "").trim().toLowerCase() === selectedLabel)
        ))
        if (!matched) {
          const missingLabel = String(selected?.label || selected?.id || "add-on")
          return jsonResponse({
            error: `The "${missingLabel}" option for ${itemName} is no longer available. Please remove it from your cart and re-add the item.`,
          }, 400)
        }
        const dedupeKey = String(matched.id || matched.label || "")
        if (seenSelected.has(dedupeKey)) continue
        seenSelected.add(dedupeKey)
        const cfgPrice = Number(matched.price ?? 0)
        if (Number.isFinite(cfgPrice) && cfgPrice > 0) {
          authoritativeAddOnFee += Math.round(cfgPrice)
        }
      }
    } else {
      const hasNamePlate = Boolean(
        customUpload?.base_text &&
        customUpload?.custom_text_type === "name_plate" &&
        (product?.allow_name_plate === true || configuredAddOns.some((a) => a.id === "name_plate")),
      )
      const hasProductBox = Boolean(
        customUpload?.product_box === true &&
        (product?.allow_product_box === true || configuredAddOns.some((a) => a.id === "product_box")),
      )
      const namePlatePrice = Number(configuredAddOns.find((a) => a.id === "name_plate")?.price ?? NAME_PLATE_FEE)
      const productBoxPrice = Number(configuredAddOns.find((a) => a.id === "product_box")?.price ?? PRODUCT_BOX_FEE)
      authoritativeAddOnFee =
        (hasNamePlate ? Math.max(0, Math.round(namePlatePrice)) : 0) +
        (hasProductBox ? Math.max(0, Math.round(productBoxPrice)) : 0)
    }

    const authoritativeUnitPrice = baseVariantPrice + authoritativeAddOnFee

    if (item.price !== authoritativeUnitPrice) {
      pricesUpdated = true
      const { error: priceSyncError } = await serviceClient
        .from("order_items")
        .update({ price: authoritativeUnitPrice })
        .eq("id", item.id)

      if (priceSyncError) {
        return jsonResponse({ error: "We could not verify item pricing." }, 500)
      }
    }

    if (customUpload?.id && customUpload.base_fee !== authoritativeAddOnFee) {
      const { error: feeSyncError } = await serviceClient
        .from("custom_uploads")
        .update({ base_fee: authoritativeAddOnFee })
        .eq("id", customUpload.id)

      if (feeSyncError) {
        return jsonResponse({ error: "We could not verify personalization pricing." }, 500)
      }
    }

    subtotal += quantity * authoritativeUnitPrice

    const isCustomItem = isCustomProductRecord(product)
    if (isCustomItem) {
      hasCustomItems = true
      customItemsQuantity += quantity
    }

    const current = variantQuantities.get(item.variant_id)

    variantQuantities.set(item.variant_id, {
      quantity: (current?.quantity || 0) + quantity,
      stock: Math.max(0, Number(variant?.stock) || 0),
      isCustom: isCustomItem,
      isActive: product?.is_active !== false && variant?.is_active !== false,
      name: itemName,
    })
  }

  if (pricesUpdated) {
    return jsonResponse({
      error: "Prices for one or more items in your cart have changed. Please review your updated cart total and try checkout again.",
    }, 409)
  }

  if (hasCustomItems) {
    const { data: availability, error: availabilityError } = await serviceClient.rpc("get_custom_order_availability")
    if (availabilityError || !availability) {
      console.error("Custom order availability check failed:", availabilityError)
      return jsonResponse({ error: "Could not verify monthly custom order capacity right now. Please try again in a moment." }, 503)
    }

    const remainingSlots = Math.max(0, Number(availability.remaining_slots ?? 0))
    if (remainingSlots <= 0) {
      return jsonResponse({ error: "Custom order slots are full for this month." }, 400)
    }

    if (customItemsQuantity > remainingSlots) {
      return jsonResponse({
        error: `We can only accommodate ${remainingSlots} more custom ${remainingSlots === 1 ? "order" : "orders"} this month. Please adjust your cart quantity.`,
      }, 400)
    }
  }

  for (const item of variantQuantities.values()) {
    if (!item.isActive) {
      return jsonResponse({ error: `${item.name} is no longer available.` }, 400)
    }

    if (item.isCustom) {
      continue
    }

    if (item.stock <= 0) {
      return jsonResponse({ error: `${item.name} is out of stock.` }, 400)
    }

    if (item.quantity > item.stock) {
      return jsonResponse({
        error: `${item.name} only has ${item.stock} ${item.stock === 1 ? "item" : "items"} left.`,
      }, 400)
    }
  }

  if (subtotal <= 0) {
    return jsonResponse({ error: "Your cart is empty." }, 400)
  }

  const { data: address, error: addressError } = await serviceClient
    .from("user_addresses")
    .select("id, label, full_name, phone, address_line1, address_line2, city, state, pincode, country, delivery_notes")
    .eq("id", addressId)
    .eq("user_id", user.id)
    .single()

  if (addressError || !address) {
    return jsonResponse({ error: "Please select a valid delivery address." }, 400)
  }

  const shipping =
    shippingMethod === "standard" && subtotal >= FREE_STANDARD_SHIPPING_THRESHOLD
      ? 0
      : SHIPPING_OPTIONS[shippingMethod]
  const insurance = hasInsurance ? INSURANCE_AMOUNT : 0
  const craftingSpeedFee =
    craftingSpeed === "priority" ? Math.round(subtotal * PRIORITY_CRAFTING_MULTIPLIER) : 0
  const total = subtotal + shipping + insurance + craftingSpeedFee

  const { data: profile, error: profileError } = await serviceClient
    .from("profiles")
    .select("email, first_name, last_name, phone")
    .eq("id", user.id)
    .single()

  if (profileError || !profile) {
    return jsonResponse({ error: "Please complete your profile before checkout." }, 400)
  }

  const customerPhone = normalizePhone(
    address.phone ||
      profile.phone ||
      (typeof user.user_metadata?.phone === "string" ? user.user_metadata.phone : null) ||
      user.phone,
  )

  if (customerPhone.length < 10) {
    return jsonResponse({ error: "Please add a valid phone number in your profile." }, 400)
  }

  const profileName = [profile.first_name, profile.last_name].filter(Boolean).join(" ")
  const customerName = address.full_name || profileName
  const customerEmail = profile.email || user.email || null
  const cashfreeOrderId = `puchi_${order.id.replaceAll("-", "")}_${Date.now()}`
  const cashfreePayload = {
    order_id: cashfreeOrderId,
    order_amount: Number((total / 100).toFixed(2)),
    order_currency: "INR",
    customer_details: {
      customer_id: user.id,
      customer_name: customerName,
      customer_email: customerEmail,
      customer_phone: customerPhone,
    },
    order_meta: {
      return_url: `${siteUrl.replace(/\/$/, "")}/payment-status?order_id={order_id}`,
      notify_url: cashfreeWebhookUrl,
    },
    order_note: "Puchi Puchi cart checkout",
    order_tags: {
      supabase_order_id: order.id,
      shipping_method: shippingMethod,
      insurance: hasInsurance ? "yes" : "no",
      crafting_speed: craftingSpeed,
      address_id: address.id,
      delivery_pincode: address.pincode,
    },
  }

  const cashfreeResponse = await fetch(`${cashfreeBaseUrl}/orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-version": cashfreeApiVersion,
      "x-client-id": cashfreeAppId,
      "x-client-secret": cashfreeSecretKey,
      "x-idempotency-key": cashfreeOrderId,
    },
    body: JSON.stringify(cashfreePayload),
  })

  const cashfreeData = await cashfreeResponse.json().catch(() => ({}))

  if (!cashfreeResponse.ok) {
    return jsonResponse(
      {
        error: getCashfreeErrorMessage(cashfreeData),
        cashfree: cashfreeData,
      },
      cashfreeResponse.status,
    )
  }

  if (!cashfreeData.order_id || !cashfreeData.payment_session_id) {
    return jsonResponse({ error: "Cashfree did not return a complete checkout session." }, 502)
  }

  const { error: checkoutDetailsError } = await serviceClient
    .from("orders")
    .update({
      customer_name: customerName || null,
      customer_email: customerEmail,
      customer_phone: customerPhone || null,
      total_amount: total,
      selected_address_id: address.id,
      delivery_address: {
        label: address.label,
        full_name: address.full_name,
        phone: address.phone,
        address_line1: address.address_line1,
        address_line2: address.address_line2,
        city: address.city,
        state: address.state,
        pincode: address.pincode,
        country: address.country,
        delivery_notes: address.delivery_notes,
      },
      shipping_method: shippingMethod,
      shipping_amount: shipping,
      has_insurance: hasInsurance,
      insurance_amount: insurance,
      crafting_speed: craftingSpeed,
      crafting_speed_fee: craftingSpeedFee,
      cashfree_order_id: cashfreeData.order_id,
      cashfree_payment_status: "ACTIVE",
      checkout_started_at: new Date().toISOString(),
    })
    .eq("id", order.id)

  if (checkoutDetailsError) {
    console.error("Checkout detail save error:", checkoutDetailsError)

    return jsonResponse({
      error: "We could not save your checkout details. Please try again before payment.",
    }, 500)
  }

  return jsonResponse({
    order_id: cashfreeData.order_id,
    payment_session_id: cashfreeData.payment_session_id,
  })
})
