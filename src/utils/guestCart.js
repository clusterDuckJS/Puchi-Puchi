import {
  addItemToCart,
  CUSTOM_NOTES_MAX_LENGTH,
  deleteCustomOrderImage,
  GIFT_BOX_FEE,
  notifyCartUpdated,
  uploadCustomOrderImage,
} from "./cart";
import { isCustomProduct } from "./products";

export const GUEST_CART_STORAGE_KEY = "puchi-guest-cart-v1";
export const GUEST_CART_SYNCED_EVENT = "puchi-guest-cart-synced";

const GUEST_CART_DB_NAME = "puchi-guest-cart-files-v1";
const GUEST_CART_STORE_NAME = "files";

let activeSyncPromise = null;
let activeSyncUserId = null;

const openFilesDb = () => new Promise((resolve, reject) => {
  if (typeof indexedDB === "undefined") {
    reject(new Error("IndexedDB is unavailable in this browser."));
    return;
  }

  const request = indexedDB.open(GUEST_CART_DB_NAME, 1);
  request.onupgradeneeded = () => {
    const db = request.result;
    if (!db.objectStoreNames.contains(GUEST_CART_STORE_NAME)) {
      db.createObjectStore(GUEST_CART_STORE_NAME);
    }
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error || new Error("Could not open local photo storage."));
});

const putGuestFile = async (file) => {
  if (!file) return null;
  const key = `guest-file-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
  const db = await openFilesDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(GUEST_CART_STORE_NAME, "readwrite");
      tx.objectStore(GUEST_CART_STORE_NAME).put(
        {
          blob: file,
          name: file.name || "reference-photo.jpg",
          type: file.type || "image/jpeg",
          lastModified: file.lastModified || Date.now(),
        },
        key,
      );
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("Could not save photo locally."));
    });
    return key;
  } finally {
    db.close();
  }
};

export const getGuestFile = async (fileKey) => {
  if (!fileKey) return null;
  try {
    const db = await openFilesDb();
    try {
      const record = await new Promise((resolve, reject) => {
        const tx = db.transaction(GUEST_CART_STORE_NAME, "readonly");
        const req = tx.objectStore(GUEST_CART_STORE_NAME).get(fileKey);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
      if (!record?.blob) return null;
      return new File([record.blob], record.name || "reference-photo.jpg", {
        type: record.type || record.blob.type || "image/jpeg",
        lastModified: record.lastModified || Date.now(),
      });
    } finally {
      db.close();
    }
  } catch (error) {
    console.warn("Guest file read error:", error?.message || error);
    return null;
  }
};

export const deleteGuestFile = async (fileKey) => {
  if (!fileKey) return;
  try {
    const db = await openFilesDb();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(GUEST_CART_STORE_NAME, "readwrite");
        tx.objectStore(GUEST_CART_STORE_NAME).delete(fileKey);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    // Ignore cleanup errors.
  }
};

const readRawGuestItems = () => {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(GUEST_CART_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item) => item && item.id) : [];
  } catch {
    return [];
  }
};

const writeRawGuestItems = (items) => {
  if (typeof window === "undefined") return;
  try {
    if (!items || items.length === 0) {
      window.localStorage.removeItem(GUEST_CART_STORAGE_KEY);
    } else {
      window.localStorage.setItem(GUEST_CART_STORAGE_KEY, JSON.stringify(items));
    }
  } catch {
    // Ignore storage quota errors.
  }
};

const collectItemFileKeys = (item) => {
  const keys = [];
  if (item?.custom_image_key) keys.push(item.custom_image_key);
  if (Array.isArray(item?.selected_add_ons)) {
    item.selected_add_ons.forEach((addon) => {
      if (addon?.image_key) keys.push(addon.image_key);
    });
  }
  return keys;
};

export const getGuestCartItems = () => readRawGuestItems();

export const getGuestCartCount = () => readRawGuestItems().reduce(
  (sum, item) => sum + Math.max(0, Number(item.quantity) || 0),
  0,
);

export const toCartDisplayItems = (guestItems = []) => guestItems.map((item) => {
  const hasCustomUpload = Boolean(
    item.custom_image_key ||
    item.whatsapp_number ||
    item.customer_notes ||
    (Array.isArray(item.selected_add_ons) && item.selected_add_ons.length > 0),
  );

  return {
    id: item.id,
    isGuest: true,
    product_id: item.product_id,
    variant_id: item.variant_id,
    quantity: Math.max(1, Number(item.quantity) || 1),
    price: Math.max(0, Number(item.price) || 0),
    base_price: Math.max(0, Number(item.base_price) || 0),
    products: item.product_snapshot || { id: item.product_id, name: "Puchi Puchi figurine" },
    product_variants: item.variant_snapshot || { id: item.variant_id, name: "Standard" },
    custom_uploads: hasCustomUpload
      ? [{
        id: `guest-upload-${item.id}`,
        guest_image_key: item.custom_image_key || null,
        guest_image_name: item.custom_image_name || "Reference photo",
        whatsapp_number: item.whatsapp_number || null,
        customer_notes: item.customer_notes || null,
        selected_add_ons: Array.isArray(item.selected_add_ons) ? item.selected_add_ons : [],
        status: "pending",
      }]
      : [],
  };
});

export const fetchGuestCart = () => {
  const raw = readRawGuestItems();
  const items = toCartDisplayItems(raw);
  const subtotal = items.reduce(
    (sum, item) => sum + (item.quantity || 0) * (item.price || 0),
    0,
  );
  return {
    order: items.length > 0 ? { id: "guest", status: "guest", total_amount: subtotal } : null,
    items,
    subtotal,
    isGuest: true,
  };
};

export const addGuestCartItem = async ({
  product,
  variant,
  quantity = 1,
  price = 0,
  customImageFile = null,
  whatsappNumber = "",
  customerNotes = "",
  selectedAddOns = [],
  addOnImageFiles = {},
  maxOrderQuantity = null,
}) => {
  if (!product?.id || !variant?.id || !price) {
    throw new Error("Please choose an available product variant.");
  }

  const currentItems = readRawGuestItems();
  const nextQuantity = Math.max(1, Number(quantity) || 1);
  const isCustom = isCustomProduct(product);

  if (maxOrderQuantity !== null && Number.isFinite(Number(maxOrderQuantity))) {
    const cap = Math.max(0, Number(maxOrderQuantity));
    const existingQty = currentItems.reduce((sum, item) => {
      if (isCustom ? isCustomProduct(item.product_snapshot) : item.variant_id === variant.id) {
        return sum + Math.max(0, Number(item.quantity) || 0);
      }
      return sum;
    }, 0);

    if (cap <= 0 || existingQty + nextQuantity > cap) {
      throw new Error(
        isCustom
          ? `We can accommodate ${cap} more custom ${cap === 1 ? "order" : "orders"} this month.`
          : `Only ${cap} ${cap === 1 ? "item is" : "items are"} available.`,
      );
    }
  }

  const normalizedWhatsApp = String(whatsappNumber || "").trim().slice(0, 32);
  const normalizedNotes = String(customerNotes || "").trim().slice(0, CUSTOM_NOTES_MAX_LENGTH);

  const savedKeys = [];
  let customImageKey = null;

  try {
    if (customImageFile) {
      customImageKey = await putGuestFile(customImageFile);
      if (customImageKey) savedKeys.push(customImageKey);
    }

    const preparedAddOns = [];
    for (const addon of Array.isArray(selectedAddOns) ? selectedAddOns : []) {
      const addOnFile = addon.requires_image ? addOnImageFiles?.[addon.id] : null;
      let imageKey = null;
      if (addOnFile) {
        imageKey = await putGuestFile(addOnFile);
        if (imageKey) savedKeys.push(imageKey);
      }
      preparedAddOns.push({
        id: String(addon.id || ""),
        label: String(addon.label || "Add-on").trim().slice(0, 80),
        price: Math.max(0, Math.round(Number(addon.price) || 0)),
        text: addon.text ? String(addon.text).trim().slice(0, 40) : null,
        ...(imageKey ? { image_key: imageKey, image_name: addOnFile?.name || "Add-on photo" } : {}),
      });
    }

    const hasAddOns = preparedAddOns.length > 0;
    const addOnTotal = preparedAddOns.reduce((sum, addon) => sum + addon.price, 0);
    const unitPrice = Number(price) + (hasAddOns ? addOnTotal : 0);
    const isPlainItem = !customImageKey && !normalizedWhatsApp && !normalizedNotes && !hasAddOns;

    if (isPlainItem) {
      const existingIndex = currentItems.findIndex(
        (item) => (
          item.product_id === product.id &&
          item.variant_id === variant.id &&
          !item.custom_image_key &&
          !item.whatsapp_number &&
          !item.customer_notes &&
          (!Array.isArray(item.selected_add_ons) || item.selected_add_ons.length === 0)
        ),
      );

      if (existingIndex >= 0) {
        const updated = [...currentItems];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: (Number(updated[existingIndex].quantity) || 0) + nextQuantity,
          price: unitPrice,
        };
        writeRawGuestItems(updated);
        notifyCartUpdated();
        return updated[existingIndex];
      }
    }

    const newItem = {
      id: `guest-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`}`,
      product_id: product.id,
      variant_id: variant.id,
      quantity: nextQuantity,
      base_price: Math.max(0, Number(price) || 0),
      price: unitPrice,
      custom_image_key: customImageKey,
      custom_image_name: customImageFile?.name || null,
      whatsapp_number: normalizedWhatsApp,
      customer_notes: normalizedNotes,
      selected_add_ons: preparedAddOns,
      product_snapshot: {
        id: product.id,
        slug: product.slug || null,
        name: product.name || "Puchi Puchi figurine",
        category: product.category || null,
        categories: product.categories || null,
        is_custom: Boolean(product.is_custom),
      },
      variant_snapshot: {
        id: variant.id,
        name: variant.name || "Standard",
        image_url: variant.image_url || null,
        image_urls: variant.image_urls || null,
        stock: Number(variant.stock ?? 0),
      },
      created_at: new Date().toISOString(),
    };

    writeRawGuestItems([...currentItems, newItem]);
    notifyCartUpdated();
    return newItem;
  } catch (error) {
    await Promise.allSettled(savedKeys.map((key) => deleteGuestFile(key)));
    throw error;
  }
};

export const updateGuestCartItemQuantity = (guestItemId, quantity) => {
  const nextQuantity = Math.max(0, Number(quantity) || 0);
  const current = readRawGuestItems();

  if (nextQuantity === 0) {
    const target = current.find((item) => item.id === guestItemId);
    const remaining = current.filter((item) => item.id !== guestItemId);
    writeRawGuestItems(remaining);
    if (target) {
      collectItemFileKeys(target).forEach((key) => {
        void deleteGuestFile(key);
      });
    }
    notifyCartUpdated();
    return;
  }

  const target = current.find((item) => item.id === guestItemId);
  if (target && !isCustomProduct(target.product_snapshot)) {
    const stock = Number(target.variant_snapshot?.stock ?? 0);
    if (stock > 0 && nextQuantity > stock) {
      throw new Error(`Only ${stock} ${stock === 1 ? "item is" : "items are"} available.`);
    }
  }

  const next = current.map((item) => (
    item.id === guestItemId ? { ...item, quantity: nextQuantity } : item
  ));
  writeRawGuestItems(next);
  notifyCartUpdated();
};

export const removeGuestCartItem = (guestItemId) => {
  const current = readRawGuestItems();
  const target = current.find((item) => item.id === guestItemId);
  const remaining = current.filter((item) => item.id !== guestItemId);
  writeRawGuestItems(remaining);
  if (target) {
    collectItemFileKeys(target).forEach((key) => {
      void deleteGuestFile(key);
    });
  }
  notifyCartUpdated();
};

export const clearGuestCart = () => {
  const current = readRawGuestItems();
  writeRawGuestItems([]);
  current.forEach((item) => {
    collectItemFileKeys(item).forEach((key) => {
      void deleteGuestFile(key);
    });
  });
  notifyCartUpdated();
};

export const syncGuestCartToUserCart = async (userId) => {
  if (!userId) return { syncedCount: 0, failedCount: 0, errors: [] };

  const initialItems = readRawGuestItems();
  if (initialItems.length === 0) {
    return { syncedCount: 0, failedCount: 0, errors: [] };
  }

  if (activeSyncPromise && activeSyncUserId === userId) {
    return activeSyncPromise;
  }

  activeSyncUserId = userId;
  activeSyncPromise = (async () => {
    const remainingItems = [];
    const errors = [];
    let syncedCount = 0;

    for (const item of readRawGuestItems()) {
      const uploadedPaths = [];
      const consumedFileKeys = [];

      try {
        let customImageUrl = null;
        if (item.custom_image_key) {
          const customFile = await getGuestFile(item.custom_image_key);
          if (!customFile) {
            throw new Error(`Your saved reference photo for "${item.product_snapshot?.name || "custom item"}" could not be restored. Please re-add it.`);
          }
          const uploaded = await uploadCustomOrderImage({ file: customFile, userId });
          if (uploaded?.path) uploadedPaths.push(uploaded.path);
          customImageUrl = uploaded?.publicUrl || null;
          consumedFileKeys.push(item.custom_image_key);
        }

        const preparedAddOns = [];
        for (const addon of Array.isArray(item.selected_add_ons) ? item.selected_add_ons : []) {
          let imageUrl = null;
          if (addon.image_key) {
            const addOnFile = await getGuestFile(addon.image_key);
            if (!addOnFile) {
              throw new Error(`Your saved photo for "${addon.label}" could not be restored. Please re-add it.`);
            }
            const uploadedAddOn = await uploadCustomOrderImage({ file: addOnFile, userId });
            if (uploadedAddOn?.path) uploadedPaths.push(uploadedAddOn.path);
            imageUrl = uploadedAddOn?.publicUrl || null;
            consumedFileKeys.push(addon.image_key);
          }

          preparedAddOns.push({
            id: addon.id,
            label: addon.label,
            price: addon.price,
            text: addon.text || null,
            ...(imageUrl ? { image_url: imageUrl } : {}),
          });
        }

        const basePrice = Number(item.base_price) > 0
          ? Number(item.base_price)
          : Math.max(
            0,
            Number(item.price || 0) - preparedAddOns.reduce((sum, a) => sum + (Number(a.price) || 0), 0),
          );

        await addItemToCart({
          userId,
          productId: item.product_id,
          variantId: item.variant_id,
          quantity: item.quantity,
          price: basePrice,
          customImageUrl,
          whatsappNumber: item.whatsapp_number || "",
          customerNotes: item.customer_notes || "",
          selectedAddOns: preparedAddOns,
          addProductBox: false,
          customBaseFee: GIFT_BOX_FEE,
        });

        syncedCount += 1;
        consumedFileKeys.forEach((key) => {
          void deleteGuestFile(key);
        });
      } catch (error) {
        if (uploadedPaths.length > 0) {
          await Promise.allSettled(uploadedPaths.map((path) => deleteCustomOrderImage(path)));
        }
        remainingItems.push(item);
        errors.push(error?.message || `Could not move "${item.product_snapshot?.name || "item"}" into your cart.`);
      }
    }

    writeRawGuestItems(remainingItems);
    notifyCartUpdated();

    const result = {
      syncedCount,
      failedCount: remainingItems.length,
      errors,
    };

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(GUEST_CART_SYNCED_EVENT, { detail: result }));
    }

    return result;
  })().finally(() => {
    activeSyncPromise = null;
    activeSyncUserId = null;
  });

  return activeSyncPromise;
};
