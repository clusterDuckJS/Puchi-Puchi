import { sortGalleryItemsNewestFirst } from "./mediaHelpers";
import { supabase } from "./supabase";
import { withRequestTimeout } from "./request";

export { sortGalleryItemsNewestFirst };

const CATALOG_CACHE_KEY = "puchi-catalog-cache-v1";
const GALLERY_CACHE_KEY = "puchi-gallery-cache-v2";
const REVIEW_SUMMARY_CACHE_KEY = "puchi-review-summaries-v1";
const RECENT_REVIEWS_CACHE_KEY = "puchi-recent-reviews-v1";
const CACHE_TTL_MS = 5 * 60 * 1000;
const GALLERY_CACHE_TTL_MS = 15 * 1000;

export const GALLERY_BUCKET = "site-assets";
export const GALLERY_FOLDER = "gallery";
const IMAGE_EXTENSIONS = new Set(["avif", "gif", "jpeg", "jpg", "png", "webp"]);

const memoryCache = new Map();
const inFlightRequests = new Map();

const PRODUCT_SELECT = `
  id,
  slug,
  name,
  category,
  categories,
  description,
  is_custom,
  is_active,
  is_featured,
  is_best_seller,
  is_new_arrival,
  allow_custom_name,
  allow_name_plate,
  allow_product_box,
  add_ons,
  created_at,
  product_variants (
    id,
    name,
    price,
    discount_price,
    stock,
    image_url,
    image_urls,
    is_active
  )
`;

const readCache = (key) => {
  const now = Date.now();
  const inMemory = memoryCache.get(key);
  if (inMemory && inMemory.expiresAt > now) {
    return inMemory.data;
  }

  if (typeof window === "undefined") return null;

  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;

    const parsed = JSON.parse(raw);
    if (!parsed || parsed.expiresAt <= now) {
      window.sessionStorage.removeItem(key);
      return null;
    }

    memoryCache.set(key, parsed);
    return parsed.data;
  } catch {
    return null;
  }
};

const writeCache = (key, data, ttlMs = CACHE_TTL_MS) => {
  const entry = {
    data,
    expiresAt: Date.now() + ttlMs,
  };

  memoryCache.set(key, entry);

  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(key, JSON.stringify(entry));
    } catch {
      // Ignore storage quota errors.
    }
  }
};

export const invalidateCatalogCache = () => {
  memoryCache.delete(CATALOG_CACHE_KEY);
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.removeItem(CATALOG_CACHE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }
};

export const invalidateGalleryCache = () => {
  memoryCache.delete(GALLERY_CACHE_KEY);
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.removeItem(GALLERY_CACHE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }
};

const dedupeRequest = (key, loader) => {
  if (inFlightRequests.has(key)) {
    return inFlightRequests.get(key);
  }

  const promise = Promise.resolve()
    .then(loader)
    .finally(() => {
      inFlightRequests.delete(key);
    });

  inFlightRequests.set(key, promise);
  return promise;
};

export const fetchActiveProducts = async ({ forceRefresh = false } = {}) => {
  if (!forceRefresh) {
    const cached = readCache(CATALOG_CACHE_KEY);
    if (cached) return cached;
  }

  return dedupeRequest(CATALOG_CACHE_KEY, async () => {
    const { data, error } = await withRequestTimeout(
      supabase
        .from("products")
        .select(PRODUCT_SELECT)
        .eq("is_active", true)
        .order("created_at", { ascending: false }),
    );

    if (error) throw error;

    const products = data || [];
    writeCache(CATALOG_CACHE_KEY, products);
    return products;
  });
};

export const fetchProductDetailsByKey = async (productKey, { isUuid = false, includeInactive = false } = {}) => {
  let query = supabase
    .from("products")
    .select(PRODUCT_SELECT);

  if (!includeInactive) {
    query = query.eq("is_active", true);
  }

  query = isUuid
    ? query.eq("id", productKey)
    : query.eq("slug", productKey);

  const { data, error } = await withRequestTimeout(query.single());

  if (error) throw error;

  return data;
};

export const isGalleryImageFile = (fileName = "") => {
  const extension = String(fileName).split(".").pop()?.toLowerCase();
  return IMAGE_EXTENSIONS.has(extension);
};

export const fetchGalleryImages = async ({ forceRefresh = false } = {}) => {
  if (!forceRefresh) {
    const cached = readCache(GALLERY_CACHE_KEY);
    if (cached) return cached;
  }

  return dedupeRequest(GALLERY_CACHE_KEY, async () => {
    const pageSize = 100;
    let offset = 0;
    const allFiles = [];

    while (true) {
      const { data, error } = await withRequestTimeout(
        supabase.storage
          .from(GALLERY_BUCKET)
          .list(GALLERY_FOLDER, {
            limit: pageSize,
            offset,
            sortBy: {
              column: "created_at",
              order: "desc",
            },
          }),
      );

      if (error) throw error;

      const batch = data || [];
      allFiles.push(...batch);

      if (batch.length < pageSize) break;
      offset += pageSize;
    }

    const mapped = allFiles
      .filter((file) => file.name && isGalleryImageFile(file.name))
      .map((file) => {
        const path = `${GALLERY_FOLDER}/${file.name}`;
        const { data: publicUrlData } = supabase.storage
          .from(GALLERY_BUCKET)
          .getPublicUrl(path);

        return {
          id: file.id || path,
          name: file.name,
          path,
          url: publicUrlData.publicUrl,
          createdAt: file.created_at || file.updated_at || null,
          updatedAt: file.updated_at || file.created_at || null,
        };
      });

    const sorted = sortGalleryItemsNewestFirst(mapped);
    writeCache(GALLERY_CACHE_KEY, sorted, GALLERY_CACHE_TTL_MS);
    return sorted;
  });
};

export const fetchReviewSummaries = async ({ forceRefresh = false } = {}) => {
  if (!forceRefresh) {
    const cached = readCache(REVIEW_SUMMARY_CACHE_KEY);
    if (cached) return cached;
  }

  return dedupeRequest(REVIEW_SUMMARY_CACHE_KEY, async () => {
    try {
      const { data, error } = await withRequestTimeout(
        supabase
          .from("reviews")
          .select("product_id, rating")
          .eq("is_approved", true),
      );

      if (error) throw error;

      const totals = {};
      (data || []).forEach((row) => {
        const pid = row?.product_id;
        const rating = Number(row?.rating);
        if (!pid || !Number.isFinite(rating) || rating <= 0) return;

        if (!totals[pid]) {
          totals[pid] = { sum: 0, count: 0 };
        }
        totals[pid].sum += rating;
        totals[pid].count += 1;
      });

      const summaries = {};
      Object.entries(totals).forEach(([pid, entry]) => {
        summaries[pid] = {
          count: entry.count,
          average: entry.sum / entry.count,
        };
      });

      writeCache(REVIEW_SUMMARY_CACHE_KEY, summaries);
      return summaries;
    } catch (error) {
      console.warn("Review summaries unavailable:", error?.message || error);
      return {};
    }
  });
};

export const fetchRecentApprovedReviews = async ({ limit = 3, forceRefresh = false } = {}) => {
  const safeLimit = Math.max(1, Math.min(12, Number(limit) || 3));
  const cacheKey = `${RECENT_REVIEWS_CACHE_KEY}:${safeLimit}`;

  if (!forceRefresh) {
    const cached = readCache(cacheKey);
    if (cached) return cached;
  }

  return dedupeRequest(cacheKey, async () => {
    try {
      const { data, error } = await withRequestTimeout(
        supabase
          .from("reviews")
          .select("id, product_id, product_name, reviewer_first_name, place, rating, review_text, review_image_url, review_date, created_at")
          .eq("is_approved", true)
          .order("review_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(safeLimit),
      );

      if (error) throw error;

      const list = data || [];
      writeCache(cacheKey, list);
      return list;
    } catch (error) {
      console.warn("Recent reviews unavailable:", error?.message || error);
      return [];
    }
  });
};
