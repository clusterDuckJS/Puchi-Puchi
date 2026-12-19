import {
  formatOrderStatus,
  getOrderPlacedAt,
  getWorkingDaysRemaining,
  normalizeOrderStatus,
  ORDER_STAGE_OPTIONS,
} from "../../utils/orders.js";
import { getSelectedAddOnList, isCustomProduct, parseListField } from "../../utils/products.js";
import { getOrderSourceInfo } from "./orderUtils.js";

export const TIMEFRAME_OPTIONS = [
  { key: "7d", label: "7D", days: 7, description: "Last 7 days" },
  { key: "30d", label: "30D", days: 30, description: "Last 30 days" },
  { key: "90d", label: "90D", days: 90, description: "Last 90 days" },
  { key: "all", label: "All", days: null, description: "All time" },
];

const isCancelled = (status) => {
  const normalized = normalizeOrderStatus(status);
  return normalized === "cancelled" || normalized === "canceled";
};

const isPending = (status) => normalizeOrderStatus(status) === "pending";

export const formatCompactCurrency = (rupees = 0) => {
  const value = Number(rupees) || 0;
  if (value >= 100000) return `₹${(value / 100000).toFixed(2)}L`;
  if (value >= 1000) return `₹${(value / 1000).toFixed(1)}k`;
  return `₹${Math.round(value)}`;
};

export const formatDuration = (seconds = 0) => {
  const totalSeconds = Math.max(0, Math.round(Number(seconds) || 0));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
};

export const formatPercent = (ratio = 0, digits = 1) => {
  const value = (Number(ratio) || 0) * 100;
  return `${value.toFixed(digits)}%`;
};

export const calculateDeltaPercent = (current, previous) => {
  const curr = Number(current) || 0;
  const prev = Number(previous) || 0;
  if (prev <= 0) {
    return curr > 0 ? 100 : 0;
  }
  return Math.round(((curr - prev) / prev) * 100);
};

export const toDateKey = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export const formatShortDay = (dateKey) => {
  if (!dateKey) return "";
  const [year, month, day] = dateKey.split("-").map(Number);
  if (!year || !month || !day) return dateKey;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
  }).format(new Date(year, month - 1, day));
};

export const getWindowBounds = (rangeKey, nowValue = new Date()) => {
  const option = TIMEFRAME_OPTIONS.find((item) => item.key === rangeKey) || TIMEFRAME_OPTIONS[1];
  if (!option.days) {
    return {
      key: option.key,
      days: null,
      start: null,
      prevStart: null,
      prevEnd: null,
      end: new Date(nowValue),
    };
  }

  const end = new Date(nowValue);
  end.setHours(23, 59, 59, 999);

  const start = new Date(nowValue);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (option.days - 1));

  const prevEnd = new Date(start.getTime() - 1);
  const prevStart = new Date(start);
  prevStart.setDate(prevStart.getDate() - option.days);

  return {
    key: option.key,
    days: option.days,
    start,
    end,
    prevStart,
    prevEnd,
  };
};

const isWithinRange = (dateValue, start, end) => {
  if (!dateValue) return false;
  const time = new Date(dateValue).getTime();
  if (Number.isNaN(time)) return false;
  if (start && time < start.getTime()) return false;
  if (end && time > end.getTime()) return false;
  return true;
};

export const buildDailyRevenueSeries = (orders = [], rangeKey = "30d", nowValue = new Date()) => {
  const bounds = getWindowBounds(rangeKey, nowValue);
  const dayBuckets = new Map();

  if (bounds.days) {
    const cursor = new Date(bounds.start);
    while (cursor <= bounds.end) {
      const key = toDateKey(cursor);
      dayBuckets.set(key, {
        date: key,
        label: formatShortDay(key),
        revenuePaise: 0,
        orders: 0,
      });
      cursor.setDate(cursor.getDate() + 1);
    }
  }

  for (const order of orders) {
    if (isPending(order.status) || isCancelled(order.status)) continue;
    const placedAt = getOrderPlacedAt(order);
    if (!placedAt) continue;
    if (bounds.start && !isWithinRange(placedAt, bounds.start, bounds.end)) continue;

    const key = toDateKey(placedAt);
    if (!key) continue;

    const current = dayBuckets.get(key) || {
      date: key,
      label: formatShortDay(key),
      revenuePaise: 0,
      orders: 0,
    };

    dayBuckets.set(key, {
      ...current,
      revenuePaise: current.revenuePaise + (Number(order.total_amount) || 0),
      orders: current.orders + 1,
    });
  }

  return Array.from(dayBuckets.values()).sort((a, b) => a.date.localeCompare(b.date));
};

export const computeDashboardIntelligence = ({
  orders = [],
  profiles = [],
  products = [],
  reviews = [],
  rangeKey = "30d",
  dispatchWorkingDays = 5,
  nowValue = new Date(),
} = {}) => {
  const bounds = getWindowBounds(rangeKey, nowValue);
  const todayStart = new Date(nowValue);
  todayStart.setHours(0, 0, 0, 0);

  const nonPendingOrders = orders.filter((order) => !isPending(order.status));
  const pendingOrders = orders.filter((order) => isPending(order.status));

  const inCurrentWindow = (dateValue) =>
    !bounds.start || isWithinRange(dateValue, bounds.start, bounds.end);
  const inPreviousWindow = (dateValue) =>
    Boolean(bounds.prevStart && bounds.prevEnd && isWithinRange(dateValue, bounds.prevStart, bounds.prevEnd));

  const windowOrders = nonPendingOrders.filter((order) => inCurrentWindow(getOrderPlacedAt(order)));
  const prevWindowOrders = nonPendingOrders.filter((order) => inPreviousWindow(getOrderPlacedAt(order)));

  const paidWindowOrders = windowOrders.filter((order) => !isCancelled(order.status));
  const paidPrevOrders = prevWindowOrders.filter((order) => !isCancelled(order.status));
  const allPaidOrders = nonPendingOrders.filter((order) => !isCancelled(order.status));

  const revenuePaise = paidWindowOrders.reduce((sum, order) => sum + (Number(order.total_amount) || 0), 0);
  const prevRevenuePaise = paidPrevOrders.reduce((sum, order) => sum + (Number(order.total_amount) || 0), 0);

  const aovPaise = paidWindowOrders.length > 0 ? Math.round(revenuePaise / paidWindowOrders.length) : 0;
  const prevAovPaise = paidPrevOrders.length > 0 ? Math.round(prevRevenuePaise / paidPrevOrders.length) : 0;

  const ordersToday = allPaidOrders.filter((order) => {
    const placed = getOrderPlacedAt(order);
    return placed && new Date(placed) >= todayStart;
  }).length;

  const windowUsers = profiles.filter((p) => inCurrentWindow(p.created_at)).length;
  const prevWindowUsers = profiles.filter((p) => inPreviousWindow(p.created_at)).length;

  // Customer repeat rate (registered + social guest buyers)
  const customerOrderCounts = new Map();
  for (const order of allPaidOrders) {
    const sourceInfo = getOrderSourceInfo(order);
    const isGuest = sourceInfo.isGuestOrder || !order.user_id;
    const phoneKey = String(order.customer_phone || order.delivery_address?.phone || "").replace(/\D/g, "").slice(-10);
    const handleKey = sourceInfo.handle ? sourceInfo.handle.replace(/^@+/, "").toLowerCase() : "";
    const customerKey = !isGuest
      ? `user:${order.user_id}`
      : (phoneKey || handleKey ? `guest:${phoneKey || handleKey}` : "");
    if (!customerKey) continue;
    customerOrderCounts.set(customerKey, (customerOrderCounts.get(customerKey) || 0) + 1);
  }
  const uniquePayingCustomers = customerOrderCounts.size;
  const repeatCustomers = Array.from(customerOrderCounts.values()).filter((count) => count >= 2).length;
  const repeatCustomerRate = uniquePayingCustomers > 0 ? repeatCustomers / uniquePayingCustomers : 0;

  // Checkout funnel from Supabase orders table (website orders only so DM orders don't inflate conversion)
  const websitePaidOrders = allPaidOrders.filter((order) => {
    const sourceInfo = getOrderSourceInfo(order);
    return !sourceInfo.isGuestOrder && sourceInfo.value === "website";
  });
  const pendingWithItems = pendingOrders.filter((order) => (order.order_items || []).length > 0);
  const startedCheckoutPending = pendingOrders.filter((order) => Boolean(order.checkout_started_at));
  const totalCheckoutStarts = startedCheckoutPending.length + websitePaidOrders.length;
  const checkoutCompletionRate = totalCheckoutStarts > 0
    ? websitePaidOrders.length / totalCheckoutStarts
    : 0;

  // Production pipeline (all non-delivered, non-cancelled active orders + full breakdown)
  const pipelineStages = ORDER_STAGE_OPTIONS.map((stage) => ({
    value: stage.value,
    label: stage.label,
    count: 0,
  }));
  const stageIndex = new Map(pipelineStages.map((stage) => [stage.value, stage]));

  let activeInStudioCount = 0;
  let overdueCount = 0;
  let dueSoonCount = 0;
  let onTimeActiveCount = 0;

  for (const order of nonPendingOrders) {
    const rawStatus = normalizeOrderStatus(order.status);
    const mappedStatus =
      rawStatus === "ready_to_ship" || rawStatus === "shipped"
        ? "dispatched"
        : rawStatus === "canceled"
          ? "cancelled"
          : rawStatus;

    const bucket = stageIndex.get(mappedStatus) || stageIndex.get("paid");
    if (bucket) bucket.count += 1;

    if (!isCancelled(mappedStatus) && mappedStatus !== "delivered" && mappedStatus !== "dispatched") {
      activeInStudioCount += 1;
      const daysLeft = getWorkingDaysRemaining(order, nowValue, dispatchWorkingDays);
      if (daysLeft === 0) {
        overdueCount += 1;
      } else if (daysLeft === 1) {
        dueSoonCount += 1;
        onTimeActiveCount += 1;
      } else {
        onTimeActiveCount += 1;
      }
    }
  }

  const slaOnTimeRate = activeInStudioCount > 0
    ? onTimeActiveCount / activeInStudioCount
    : 1;

  // Top products, categories, add-on attach rates, cities
  const productStats = new Map();
  const categoryStats = new Map();
  const cityStats = new Map();

  let totalItemsSold = 0;
  let priorityShippingCount = 0;
  let priorityCraftingCount = 0;
  let armorInsuranceCount = 0;
  let namePlateCount = 0;
  let customNameCount = 0;
  let productBoxCount = 0;
  let customPhotoCount = 0;
  const dynamicAddOnCounts = new Map();

  for (const order of paidWindowOrders) {
    if (order.shipping_method === "priority") priorityShippingCount += 1;
    if (order.crafting_speed === "priority") priorityCraftingCount += 1;
    if (order.has_insurance) armorInsuranceCount += 1;

    const city = String(order.delivery_address?.city || "").trim();
    const state = String(order.delivery_address?.state || "").trim();
    if (city || state) {
      const geoKey = [city, state].filter(Boolean).join(", ");
      const currGeo = cityStats.get(geoKey) || { label: geoKey, orders: 0, revenuePaise: 0 };
      cityStats.set(geoKey, {
        ...currGeo,
        orders: currGeo.orders + 1,
        revenuePaise: currGeo.revenuePaise + (Number(order.total_amount) || 0),
      });
    }

    for (const item of order.order_items || []) {
      const qty = Math.max(1, Number(item.quantity) || 1);
      const lineRevenue = (Number(item.price) || 0) * qty;
      totalItemsSold += qty;

      const product = item.products || {};
      const productKey = product.id || product.name || "unknown";
      const prevProd = productStats.get(productKey) || {
        id: product.id || productKey,
        name: product.name || "Puchi Puchi item",
        categories: parseListField(product.categories || product.category),
        quantity: 0,
        revenuePaise: 0,
      };
      productStats.set(productKey, {
        ...prevProd,
        quantity: prevProd.quantity + qty,
        revenuePaise: prevProd.revenuePaise + lineRevenue,
      });

      const cats = parseListField(product.categories || product.category);
      const effectiveCats = cats.length > 0 ? cats : ["Uncategorized"];
      for (const cat of effectiveCats) {
        const prevCat = categoryStats.get(cat) || { name: cat, quantity: 0, revenuePaise: 0 };
        categoryStats.set(cat, {
          ...prevCat,
          quantity: prevCat.quantity + qty,
          revenuePaise: prevCat.revenuePaise + lineRevenue,
        });
      }

      const upload = Array.isArray(item.custom_uploads)
        ? item.custom_uploads[0]
        : item.custom_uploads;

      if (upload) {
        if (upload.image_url) customPhotoCount += 1;
        const selectedAddOns = getSelectedAddOnList(upload);
        if (selectedAddOns.length > 0) {
          for (const addon of selectedAddOns) {
            const label = String(addon.label || addon.id || "").trim();
            if (!label) continue;
            const lowerLabel = label.toLowerCase();
            if (addon.id === "product_box" || lowerLabel.includes("product box") || lowerLabel.includes("gift")) {
              productBoxCount += 1;
            } else if (addon.id === "name_plate" || lowerLabel.includes("name plate")) {
              namePlateCount += 1;
            } else if (addon.id === "custom_name" || lowerLabel.includes("name on base")) {
              customNameCount += 1;
            } else {
              dynamicAddOnCounts.set(label, (dynamicAddOnCounts.get(label) || 0) + 1);
            }
          }
        } else {
          if (upload.product_box) productBoxCount += 1;
          if (upload.base_text) {
            if (upload.custom_text_type === "name_plate") {
              namePlateCount += 1;
            } else {
              customNameCount += 1;
            }
          }
        }
      }
    }
  }

  const orderDenom = paidWindowOrders.length || 1;
  const itemLineCount = paidWindowOrders.reduce(
    (count, order) => count + (order.order_items || []).length,
    0,
  ) || 1;

  const addOnRates = [
    { label: "Priority Crafting", count: priorityCraftingCount, rate: priorityCraftingCount / orderDenom },
    { label: "Shipping Armor", count: armorInsuranceCount, rate: armorInsuranceCount / orderDenom },
    { label: "Priority Shipping", count: priorityShippingCount, rate: priorityShippingCount / orderDenom },
    { label: "Product Gift Box", count: productBoxCount, rate: productBoxCount / itemLineCount },
    { label: "Name Plate (+₹100)", count: namePlateCount, rate: namePlateCount / itemLineCount },
    { label: "Custom Photo Ref", count: customPhotoCount, rate: customPhotoCount / itemLineCount },
    { label: "Custom Name", count: customNameCount, rate: customNameCount / itemLineCount },
    ...Array.from(dynamicAddOnCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([label, count]) => ({
        label,
        count,
        rate: count / itemLineCount,
      })),
  ];

  // Inventory health (ready-to-ship products only; custom products are made on order)
  const activeProducts = products.filter((product) => product.is_active !== false);
  const lowStockVariants = [];
  let totalStockUnits = 0;

  for (const product of activeProducts) {
    if (isCustomProduct(product)) continue;
    for (const variant of product.product_variants || []) {
      if (variant.is_active === false) continue;
      const stock = Math.max(0, Number(variant.stock) || 0);
      totalStockUnits += stock;
      if (stock <= 3) {
        lowStockVariants.push({
          id: variant.id,
          productId: product.id,
          productName: product.name,
          variantName: variant.name || "Standard",
          stock,
        });
      }
    }
  }
  lowStockVariants.sort((a, b) => a.stock - b.stock);

  // Review metrics
  const approvedReviews = reviews.filter((r) => r.is_approved);
  const pendingReviews = reviews.filter((r) => !r.is_approved);
  const avgRating = approvedReviews.length > 0
    ? approvedReviews.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) / approvedReviews.length
    : 0;

  return {
    rangeKey: bounds.key,
    hasPreviousComparison: Boolean(bounds.days),
    kpis: {
      revenuePaise,
      revenueDelta: bounds.days ? calculateDeltaPercent(revenuePaise, prevRevenuePaise) : null,
      paidOrdersCount: paidWindowOrders.length,
      ordersDelta: bounds.days ? calculateDeltaPercent(paidWindowOrders.length, paidPrevOrders.length) : null,
      ordersToday,
      activeInStudioCount,
      aovPaise,
      aovDelta: bounds.days ? calculateDeltaPercent(aovPaise, prevAovPaise) : null,
      totalItemsSold,
      itemsPerOrder: paidWindowOrders.length > 0 ? totalItemsSold / paidWindowOrders.length : 0,
      newUsersCount: windowUsers,
      usersDelta: bounds.days ? calculateDeltaPercent(windowUsers, prevWindowUsers) : null,
      totalUsersCount: profiles.length,
      repeatCustomerRate,
      repeatCustomers,
      uniquePayingCustomers,
      cancelledCount: windowOrders.filter((o) => isCancelled(o.status)).length,
      cancellationRate: windowOrders.length > 0
        ? windowOrders.filter((o) => isCancelled(o.status)).length / windowOrders.length
        : 0,
      activeProductsCount: activeProducts.length,
      totalProductsCount: products.length,
      totalStockUnits,
      lowStockCount: lowStockVariants.length,
      avgRating,
      approvedReviewsCount: approvedReviews.length,
      pendingReviewsCount: pendingReviews.length,
    },
    checkoutFunnel: {
      activeCarts: pendingWithItems.length,
      startedCheckout: startedCheckoutPending.length,
      completedOrders: websitePaidOrders.length,
      completionRate: checkoutCompletionRate,
    },
    sla: {
      activeInStudioCount,
      overdueCount,
      dueSoonCount,
      onTimeRate: slaOnTimeRate,
    },
    pipelineStages: pipelineStages.map((stage) => ({
      ...stage,
      displayLabel: stage.label || formatOrderStatus(stage.value),
    })),
    dailySeries: buildDailyRevenueSeries(nonPendingOrders, bounds.key, nowValue),
    topProducts: Array.from(productStats.values())
      .sort((a, b) => b.revenuePaise - a.revenuePaise || b.quantity - a.quantity)
      .slice(0, 6),
    categoryBreakdown: Array.from(categoryStats.values())
      .sort((a, b) => b.revenuePaise - a.revenuePaise)
      .slice(0, 7),
    topCities: Array.from(cityStats.values())
      .sort((a, b) => b.orders - a.orders || b.revenuePaise - a.revenuePaise)
      .slice(0, 6),
    addOnRates,
    lowStockVariants: lowStockVariants.slice(0, 8),
    recentOrders: nonPendingOrders.slice(0, 7),
  };
};
