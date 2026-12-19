import { getVariantDisplayPrice, parseListField } from "./products.js";

const CURRENCY = "INR";
const GTAG_SCRIPT_ORIGIN = "https://www.googletagmanager.com/gtag/js";
const GTM_SCRIPT_ORIGIN = "https://www.googletagmanager.com/gtm.js";
const PURCHASE_TRACKED_PREFIX = "puchi-ga-purchased:";
const CHECKOUT_SNAPSHOT_KEY = "puchi-ga-checkout-snapshot";
const GOOGLE_TAG_ID_PATTERN = /^(?:G|GT|GTM)-[A-Z0-9]+$/i;

let initializedMeasurementId = "";

export const toRupees = (paise = 0) => Math.round(Number(paise || 0)) / 100;

export const getGaMeasurementId = (env = import.meta.env) =>
  String(env?.VITE_GA_MEASUREMENT_ID || env?.VITE_GTM_ID || "").trim();

export const isGtmContainerId = (tagId) =>
  String(tagId || "").trim().toUpperCase().startsWith("GTM-");

export const isValidGaMeasurementId = (measurementId) =>
  GOOGLE_TAG_ID_PATTERN.test(String(measurementId || "").trim());

export const getGoogleTagScriptUrl = (tagId) => {
  const normalized = String(tagId || "").trim();
  const origin = isGtmContainerId(normalized) ? GTM_SCRIPT_ORIGIN : GTAG_SCRIPT_ORIGIN;
  return `${origin}?id=${encodeURIComponent(normalized)}`;
};

export const isLocalHostname = (hostname = "") => {
  const raw = String(hostname || "").trim().toLowerCase();
  if (!raw) return false;

  const hasSingleColon = raw.includes(":") && raw.indexOf(":") === raw.lastIndexOf(":");
  const normalized = raw.startsWith("[") || hasSingleColon
    ? raw.replace(/:\d+$/, "")
    : raw;

  return (
    normalized === "localhost" ||
    normalized === "127.0.0.1" ||
    normalized === "0.0.0.0" ||
    normalized === "::1" ||
    normalized === "[::1]" ||
    normalized.endsWith(".localhost")
  );
};

export const isAdminRoutePath = (pathname = "/") => {
  const normalized = String(pathname || "/").trim();
  return normalized === "/admin" || normalized.startsWith("/admin/");
};

export const shouldTrackAnalytics = ({ measurementId, hostname, pathname } = {}) =>
  isValidGaMeasurementId(measurementId) &&
  !isLocalHostname(hostname) &&
  !isAdminRoutePath(pathname);

const canTrackCurrentPage = (pathnameOverride) => {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }

  const measurementId = getGaMeasurementId();
  const pathname = pathnameOverride ?? window.location.pathname;

  return shouldTrackAnalytics({
    measurementId,
    hostname: window.location.hostname,
    pathname,
  });
};

const ensureAnalyticsInitialized = (pathnameOverride) => {
  if (!canTrackCurrentPage(pathnameOverride)) {
    return null;
  }

  const measurementId = getGaMeasurementId();

  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== "function") {
    window.gtag = function gtag() {
      window.dataLayer.push(arguments);
    };
  }

  if (initializedMeasurementId !== measurementId) {
    const scriptUrl = getGoogleTagScriptUrl(measurementId);
    const existingScript = document.querySelector(
      `script[src="${scriptUrl}"]`,
    );

    if (!existingScript) {
      const script = document.createElement("script");
      script.async = true;
      script.src = scriptUrl;
      script.fetchPriority = "low";
      script.setAttribute("fetchpriority", "low");
      document.head.appendChild(script);
    }

    if (isGtmContainerId(measurementId)) {
      window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
    } else {
      window.gtag("js", new Date());
      window.gtag("config", measurementId, {
        send_page_view: false,
      });
    }
    initializedMeasurementId = measurementId;
  }

  return measurementId;
};

export const buildGaItem = ({
  product,
  variant,
  pricePaise,
  quantity = 1,
  index,
} = {}) => {
  const categories = parseListField(product?.categories || product?.category);
  const resolvedPricePaise =
    pricePaise ?? getVariantDisplayPrice(variant) ?? 0;

  const item = {
    item_id: String(product?.slug || product?.id || variant?.id || "unknown"),
    item_name: String(product?.name || "Puchi Puchi figurine"),
    price: toRupees(resolvedPricePaise),
    quantity: Math.max(1, Number(quantity) || 1),
  };

  if (variant?.name) {
    item.item_variant = String(variant.name);
  }

  if (categories[0]) {
    item.item_category = categories[0];
  }

  if (categories[1]) {
    item.item_category2 = categories[1];
  }

  if (Number.isInteger(index) && index >= 0) {
    item.index = index;
  }

  return item;
};

export const buildGaCartItems = (cartItems = []) =>
  (cartItems || []).map((item, index) =>
    buildGaItem({
      product: item.products || { id: item.product_id },
      variant: item.product_variants || { id: item.variant_id },
      pricePaise: item.price,
      quantity: item.quantity,
      index,
    }),
  );

export const trackPageView = ({ path, title } = {}) => {
  const resolvedPath =
    path ||
    (typeof window !== "undefined"
      ? `${window.location.pathname}${window.location.search}`
      : "/");
  const pathnameOnly = resolvedPath.split("?")[0];

  if (!ensureAnalyticsInitialized(pathnameOnly)) {
    return;
  }

  window.gtag("event", "page_view", {
    page_path: resolvedPath,
    page_title: title || document.title,
    page_location: window.location.href,
  });
};

export const trackEvent = (eventName, params = {}) => {
  if (!eventName || !ensureAnalyticsInitialized()) {
    return;
  }

  window.gtag("event", eventName, params);
};

export const trackViewItemList = ({ items = [], listName = "Shop" } = {}) => {
  if (!items.length) return;

  trackEvent("view_item_list", {
    item_list_name: listName,
    items,
  });
};

export const trackSearch = ({ searchTerm } = {}) => {
  const normalized = String(searchTerm || "").trim();
  if (!normalized) return;

  trackEvent("search", {
    search_term: normalized,
  });
};

export const trackViewItem = ({ product, variant, pricePaise } = {}) => {
  if (!product?.id) return;

  const item = buildGaItem({ product, variant, pricePaise, quantity: 1 });

  trackEvent("view_item", {
    currency: CURRENCY,
    value: item.price,
    items: [item],
  });
};

export const trackAddToCart = ({
  product,
  variant,
  pricePaise,
  quantity = 1,
} = {}) => {
  if (!product?.id) return;

  const item = buildGaItem({ product, variant, pricePaise, quantity });
  const value = Math.round(item.price * item.quantity * 100) / 100;

  trackEvent("add_to_cart", {
    currency: CURRENCY,
    value,
    items: [item],
  });
};

export const trackAddToWishlist = ({ product, variant, pricePaise } = {}) => {
  if (!product?.id) return;

  const item = buildGaItem({ product, variant, pricePaise, quantity: 1 });

  trackEvent("add_to_wishlist", {
    currency: CURRENCY,
    value: item.price,
    items: [item],
  });
};

export const trackViewCart = ({ items = [], subtotalPaise = 0 } = {}) => {
  if (!items.length) return;

  trackEvent("view_cart", {
    currency: CURRENCY,
    value: toRupees(subtotalPaise),
    items: buildGaCartItems(items),
  });
};

export const trackRemoveFromCart = ({ item } = {}) => {
  if (!item) return;

  const gaItem = buildGaItem({
    product: item.products || { id: item.product_id },
    variant: item.product_variants || { id: item.variant_id },
    pricePaise: item.price,
    quantity: item.quantity,
  });

  trackEvent("remove_from_cart", {
    currency: CURRENCY,
    value: Math.round(gaItem.price * gaItem.quantity * 100) / 100,
    items: [gaItem],
  });
};

export const saveCheckoutAnalyticsSnapshot = ({
  orderId,
  items = [],
  shippingPaise = 0,
} = {}) => {
  if (typeof window === "undefined" || !orderId) return;

  try {
    window.sessionStorage.setItem(
      CHECKOUT_SNAPSHOT_KEY,
      JSON.stringify({
        orderId,
        shipping: toRupees(shippingPaise),
        items: buildGaCartItems(items),
      }),
    );
  } catch {
    // Ignore storage quota errors.
  }
};

const consumeCheckoutAnalyticsSnapshot = (supabaseOrderId) => {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.sessionStorage.getItem(CHECKOUT_SNAPSHOT_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw);
    if (supabaseOrderId && parsed?.orderId && parsed.orderId !== supabaseOrderId) {
      return null;
    }

    window.sessionStorage.removeItem(CHECKOUT_SNAPSHOT_KEY);
    return parsed;
  } catch {
    return null;
  }
};

export const trackBeginCheckout = ({
  items = [],
  totalPaise = 0,
  shippingTier = "standard",
} = {}) => {
  if (!items.length) return;

  trackEvent("begin_checkout", {
    currency: CURRENCY,
    value: toRupees(totalPaise),
    shipping_tier: shippingTier,
    items: buildGaCartItems(items),
  });
};

export const trackPurchase = ({
  transactionId,
  supabaseOrderId,
  amountRupees = 0,
} = {}) => {
  const resolvedTransactionId = String(transactionId || supabaseOrderId || "").trim();
  if (!resolvedTransactionId) return;

  if (typeof window !== "undefined") {
    try {
      const dedupeKey = `${PURCHASE_TRACKED_PREFIX}${resolvedTransactionId}`;
      if (window.sessionStorage.getItem(dedupeKey) === "1") {
        return;
      }
      window.sessionStorage.setItem(dedupeKey, "1");
    } catch {
      // Ignore storage errors.
    }
  }

  const snapshot = consumeCheckoutAnalyticsSnapshot(supabaseOrderId);
  const payload = {
    transaction_id: resolvedTransactionId,
    currency: CURRENCY,
    value: Number(amountRupees) || 0,
  };

  if (snapshot?.shipping !== undefined) {
    payload.shipping = Number(snapshot.shipping) || 0;
  }

  if (Array.isArray(snapshot?.items) && snapshot.items.length > 0) {
    payload.items = snapshot.items;
  }

  trackEvent("purchase", payload);
};
