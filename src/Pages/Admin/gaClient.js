import {
  getGaMeasurementId,
  isGtmContainerId,
  isValidGaMeasurementId,
} from "../../utils/analytics";
import { supabase } from "../../utils/supabase";

export const GA_INSTRUMENTED_EVENTS = [
  { event: "page_view", trigger: "Route change across storefront", scope: "All public routes" },
  { event: "view_item_list", trigger: "Shop catalog or category filter", scope: "Shop page" },
  { event: "search", trigger: "Debounced storefront search query", scope: "Shop page" },
  { event: "view_item", trigger: "Product detail page opened", scope: "Product details" },
  { event: "add_to_wishlist", trigger: "Save item to wishlist", scope: "Product details" },
  { event: "add_to_cart", trigger: "Add variant + add-ons to cart", scope: "Product details" },
  { event: "view_cart", trigger: "Cart drawer/page loaded with items", scope: "Cart page" },
  { event: "remove_from_cart", trigger: "Remove item from cart", scope: "Cart page" },
  { event: "begin_checkout", trigger: "Proceed to Cashfree checkout", scope: "Cart page" },
  { event: "purchase", trigger: "Cashfree payment verified (deduped)", scope: "Payment status" },
];

export const getGaInstrumentationStatus = () => {
  const measurementId = getGaMeasurementId();
  const isValid = isValidGaMeasurementId(measurementId);
  const isGtm = isGtmContainerId(measurementId);

  return {
    measurementId,
    isValid,
    isGtm,
    tagTypeLabel: isGtm ? "Google Tag Manager" : isValid ? "GA4 Measurement ID" : "Not configured",
    scriptHost: isGtm ? "googletagmanager.com/gtm.js" : "googletagmanager.com/gtag/js",
  };
};

export const fetchGaReport = async (range = "30d") => {
  const safeRange = range === "all" ? "90d" : range;

  try {
    const { data, error } = await supabase.functions.invoke("ga-analytics", {
      body: { range: safeRange },
    });

    if (error) {
      return {
        configured: false,
        unreachable: true,
        error: error.message || "GA4 Edge Function is not deployed yet.",
      };
    }

    return data || { configured: false };
  } catch (err) {
    return {
      configured: false,
      unreachable: true,
      error: err instanceof Error ? err.message : "Could not reach GA4 analytics service.",
    };
  }
};
