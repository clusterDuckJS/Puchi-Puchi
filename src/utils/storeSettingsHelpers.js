export const DEFAULT_CUSTOM_DISPATCH_DAYS = 5;
export const DEFAULT_CUSTOM_MONTHLY_LIMIT = 20;

export const getDefaultStoreSettings = () => ({
  customDispatchWorkingDays: DEFAULT_CUSTOM_DISPATCH_DAYS,
  customMonthlyOrderLimit: DEFAULT_CUSTOM_MONTHLY_LIMIT,
  customSlotsOverride: null,
  customOrdersThisMonth: 0,
  remainingSlots: DEFAULT_CUSTOM_MONTHLY_LIMIT,
  isFallback: true,
});

export const formatWorkingDaysLabel = (workingDays = DEFAULT_CUSTOM_DISPATCH_DAYS) => {
  const count = Math.max(1, Number(workingDays) || DEFAULT_CUSTOM_DISPATCH_DAYS);
  return `${count} working day${count === 1 ? "" : "s"}`;
};

export const getCurrentMonthLabel = (nowValue = new Date()) => (
  new Intl.DateTimeFormat("en-IN", {
    month: "long",
  }).format(nowValue)
);

export const normalizeAvailabilityPayload = (payload, fallbackOverride = false) => {
  const dispatchDays = Math.max(
    1,
    Math.min(60, Math.round(Number(payload?.custom_dispatch_working_days) || DEFAULT_CUSTOM_DISPATCH_DAYS)),
  );
  const monthlyLimit = Math.max(
    0,
    Math.min(1000, Math.round(Number(payload?.custom_monthly_order_limit ?? DEFAULT_CUSTOM_MONTHLY_LIMIT))),
  );
  const rawOverride = payload?.custom_slots_override;
  const slotsOverride = rawOverride === null || rawOverride === undefined || rawOverride === ""
    ? null
    : Math.max(0, Math.min(1000, Math.round(Number(rawOverride))));
  const ordersThisMonth = Math.max(0, Math.round(Number(payload?.custom_orders_this_month) || 0));
  const computedRemaining = slotsOverride !== null
    ? slotsOverride
    : Math.max(0, monthlyLimit - ordersThisMonth);
  const remainingSlots = payload?.remaining_slots !== undefined && payload?.remaining_slots !== null
    ? Math.max(0, Math.round(Number(payload.remaining_slots)))
    : computedRemaining;

  return {
    customDispatchWorkingDays: dispatchDays,
    customMonthlyOrderLimit: monthlyLimit,
    customSlotsOverride: slotsOverride,
    customOrdersThisMonth: ordersThisMonth,
    remainingSlots,
    isFallback: fallbackOverride,
  };
};
