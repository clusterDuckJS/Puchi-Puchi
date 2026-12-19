import { CUSTOM_UPLOADS_BUCKET, extractCustomUploadPath } from "./customUploads"
import { convertImageToWebp } from "./images"
import { isCustomProduct, parseListField } from "./products"
import { fetchStoreSettings } from "./storeSettings"
import { supabase } from "./supabase"

export const CART_UPDATED_EVENT = "puchi-cart-updated"
export const CART_SYNC_PING_KEY = "puchi-cart-ping"
export const CUSTOM_NOTES_MAX_LENGTH = 500
export const CUSTOM_BASE_FEE = 10000
export const GIFT_BOX_FEE = 15000
export const INSURANCE_AMOUNT = 10000
export const PRIORITY_CRAFTING_MULTIPLIER = 0.5
export const FREE_STANDARD_SHIPPING_THRESHOLD = 100000

export const SHIPPING_OPTIONS = {
  standard: {
    label: "Standard Delivery",
    subtitle: "3-6 days",
    price: 8000,
  },
  priority: {
    label: "Priority Delivery",
    subtitle: "2-3 days",
    price: 20000,
  },
}

export const formatCartPrice = (amount = 0) =>
  `\u20b9${((amount || 0) / 100).toLocaleString("en-IN")}`

export const parseCartListField = parseListField

export const notifyCartUpdated = () => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CART_UPDATED_EVENT))
    try {
      window.localStorage.setItem(CART_SYNC_PING_KEY, String(Date.now()))
    } catch {
      // Ignore storage quota errors.
    }
  }
}

export const getCurrentUserId = async () => {
  const { data, error } = await supabase.auth.getSession()

  if (error) throw error

  return data.session?.user?.id || null
}

export const getPendingOrder = async (userId) => {
  if (!userId) return null

  const { data, error } = await supabase
    .from("orders")
    .select("id, total_amount, status, created_at")
    .eq("user_id", userId)
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) throw error

  return data
}

export const getOrCreatePendingOrder = async (userId) => {
  const existingOrder = await getPendingOrder(userId)

  if (existingOrder) return existingOrder

  const { data, error } = await supabase
    .from("orders")
    .insert({
      user_id: userId,
      total_amount: 0,
      status: "pending",
    })
    .select("id, total_amount, status, created_at")
    .single()

  if (error) throw error

  return data
}

export const recalculateOrderTotal = async (orderId) => {
  const { data, error } = await supabase
    .from("order_items")
    .select("quantity, price")
    .eq("order_id", orderId)

  if (error) throw error

  const total = (data || []).reduce(
    (sum, item) => sum + (item.quantity || 0) * (item.price || 0),
    0,
  )

  const { error: updateError } = await supabase
    .from("orders")
    .update({ total_amount: total })
    .eq("id", orderId)

  if (updateError) throw updateError

  return total
}

const getVariantAvailabilityInfo = async (variantId) => {
  const { data, error } = await supabase
    .from("product_variants")
    .select(`
      stock,
      is_active,
      products (
        is_custom,
        category,
        categories
      )
    `)
    .eq("id", variantId)
    .single()

  if (error) throw error

  if (!data || data.is_active === false) {
    throw new Error("Please choose an available product variant.")
  }

  const product = Array.isArray(data.products) ? data.products[0] : data.products

  return {
    isCustom: isCustomProduct(product),
    stock: Math.max(0, Number(data.stock) || 0),
  }
}

const getOrderVariantQuantity = async ({ orderId, variantId, exceptItemId = null }) => {
  let query = supabase
    .from("order_items")
    .select("id, quantity")
    .eq("order_id", orderId)
    .eq("variant_id", variantId)

  if (exceptItemId) {
    query = query.neq("id", exceptItemId)
  }

  const { data, error } = await query

  if (error) throw error

  return (data || []).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0)
}

const getOrderCustomQuantity = async ({ orderId, exceptItemId = null }) => {
  let query = supabase
    .from("order_items")
    .select(`
      id,
      quantity,
      products (
        is_custom,
        category,
        categories
      )
    `)
    .eq("order_id", orderId)

  if (exceptItemId) {
    query = query.neq("id", exceptItemId)
  }

  const { data, error } = await query

  if (error) throw error

  return (data || []).reduce((sum, item) => {
    const product = Array.isArray(item.products) ? item.products[0] : item.products
    if (!isCustomProduct(product)) return sum
    return sum + Math.max(0, Number(item.quantity) || 0)
  }, 0)
}

const CUSTOM_UPLOAD_ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
])
const CUSTOM_UPLOAD_EXT_BY_TYPE = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/gif", "gif"],
  ["image/heic", "heic"],
  ["image/heif", "heif"],
])
const CUSTOM_UPLOAD_ALLOWED_EXTS = new Set(["jpg", "jpeg", "png", "webp", "gif", "heic", "heif"])

const assertVariantStockAvailable = async ({ orderId, variantId, quantity, exceptItemId = null }) => {
  const { isCustom, stock } = await getVariantAvailabilityInfo(variantId)

  if (isCustom) {
    const settings = await fetchStoreSettings({ forceRefresh: true })
    const remainingSlots = Math.max(0, Number(settings?.remainingSlots ?? 0))

    if (remainingSlots <= 0) {
      throw new Error("Custom order slots are full for this month.")
    }

    const existingCustomQuantity = await getOrderCustomQuantity({ orderId, exceptItemId })
    const nextQuantity = existingCustomQuantity + Math.max(0, Number(quantity) || 0)
    if (nextQuantity > remainingSlots) {
      throw new Error(
        `We can accommodate ${remainingSlots} more custom ${remainingSlots === 1 ? "order" : "orders"} this month.`,
      )
    }

    return
  }

  if (stock <= 0) {
    throw new Error("This variant is out of stock.")
  }

  const existingQuantity = await getOrderVariantQuantity({ orderId, variantId, exceptItemId })
  const requestedQuantity = existingQuantity + Math.max(0, Number(quantity) || 0)

  if (requestedQuantity > stock) {
    throw new Error(`Only ${stock} ${stock === 1 ? "item is" : "items are"} available.`)
  }
}

export const addItemToCart = async ({
  userId,
  productId,
  variantId,
  quantity,
  price,
  customImageUrl,
  whatsappNumber = "",
  customerNotes = "",
  customBaseText = "",
  customBaseFee = 0,
  customTextType = null,
  addProductBox = false,
  selectedAddOns = [],
}) => {
  if (!userId) {
    throw new Error("Please log in before adding items to your cart.")
  }

  if (!productId || !variantId || !price) {
    throw new Error("Please choose an available product variant.")
  }

  const order = await getOrCreatePendingOrder(userId)
  const nextQuantity = Math.max(1, Number(quantity) || 1)

  await assertVariantStockAvailable({
    orderId: order.id,
    variantId,
    quantity: nextQuantity,
  })

  const hasCustomUpload = Boolean(customImageUrl)
  const normalizedWhatsAppNumber = whatsappNumber.trim().slice(0, 32)
  const normalizedCustomerNotes = String(customerNotes || "").trim().slice(0, CUSTOM_NOTES_MAX_LENGTH)
  const normalizedAddOns = (Array.isArray(selectedAddOns) ? selectedAddOns : [])
    .filter((addon) => addon && (addon.id || addon.label))
    .map((addon) => {
      const imageUrl = addon.image_url ? String(addon.image_url).trim().slice(0, 2048) : ""
      return {
        id: String(addon.id || ""),
        label: String(addon.label || "Add-on").trim().slice(0, 80),
        price: Math.max(0, Math.round(Number(addon.price) || 0)),
        text: addon.text ? String(addon.text).trim().slice(0, 40) : null,
        ...(imageUrl ? { image_url: imageUrl } : {}),
      }
    })

  const hasDynamicAddOns = normalizedAddOns.length > 0
  const textAddOn = normalizedAddOns.find((addon) => Boolean(addon.text))
  const boxAddOn = normalizedAddOns.find(
    (addon) => addon.id === "product_box" || addon.label.toLowerCase().includes("box"),
  )

  const normalizedBaseText = hasDynamicAddOns
    ? (textAddOn?.text || "")
    : customBaseText.trim().slice(0, 40)
  const baseFee = hasDynamicAddOns
    ? normalizedAddOns.reduce((sum, addon) => sum + addon.price, 0)
    : (normalizedBaseText ? Number(customBaseFee) || 0 : 0) + (addProductBox ? GIFT_BOX_FEE : 0)
  const normalizedTextType = hasDynamicAddOns
    ? (textAddOn ? (textAddOn.id === "name_plate" || textAddOn.price > 0 ? "name_plate" : "name") : null)
    : (normalizedBaseText && customTextType === "name_plate" ? "name_plate" : (normalizedBaseText ? "name" : null))
  const effectiveProductBox = hasDynamicAddOns ? Boolean(boxAddOn) : Boolean(addProductBox)
  const itemPrice = price + baseFee

  let cartItem = null

  if (!hasCustomUpload && !normalizedWhatsAppNumber && !normalizedCustomerNotes && !normalizedBaseText && !effectiveProductBox && !hasDynamicAddOns) {
    const { data: matchingItems, error: itemError } = await supabase
      .from("order_items")
      .select(`
        id,
        quantity,
        custom_uploads (
          id
        )
      `)
      .eq("order_id", order.id)
      .eq("product_id", productId)
      .eq("variant_id", variantId)

    if (itemError) throw itemError

    const existingItem = (matchingItems || []).find(
      (item) => !item.custom_uploads || item.custom_uploads.length === 0,
    )

    if (existingItem) {
      const { data, error } = await supabase
        .from("order_items")
        .update({
          quantity: (existingItem.quantity || 0) + nextQuantity,
          price: itemPrice,
        })
        .eq("id", existingItem.id)
        .select("id, order_id, product_id, variant_id, quantity, price")
        .single()

      if (error) throw error

      cartItem = data
    }
  }

  if (!cartItem) {
    const { data, error } = await supabase
      .from("order_items")
      .insert({
        order_id: order.id,
        product_id: productId,
        variant_id: variantId,
        quantity: nextQuantity,
        price: itemPrice,
      })
      .select("id, order_id, product_id, variant_id, quantity, price")
      .single()

    if (error) throw error

    cartItem = data
  }

  if (hasCustomUpload || normalizedWhatsAppNumber || normalizedCustomerNotes || normalizedBaseText || effectiveProductBox || hasDynamicAddOns) {
    const { error } = await supabase
      .from("custom_uploads")
      .insert({
        order_item_id: cartItem.id,
        image_url: customImageUrl || null,
        whatsapp_number: normalizedWhatsAppNumber || null,
        customer_notes: normalizedCustomerNotes || null,
        base_text: normalizedBaseText || null,
        base_fee: baseFee,
        custom_text_type: normalizedTextType,
        product_box: effectiveProductBox,
        selected_add_ons: normalizedAddOns,
        status: "pending",
      })

    if (error) {
      await supabase
        .from("order_items")
        .delete()
        .eq("id", cartItem.id)

      await recalculateOrderTotal(order.id)
      throw error
    }
  }

  await recalculateOrderTotal(order.id)
  notifyCartUpdated()

  return {
    order,
    item: cartItem,
  }
}

export const uploadCustomOrderImage = async ({ file, userId }) => {
  if (!file) {
    throw new Error("Please upload a reference image.")
  }

  const rawType = String(file.type || "").toLowerCase()
  const nameParts = String(file.name || "").split(".")
  const rawExt = nameParts.length > 1 ? nameParts.pop().toLowerCase() : ""

  if (!CUSTOM_UPLOAD_ALLOWED_TYPES.has(rawType) && !CUSTOM_UPLOAD_ALLOWED_EXTS.has(rawExt)) {
    throw new Error("Please upload a JPG, PNG, WEBP, GIF, or HEIC image.")
  }

  if (file.size > 15 * 1024 * 1024) {
    throw new Error("Image must be 15MB or smaller.")
  }

  let fileToUpload = file

  try {
    // Preserve full resolution and high detail for sculpting references;
    // only swap to WebP if it produces a smaller file without resizing.
    const converted = await convertImageToWebp(file, { maxDimension: null, quality: 0.94 })
    if (converted.size > 0 && converted.size < file.size) {
      fileToUpload = converted
    }
  } catch {
    // Keep original file for formats like HEIC/HEIF that the browser cannot decode.
  }

  const uploadNameParts = String(fileToUpload.name || "").split(".")
  const candidateExt = uploadNameParts.length > 1 ? uploadNameParts.pop().toLowerCase() : ""
  const extension = CUSTOM_UPLOAD_ALLOWED_EXTS.has(candidateExt)
    ? candidateExt
    : CUSTOM_UPLOAD_EXT_BY_TYPE.get(String(fileToUpload.type || rawType).toLowerCase()) || "jpg"
  const safeName = `${crypto.randomUUID()}.${extension}`
  const filePath = `${userId}/${safeName}`

  const { error } = await supabase.storage
    .from(CUSTOM_UPLOADS_BUCKET)
    .upload(filePath, fileToUpload, {
      cacheControl: "3600",
      contentType: fileToUpload.type || file.type || "image/jpeg",
      upsert: false,
    })

  if (error) throw error

  return {
    path: filePath,
    publicUrl: filePath,
  }
}

export const deleteCustomOrderImage = async (pathOrUrl) => {
  const path = extractCustomUploadPath(pathOrUrl)
  if (!path) return

  await supabase.storage.from(CUSTOM_UPLOADS_BUCKET).remove([path])
}

const getOrderItemCustomUploadPaths = async (itemId) => {
  const { data: uploads } = await supabase
    .from("custom_uploads")
    .select("image_url, selected_add_ons")
    .eq("order_item_id", itemId)

  const paths = new Set()
  for (const row of uploads || []) {
    const mainPath = extractCustomUploadPath(row.image_url)
    if (mainPath) paths.add(mainPath)

    if (Array.isArray(row.selected_add_ons)) {
      for (const addon of row.selected_add_ons) {
        const addOnPath = extractCustomUploadPath(addon?.image_url)
        if (addOnPath) paths.add(addOnPath)
      }
    }
  }

  return Array.from(paths)
}

const removeCustomUploadPaths = async (paths) => {
  if (!paths.length) return

  await supabase.storage.from(CUSTOM_UPLOADS_BUCKET).remove(paths).catch((err) => {
    console.error("Custom upload storage cleanup error:", err)
  })
}

export const getCartItemCount = async (userId) => {
  const order = await getPendingOrder(userId)

  if (!order) return 0

  const { data, error } = await supabase
    .from("order_items")
    .select("quantity")
    .eq("order_id", order.id)

  if (error) throw error

  return (data || []).reduce((count, item) => count + (item.quantity || 0), 0)
}

export const fetchCart = async (userId) => {
  const order = await getPendingOrder(userId)

  if (!order) {
    return {
      order: null,
      items: [],
      subtotal: 0,
    }
  }

  const { data, error } = await supabase
    .from("order_items")
    .select(`
      id,
      product_id,
      variant_id,
      quantity,
      price,
      products (
        *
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
    `)
    .eq("order_id", order.id)
    .order("created_at", { ascending: true })

  if (error) throw error

  const items = data || []
  const subtotal = items.reduce(
    (sum, item) => sum + (item.quantity || 0) * (item.price || 0),
    0,
  )

  return {
    order: {
      ...order,
      total_amount: subtotal,
    },
    items,
    subtotal,
  }
}

export const updateCartItemQuantity = async ({ itemId, orderId, quantity }) => {
  const nextQuantity = Math.max(0, Number(quantity) || 0)

  if (nextQuantity === 0) {
    const uploadPaths = await getOrderItemCustomUploadPaths(itemId)

    const { error } = await supabase
      .from("order_items")
      .delete()
      .eq("id", itemId)

    if (error) throw error

    await removeCustomUploadPaths(uploadPaths)
  } else {
    const { data: item, error: itemError } = await supabase
      .from("order_items")
      .select("variant_id")
      .eq("id", itemId)
      .single()

    if (itemError) throw itemError

    await assertVariantStockAvailable({
      orderId,
      variantId: item.variant_id,
      quantity: nextQuantity,
      exceptItemId: itemId,
    })

    const { error } = await supabase
      .from("order_items")
      .update({ quantity: nextQuantity })
      .eq("id", itemId)

    if (error) throw error
  }

  await recalculateOrderTotal(orderId)
  notifyCartUpdated()
}

export const removeCartItem = async ({ itemId, orderId }) => {
  const uploadPaths = await getOrderItemCustomUploadPaths(itemId)

  const { error } = await supabase
    .from("order_items")
    .delete()
    .eq("id", itemId)

  if (error) throw error

  await removeCustomUploadPaths(uploadPaths)
  await recalculateOrderTotal(orderId)
  notifyCartUpdated()
}
