import { formatOrderNumber, formatOrderStatus } from "../../utils/orders.js";

export const ORDER_CHANNELS = [
  { value: "website", label: "Website" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "instagram", label: "Instagram" },
  { value: "other", label: "Other" },
];

export const normalizeOrderSource = (value) => {
  const normalized = String(value || "website").trim().toLowerCase();
  if (normalized === "whatsapp" || normalized === "wa") return "whatsapp";
  if (normalized === "instagram" || normalized === "ig") return "instagram";
  if (normalized === "other" || normalized === "manual") return "other";
  return "website";
};

export const getOrderSourceInfo = (order) => {
  const rawSource =
    order?.order_source ||
    order?.delivery_address?.order_source ||
    "website";
  const value = normalizeOrderSource(rawSource);
  const handle = String(
    order?.social_handle ||
    order?.delivery_address?.social_handle ||
    "",
  ).trim();
  const notes = String(
    order?.order_notes ||
    order?.delivery_address?.admin_notes ||
    "",
  ).trim();
  const isGuestOrder = Boolean(order?.delivery_address?.is_guest_order);

  const labelMap = {
    website: "Website",
    whatsapp: "WhatsApp",
    instagram: "Instagram",
    other: "Direct",
  };

  return {
    value,
    label: labelMap[value] || "Website",
    handle,
    notes,
    isGuestOrder,
  };
};

export const isMissingOrderSourceColumnsError = (error) => {
  const errorText = [
    error?.code,
    error?.message,
    error?.details,
    error?.hint,
  ].filter(Boolean).join(" ").toLowerCase();

  return (
    errorText.includes("order_source") ||
    errorText.includes("social_handle") ||
    errorText.includes("order_notes")
  );
};

export const formatWhatsAppLink = (phone) => {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 10) return "";
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${normalized}`;
};

export const formatOrderSummaryForMessage = ({ order, customer, currencyFormatter }) => {
  const orderNo = formatOrderNumber(order);
  const stage = formatOrderStatus(order?.status);
  const total = currencyFormatter.format((order?.total_amount || 0) / 100);
  const itemsText = (order?.order_items || [])
    .map((item) => {
      const name = item.products?.name || "Figurine";
      const variant = item.product_variants?.name ? ` (${item.product_variants.name})` : "";
      return `• ${item.quantity || 1}x ${name}${variant}`;
    })
    .join("\n");

  const lines = [
    `Order #${orderNo} — ${customer?.name || "Customer"}`,
    `Stage: ${stage}`,
    itemsText,
    `Total: ${total}`,
  ];

  if (order?.tracking_id) {
    lines.push(`Tracking ID: ${order.tracking_id}`);
  }

  return lines.filter(Boolean).join("\n");
};
