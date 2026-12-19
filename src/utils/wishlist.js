import { supabase } from "./supabase";

export const WISHLIST_UPDATED_EVENT = "puchi-wishlist-updated";

const STORAGE_PREFIX = "puchi-wishlist:";

const isMissingWishlistsTableError = (error) => {
  const text = [error?.code, error?.message, error?.details, error?.hint]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  return text.includes("wishlists") && (
    text.includes("schema cache") ||
    text.includes("does not exist") ||
    text.includes("relation")
  );
};

const readLocalWishlist = (userId) => {
  if (typeof window === "undefined" || !userId) return [];

  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${userId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
  } catch {
    return [];
  }
};

const writeLocalWishlist = (userId, productIds) => {
  if (typeof window === "undefined" || !userId) return;

  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(productIds));
  } catch {
    // Ignore storage quota errors.
  }
};

export const notifyWishlistUpdated = () => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(WISHLIST_UPDATED_EVENT));
  }
};

export const isProductWishlisted = async ({ userId, productId }) => {
  if (!userId || !productId) return false;

  const { data, error } = await supabase
    .from("wishlists")
    .select("id")
    .eq("user_id", userId)
    .eq("product_id", productId)
    .maybeSingle();

  if (error) {
    if (isMissingWishlistsTableError(error)) {
      return readLocalWishlist(userId).includes(productId);
    }
    throw error;
  }

  return Boolean(data?.id);
};

export const toggleWishlistProduct = async ({ userId, productId }) => {
  if (!userId) {
    throw new Error("Please log in to save items to your wishlist.");
  }

  if (!productId) {
    throw new Error("Product is missing.");
  }

  const { data: existing, error: lookupError } = await supabase
    .from("wishlists")
    .select("id")
    .eq("user_id", userId)
    .eq("product_id", productId)
    .maybeSingle();

  if (lookupError) {
    if (isMissingWishlistsTableError(lookupError)) {
      const current = readLocalWishlist(userId);
      const exists = current.includes(productId);
      const next = exists ? current.filter((id) => id !== productId) : [productId, ...current];
      writeLocalWishlist(userId, next);
      notifyWishlistUpdated();
      return !exists;
    }
    throw lookupError;
  }

  if (existing?.id) {
    const { error: deleteError } = await supabase
      .from("wishlists")
      .delete()
      .eq("id", existing.id)
      .eq("user_id", userId);

    if (deleteError) throw deleteError;
    notifyWishlistUpdated();
    return false;
  }

  const { error: insertError } = await supabase
    .from("wishlists")
    .insert({ user_id: userId, product_id: productId });

  if (insertError) throw insertError;
  notifyWishlistUpdated();
  return true;
};

export const fetchWishlistProducts = async (userId) => {
  if (!userId) return [];

  const { data, error } = await supabase
    .from("wishlists")
    .select(`
      id,
      product_id,
      created_at,
      products (
        *,
        product_variants (
          *
        )
      )
    `)
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) {
    if (isMissingWishlistsTableError(error)) {
      const productIds = readLocalWishlist(userId);
      if (productIds.length === 0) return [];

      const { data: products, error: productsError } = await supabase
        .from("products")
        .select(`
          *,
          product_variants (
            *
          )
        `)
        .eq("is_active", true)
        .in("id", productIds);

      if (productsError) throw productsError;

      const byId = new Map((products || []).map((product) => [product.id, product]));
      return productIds.map((id) => byId.get(id)).filter(Boolean);
    }

    throw error;
  }

  return (data || [])
    .map((entry) => entry.products)
    .filter((product) => product && product.is_active !== false);
};

export const fetchWishlistedProductIds = async (userId) => {
  if (!userId) return [];

  const { data, error } = await supabase
    .from("wishlists")
    .select("product_id")
    .eq("user_id", userId);

  if (error) {
    if (isMissingWishlistsTableError(error)) {
      return readLocalWishlist(userId);
    }
    throw error;
  }

  return (data || []).map((entry) => entry.product_id).filter(Boolean);
};
