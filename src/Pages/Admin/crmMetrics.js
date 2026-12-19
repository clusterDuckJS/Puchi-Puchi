import { formatOrderStatus } from "../../utils/orders.js";
import { parseListField } from "../../utils/products.js";
import { getOrderSourceInfo } from "./orderUtils.js";

const USER_DISPLAY_ID_START = 1;

const isCancelledOrder = (status) => {
  const normalized = String(status || "").trim().toLowerCase();
  return normalized === "cancelled" || normalized === "canceled";
};

const getProfileName = (profile) => (
  [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") ||
  profile?.email ||
  "Customer"
);

const withSequentialDisplayIds = (items, startAt) => {
  const displayIdsById = [...items]
    .sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0))
    .reduce((map, item, index) => ({
      ...map,
      [item.id]: String(startAt + index).padStart(4, "0"),
    }), {});

  return items.map((item) => ({
    ...item,
    display_id: displayIdsById[item.id],
  }));
};

export const computeReviewAnalytics = (reviews = []) => {
  const total = reviews.length;
  const approved = reviews.filter((r) => r.is_approved);
  const pending = reviews.filter((r) => !r.is_approved);
  const withPhotos = reviews.filter((r) => Boolean(r.review_image_url));
  const replied = reviews.filter((r) => Boolean(String(r.admin_reply_text || "").trim()));
  const repliedApproved = approved.filter((r) => Boolean(String(r.admin_reply_text || "").trim()));
  const unrepliedApproved = approved.filter((r) => !String(r.admin_reply_text || "").trim());

  const avgRating = approved.length > 0
    ? approved.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) / approved.length
    : 0;

  const distribution = [5, 4, 3, 2, 1].map((stars) => {
    const count = reviews.filter((r) => Math.round(Number(r.rating) || 0) === stars).length;
    return {
      stars,
      count,
      share: total > 0 ? count / total : 0,
    };
  });

  const productCounts = new Map();
  for (const review of reviews) {
    const name = String(review.product_name || "").trim();
    if (!name) continue;
    productCounts.set(name, (productCounts.get(name) || 0) + 1);
  }

  const topProducts = Array.from(productCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  return {
    total,
    approvedCount: approved.length,
    pendingCount: pending.length,
    withPhotosCount: withPhotos.length,
    repliedCount: replied.length,
    repliedApprovedCount: repliedApproved.length,
    unrepliedApprovedCount: unrepliedApproved.length,
    replyRate: total > 0 ? replied.length / total : 0,
    approvedReplyRate: approved.length > 0 ? repliedApproved.length / approved.length : 0,
    avgRating,
    distribution,
    topProducts,
  };
};

export const buildUnifiedCustomers = ({ profiles = [], orders = [] } = {}) => {
  const numberedProfiles = withSequentialDisplayIds(profiles, USER_DISPLAY_ID_START);
  const customersByKey = new Map();

  for (const profile of numberedProfiles) {
    customersByKey.set(`user:${profile.id}`, {
      key: `user:${profile.id}`,
      id: profile.id,
      displayId: `#${profile.display_id}`,
      isGuest: false,
      channel: "website",
      socialHandle: "",
      name: getProfileName(profile),
      email: profile.email || "",
      phone: profile.phone || "",
      joinedAt: profile.created_at || null,
      city: "",
      state: "",
      latestAddress: null,
      orderCount: 0,
      cancelledCount: 0,
      totalSpent: 0,
      lastOrderAt: null,
      channelsUsed: new Set(),
      categoriesBought: new Map(),
      orders: [],
    });
  }

  for (const order of orders) {
    if (String(order.status || "").toLowerCase() === "pending") continue;

    const sourceInfo = getOrderSourceInfo(order);
    const isGuest = sourceInfo.isGuestOrder || !order.user_id || !customersByKey.has(`user:${order.user_id}`);
    const phoneKey = String(order.customer_phone || order.delivery_address?.phone || "").replace(/\D/g, "").slice(-10);
    const handleKey = sourceInfo.handle ? sourceInfo.handle.replace(/^@+/, "").toLowerCase() : "";
    const nameKey = String(order.customer_name || "").trim().toLowerCase();

    const customerKey = !isGuest
      ? `user:${order.user_id}`
      : `guest:${phoneKey || handleKey || nameKey || order.id}`;

    let customer = customersByKey.get(customerKey);

    if (!customer) {
      customer = {
        key: customerKey,
        id: customerKey,
        displayId: sourceInfo.label === "Instagram" ? "IG Guest" : sourceInfo.label === "WhatsApp" ? "WA Guest" : "Guest",
        isGuest: true,
        channel: sourceInfo.value,
        socialHandle: sourceInfo.handle,
        name: order.customer_name || sourceInfo.handle || "Social Customer",
        email: order.customer_email || "",
        phone: order.customer_phone || order.delivery_address?.phone || "",
        joinedAt: order.paid_at || order.created_at || null,
        city: "",
        state: "",
        latestAddress: null,
        orderCount: 0,
        cancelledCount: 0,
        totalSpent: 0,
        lastOrderAt: null,
        channelsUsed: new Set(),
        categoriesBought: new Map(),
        orders: [],
      };
      customersByKey.set(customerKey, customer);
    }

    customer.channelsUsed.add(sourceInfo.value);
    if (!customer.socialHandle && sourceInfo.handle) customer.socialHandle = sourceInfo.handle;
    if (!customer.phone && (order.customer_phone || order.delivery_address?.phone)) {
      customer.phone = order.customer_phone || order.delivery_address?.phone || "";
    }
    if (!customer.email && order.customer_email) {
      customer.email = order.customer_email;
    }

    const orderTime = order.paid_at || order.created_at || null;
    if (orderTime && (!customer.lastOrderAt || new Date(orderTime) > new Date(customer.lastOrderAt))) {
      customer.lastOrderAt = orderTime;
      if (order.delivery_address) {
        customer.latestAddress = order.delivery_address;
        customer.city = order.delivery_address.city || customer.city;
        customer.state = order.delivery_address.state || customer.state;
      }
    }

    if (!customer.city && order.delivery_address?.city) {
      customer.city = order.delivery_address.city;
      customer.state = order.delivery_address.state || "";
    }

    customer.orders.push({
      ...order,
      channelLabel: sourceInfo.label,
      channelValue: sourceInfo.value,
      statusLabel: formatOrderStatus(order.status),
    });

    if (isCancelledOrder(order.status)) {
      customer.cancelledCount += 1;
    } else {
      customer.orderCount += 1;
      customer.totalSpent += Number(order.total_amount) || 0;

      for (const item of order.order_items || []) {
        const cats = parseListField(item.products?.categories || item.products?.category);
        for (const cat of cats) {
          customer.categoriesBought.set(cat, (customer.categoriesBought.get(cat) || 0) + (item.quantity || 1));
        }
      }
    }
  }

  return Array.from(customersByKey.values()).map((customer) => ({
    ...customer,
    channelsUsed: Array.from(customer.channelsUsed),
    topCategories: Array.from(customer.categoriesBought.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name]) => name),
    orders: [...customer.orders].sort(
      (a, b) => new Date(b.paid_at || b.created_at || 0) - new Date(a.paid_at || a.created_at || 0),
    ),
  }));
};
