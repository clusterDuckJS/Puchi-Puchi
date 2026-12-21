import assert from "node:assert/strict";
import test from "node:test";
import {
  addWorkingDays,
  formatOrderNumber,
  formatOrderStatus,
  getOrderDueDate,
  getOrderStageIndex,
} from "./orders.js";
import {
  buildLegacyAddOnFlags,
  getLowestPricedVariant,
  getLowestVariantPrice,
  getProductAddOns,
  getSelectedAddOnList,
  getVariantDiscountPercent,
  getVariantDisplayPrice,
  isCustomProduct,
  isProductAvailable,
  parseListField,
} from "./products.js";
import {
  formatWorkingDaysLabel,
  getDefaultStoreSettings,
  normalizeAvailabilityPayload,
} from "./storeSettingsHelpers.js";
import { sanitizeRichText, stripRichText } from "./richText.js";
import { extractCustomUploadPath, sortGalleryItemsNewestFirst } from "./mediaHelpers.js";
import {
  buildGaItem,
  getGoogleTagScriptUrl,
  isAdminRoutePath,
  isLocalHostname,
  isValidGaMeasurementId,
  shouldTrackAnalytics,
  toRupees,
} from "./analytics.js";
import {
  buildDailyRevenueSeries,
  calculateDeltaPercent,
  computeDashboardIntelligence,
  formatCompactCurrency,
  formatDuration,
  formatPercent,
} from "../Pages/Admin/analyticsMetrics.js";
import {
  formatOrderSummaryForMessage,
  formatWhatsAppLink,
  getOrderSourceInfo,
  normalizeOrderSource,
} from "../Pages/Admin/orderUtils.js";
import {
  buildUnifiedCustomers,
  computeReviewAnalytics,
} from "../Pages/Admin/crmMetrics.js";
import {
  buildFaqSchema,
  buildProductDescription,
  buildProductSchema,
  formatJsonLd,
  plainText,
  truncateMetaDescription,
} from "./seo.js";
import {
  FAQ_DATA,
  getCategoryPath,
  matchesCategorySlug,
} from "./seoData.js";

test("parseListField handles arrays, comma-separated strings, and empty values", () => {
  assert.deepEqual(parseListField([" Anime ", "", "Chibi"]), ["Anime", "Chibi"]);
  assert.deepEqual(parseListField("Gaming, Funko, "), ["Gaming", "Funko"]);
  assert.deepEqual(parseListField(null), []);
});

test("variant price helpers prefer positive discount prices and active variants", () => {
  const variants = [
    { id: "v1", price: 50000, discount_price: 42000, is_active: true },
    { id: "v2", price: 30000, discount_price: null, is_active: false },
    { id: "v3", price: 65000, discount_price: null, is_active: true },
  ];

  assert.equal(getVariantDisplayPrice(variants[0]), 42000);
  assert.equal(getVariantDisplayPrice(variants[1]), 30000);
  assert.equal(getLowestVariantPrice(variants), 42000);
  assert.equal(getLowestPricedVariant(variants.filter((v) => v.is_active))?.id, "v1");
});

test("order helpers format numbers, stages, and working-day due dates", () => {
  assert.equal(formatOrderNumber({ id: "abcdef12-3456", order_number: 185 }), "0185");
  assert.equal(formatOrderNumber({ id: "abcdef12-3456" }), "ABCDEF12");
  assert.equal(formatOrderStatus("magic_modelling"), "Magic Modelling");
  assert.equal(getOrderStageIndex("dispatched"), 6);

  // Monday 2026-11-30 + 5 working days = Monday 2026-12-07
  const due = addWorkingDays("2026-11-30T10:00:00.000Z", 5);
  assert.equal(due?.toISOString().slice(0, 10), "2026-12-07");
});

test("richText helpers escape plain text and strip tags safely without DOM", () => {
  assert.equal(sanitizeRichText("Hello & <world>"), "");
  assert.equal(sanitizeRichText("Hello & friends"), "Hello &amp; friends");
  assert.equal(stripRichText("<p>Hello <b>Chibi</b></p>").trim(), "Hello Chibi");
});

test("extractCustomUploadPath handles relative paths and legacy Supabase public/signed URLs", () => {
  assert.equal(
    extractCustomUploadPath("user-123/photo.webp"),
    "user-123/photo.webp",
  );
  assert.equal(
    extractCustomUploadPath("https://example.supabase.co/storage/v1/object/public/custom-uploads/user-123/photo.webp"),
    "user-123/photo.webp",
  );
  assert.equal(
    extractCustomUploadPath("https://example.supabase.co/storage/v1/object/sign/custom-uploads/user-123/photo.webp?token=abc"),
    "user-123/photo.webp",
  );
  assert.equal(extractCustomUploadPath(""), "");
});

test("sortGalleryItemsNewestFirst puts newly uploaded items first using timestamps and filename prefixes", () => {
  const sorted = sortGalleryItemsNewestFirst([
    { name: "1788003268054-oldest.webp", createdAt: "2026-08-29T11:34:29.000Z" },
    { name: "1796580000000-newest.webp", createdAt: "2026-12-06T18:00:00.000Z" },
    { name: "1788003279928-middle.webp", createdAt: "2026-08-29T11:34:40.000Z" },
  ]);

  assert.deepEqual(
    sorted.map((item) => item.name),
    ["1796580000000-newest.webp", "1788003279928-middle.webp", "1788003268054-oldest.webp"],
  );
});

test("analytics helpers validate Google tag IDs and exclude localhost and /admin routes", () => {
  assert.equal(isValidGaMeasurementId("G-ABC123XYZ0"), true);
  assert.equal(isValidGaMeasurementId("GTM-NN6K92C7"), true);
  assert.equal(isValidGaMeasurementId("GT-ABC123"), true);
  assert.equal(isValidGaMeasurementId("144595539"), false);
  assert.equal(isValidGaMeasurementId(""), false);

  assert.equal(
    getGoogleTagScriptUrl("GTM-NN6K92C7"),
    "https://www.googletagmanager.com/gtm.js?id=GTM-NN6K92C7",
  );
  assert.equal(
    getGoogleTagScriptUrl("G-ABC123XYZ0"),
    "https://www.googletagmanager.com/gtag/js?id=G-ABC123XYZ0",
  );

  assert.equal(isLocalHostname("localhost"), true);
  assert.equal(isLocalHostname("127.0.0.1"), true);
  assert.equal(isLocalHostname("::1"), true);
  assert.equal(isLocalHostname("puchipuchi.in"), false);

  assert.equal(isAdminRoutePath("/admin"), true);
  assert.equal(isAdminRoutePath("/admin/orders"), true);
  assert.equal(isAdminRoutePath("/shop"), false);

  assert.equal(
    shouldTrackAnalytics({
      measurementId: "GTM-NN6K92C7",
      hostname: "puchipuchi.in",
      pathname: "/shop",
    }),
    true,
  );
  assert.equal(
    shouldTrackAnalytics({
      measurementId: "GTM-NN6K92C7",
      hostname: "localhost",
      pathname: "/shop",
    }),
    false,
  );
  assert.equal(
    shouldTrackAnalytics({
      measurementId: "GTM-NN6K92C7",
      hostname: "puchipuchi.in",
      pathname: "/admin/login",
    }),
    false,
  );
  assert.equal(
    shouldTrackAnalytics({
      measurementId: "144595539",
      hostname: "puchipuchi.in",
      pathname: "/shop",
    }),
    false,
  );
});

test("buildGaItem converts paise prices to INR rupees and maps product metadata", () => {
  assert.equal(toRupees(49900), 499);
  assert.deepEqual(
    buildGaItem({
      product: { id: "p1", slug: "miso-cat", name: "Miso Cat", categories: "Anime, Chibi" },
      variant: { id: "v1", name: "Standard", price: 59900, discount_price: 49900 },
      quantity: 2,
      index: 0,
    }),
    {
      item_id: "miso-cat",
      item_name: "Miso Cat",
      item_variant: "Standard",
      item_category: "Anime",
      item_category2: "Chibi",
      price: 499,
      quantity: 2,
      index: 0,
    },
  );
});

test("dashboard metrics helpers compute deltas, durations, daily revenue series, and intelligence KPIs", () => {
  assert.equal(calculateDeltaPercent(150, 100), 50);
  assert.equal(calculateDeltaPercent(50, 100), -50);
  assert.equal(calculateDeltaPercent(100, 0), 100);
  assert.equal(calculateDeltaPercent(0, 0), 0);

  assert.equal(formatDuration(45), "45s");
  assert.equal(formatDuration(125), "2m 05s");
  assert.equal(formatPercent(0.642, 1), "64.2%");
  assert.equal(formatCompactCurrency(12500), "₹12.5k");
  assert.equal(formatCompactCurrency(150000), "₹1.50L");

  const now = new Date("2026-12-16T12:00:00.000Z");
  const orders = [
    {
      id: "ord-1",
      user_id: "u1",
      status: "paid",
      total_amount: 150000,
      created_at: "2026-12-15T10:00:00.000Z",
      paid_at: "2026-12-15T10:00:00.000Z",
      shipping_method: "priority",
      has_insurance: true,
      crafting_speed: "priority",
      delivery_address: { city: "Bengaluru", state: "Karnataka" },
      order_items: [
        {
          id: "i1",
          quantity: 2,
          price: 60000,
          products: { id: "p1", name: "Miso Cat", categories: ["Pets", "Chibi"] },
          custom_uploads: [{ id: "cu1", image_url: "u1/ref.webp", product_box: true, base_text: "Miso", custom_text_type: "name_plate" }],
        },
      ],
    },
    {
      id: "ord-2",
      user_id: "u1",
      status: "delivered",
      total_amount: 90000,
      created_at: "2026-12-10T10:00:00.000Z",
      paid_at: "2026-12-10T10:00:00.000Z",
      shipping_method: "standard",
      has_insurance: false,
      crafting_speed: "standard",
      delivery_address: { city: "Mumbai", state: "Maharashtra" },
      order_items: [
        {
          id: "i2",
          quantity: 1,
          price: 90000,
          products: { id: "p2", name: "Pixel Hero", categories: ["Gaming"] },
          custom_uploads: [],
        },
      ],
    },
    {
      id: "ord-pending",
      user_id: "u2",
      status: "pending",
      total_amount: 50000,
      created_at: "2026-12-16T08:00:00.000Z",
      checkout_started_at: "2026-12-16T08:05:00.000Z",
      order_items: [{ id: "i3", quantity: 1, price: 50000, products: { id: "p1", name: "Miso Cat" } }],
    },
  ];

  const series = buildDailyRevenueSeries(orders, "7d", now);
  assert.equal(series.length, 7);
  assert.equal(series.reduce((sum, day) => sum + day.revenuePaise, 0), 240000);

  const summary = computeDashboardIntelligence({
    orders,
    profiles: [
      { id: "u1", created_at: "2026-12-01T00:00:00.000Z" },
      { id: "u2", created_at: "2026-12-14T00:00:00.000Z" },
    ],
    products: [
      {
        id: "p1",
        name: "Miso Cat",
        is_active: true,
        product_variants: [{ id: "v1", name: "Standard", stock: 2, is_active: true }],
      },
    ],
    reviews: [
      { id: "r1", rating: 5, is_approved: true },
      { id: "r2", rating: 4, is_approved: false },
    ],
    rangeKey: "30d",
    nowValue: now,
  });

  assert.equal(summary.kpis.revenuePaise, 240000);
  assert.equal(summary.kpis.paidOrdersCount, 2);
  assert.equal(summary.kpis.aovPaise, 120000);
  assert.equal(summary.kpis.repeatCustomerRate, 1);
  assert.equal(summary.kpis.lowStockCount, 1);
  assert.equal(summary.kpis.pendingReviewsCount, 1);
  assert.equal(summary.checkoutFunnel.activeCarts, 1);
  assert.equal(summary.checkoutFunnel.startedCheckout, 1);
  assert.equal(summary.checkoutFunnel.completedOrders, 2);
  assert.equal(summary.topProducts[0].name, "Miso Cat");
});

test("orderUtils normalizes social channels, formats WhatsApp links, and builds DM summaries", () => {
  assert.equal(normalizeOrderSource("WA"), "whatsapp");
  assert.equal(normalizeOrderSource("ig"), "instagram");
  assert.equal(normalizeOrderSource("website"), "website");

  const igOrder = {
    id: "12345678-aaaa",
    order_number: 204,
    status: "magic_modelling",
    total_amount: 149900,
    order_source: "instagram",
    social_handle: "@chibi_lover",
    tracking_id: "IND12345",
    order_items: [
      {
        quantity: 2,
        products: { name: "Miso Cat" },
        product_variants: { name: "Standard" },
      },
    ],
  };

  assert.deepEqual(getOrderSourceInfo(igOrder), {
    value: "instagram",
    label: "Instagram",
    handle: "@chibi_lover",
    notes: "",
    isGuestOrder: false,
  });

  const fallbackWaOrder = {
    id: "999",
    delivery_address: {
      order_source: "whatsapp",
      admin_notes: "Paid via GPay",
      is_guest_order: true,
    },
  };

  assert.deepEqual(getOrderSourceInfo(fallbackWaOrder), {
    value: "whatsapp",
    label: "WhatsApp",
    handle: "",
    notes: "Paid via GPay",
    isGuestOrder: true,
  });

  assert.equal(formatWhatsAppLink("9876543210"), "https://wa.me/919876543210");
  assert.equal(formatWhatsAppLink("+91 98765 43210"), "https://wa.me/919876543210");
  assert.equal(formatWhatsAppLink("123"), "");

  const summary = formatOrderSummaryForMessage({
    order: igOrder,
    customer: { name: "Asha" },
    currencyFormatter: new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }),
  });
  assert.match(summary, /Order #0204 — Asha/);
  assert.match(summary, /Magic Modelling/);
  assert.match(summary, /2x Miso Cat \(Standard\)/);
  assert.match(summary, /Tracking ID: IND12345/);
});

test("crmMetrics computes review analytics and merges registered + social guest customers", () => {
  const reviewStats = computeReviewAnalytics([
    { id: "r1", rating: 5, is_approved: true, review_image_url: "a.webp", admin_reply_text: "Thank you!", product_name: "Miso Cat" },
    { id: "r2", rating: 4, is_approved: true, product_name: "Miso Cat" },
    { id: "r3", rating: 5, is_approved: false, product_name: "Pixel Hero" },
  ]);

  assert.equal(reviewStats.total, 3);
  assert.equal(reviewStats.approvedCount, 2);
  assert.equal(reviewStats.pendingCount, 1);
  assert.equal(reviewStats.withPhotosCount, 1);
  assert.equal(reviewStats.repliedCount, 1);
  assert.equal(reviewStats.avgRating, 4.5);
  assert.equal(reviewStats.topProducts[0].name, "Miso Cat");

  const unified = buildUnifiedCustomers({
    profiles: [
      { id: "u1", first_name: "Asha", last_name: "Rao", email: "asha@example.com", created_at: "2026-12-01T00:00:00Z" },
    ],
    orders: [
      {
        id: "o1",
        user_id: "u1",
        status: "paid",
        total_amount: 100000,
        paid_at: "2026-12-10T00:00:00Z",
        delivery_address: { city: "Bengaluru", state: "Karnataka" },
        order_items: [{ quantity: 1, products: { name: "Miso Cat", categories: ["Pets"] } }],
      },
      {
        id: "o2",
        user_id: "admin-1",
        status: "paid",
        total_amount: 75000,
        paid_at: "2026-12-12T00:00:00Z",
        customer_name: "Rohan IG",
        customer_phone: "9876543210",
        delivery_address: { order_source: "instagram", social_handle: "@rohan_art", is_guest_order: true, city: "Pune" },
        order_items: [{ quantity: 1, products: { name: "Pixel Hero", categories: ["Gaming"] } }],
      },
    ],
  });

  assert.equal(unified.length, 2);
  const reg = unified.find((c) => !c.isGuest);
  const guest = unified.find((c) => c.isGuest);
  assert.equal(reg?.orderCount, 1);
  assert.equal(reg?.totalSpent, 100000);
  assert.equal(reg?.city, "Bengaluru");
  assert.equal(guest?.displayId, "IG Guest");
  assert.equal(guest?.socialHandle, "@rohan_art");
  assert.equal(guest?.totalSpent, 75000);
});

test("custom product helpers, discount percentages, and store availability normalization", () => {
  assert.equal(isCustomProduct({ is_custom: true }), true);
  assert.equal(isCustomProduct({ is_custom: false, categories: ["Made Just for You"] }), true);
  assert.equal(isCustomProduct({ is_custom: false, categories: ["Gaming"] }), false);

  assert.equal(getVariantDiscountPercent({ price: 100000, discount_price: 75000 }), 25);
  assert.equal(getVariantDiscountPercent({ price: 100000, discount_price: null }), 0);

  const customProduct = {
    is_custom: true,
    product_variants: [{ id: "v1", stock: 0, is_active: true }],
  };
  const standardProduct = {
    is_custom: false,
    product_variants: [{ id: "v2", stock: 0, is_active: true }],
  };

  assert.equal(isProductAvailable(customProduct, { remainingSlots: 8 }), true);
  assert.equal(isProductAvailable(customProduct, { remainingSlots: 0 }), false);
  assert.equal(isProductAvailable(standardProduct, { remainingSlots: 8 }), false);

  assert.equal(formatWorkingDaysLabel(1), "1 working day");
  assert.equal(formatWorkingDaysLabel(5), "5 working days");

  const defaults = getDefaultStoreSettings();
  assert.equal(defaults.customDispatchWorkingDays, 5);
  assert.equal(defaults.remainingSlots, 20);
  assert.equal(defaults.storePaused, false);
  assert.equal(defaults.storeReopenDate, "soon");

  const normalized = normalizeAvailabilityPayload({
    custom_dispatch_working_days: 7,
    custom_monthly_order_limit: 25,
    custom_orders_this_month: 6,
    custom_slots_override: null,
    store_paused: true,
    store_reopen_date: "December 25th",
  });
  assert.equal(normalized.customDispatchWorkingDays, 7);
  assert.equal(normalized.remainingSlots, 19);
  assert.equal(normalized.storePaused, true);
  assert.equal(normalized.storeReopenDate, "December 25th");

  const overridden = normalizeAvailabilityPayload({
    custom_dispatch_working_days: 10,
    custom_monthly_order_limit: 25,
    custom_orders_this_month: 6,
    custom_slots_override: 4,
  });
  assert.equal(overridden.remainingSlots, 4);

  const intel = computeDashboardIntelligence({
    products: [
      {
        id: "p-custom",
        name: "Custom Solo",
        is_custom: true,
        is_active: true,
        product_variants: [{ id: "vc", name: "Standard", stock: 0, is_active: true }],
      },
      {
        id: "p-std",
        name: "Miso Cat",
        is_custom: false,
        is_active: true,
        product_variants: [{ id: "vs", name: "Standard", stock: 2, is_active: true }],
      },
    ],
  });
  assert.equal(intel.kpis.lowStockCount, 1);
  assert.equal(intel.lowStockVariants[0].productName, "Miso Cat");

  // Dynamic add-ons helpers & legacy fallback
  const legacyAddOns = getProductAddOns({
    allow_name_plate: true,
    allow_custom_name: false,
    allow_product_box: true,
  });
  assert.equal(legacyAddOns.length, 2);
  assert.equal(legacyAddOns[0].id, "name_plate");
  assert.equal(legacyAddOns[1].id, "product_box");

  // Empty array on add_ons explicitly means 0 add-ons even if legacy flags are true
  assert.deepEqual(
    getProductAddOns({ add_ons: [], allow_name_plate: true }),
    [],
  );

  const customAddOns = getProductAddOns({
    add_ons: [
      { id: "led_base", label: "LED Acrylic Base", price: 25000, requires_text: false },
      { id: "engraving", label: "Custom Engraving", price: 12000, requires_text: true, text_label: "Message" },
    ],
  });
  assert.equal(customAddOns.length, 2);
  assert.equal(customAddOns[1].text_label, "Message");
  assert.deepEqual(buildLegacyAddOnFlags(customAddOns), {
    allow_name_plate: true,
    allow_custom_name: false,
    allow_product_box: false,
  });

  assert.deepEqual(
    getSelectedAddOnList({
      selected_add_ons: [{ id: "led_base", label: "LED Acrylic Base", price: 25000, text: null }],
    }),
    [{ id: "led_base", label: "LED Acrylic Base", price: 25000, text: "" }],
  );
  assert.deepEqual(
    getSelectedAddOnList({
      base_text: "Miso",
      custom_text_type: "name_plate",
      base_fee: 25000,
      product_box: true,
    }),
    [
      { id: "name_plate", label: "Name plate", price: 10000, text: "Miso" },
      { id: "product_box", label: "Product box", price: 15000, text: "" },
    ],
  );

  // Legacy pet figurine add-on gets clearer wording and requires a pet photo until explicitly saved
  const upgradedPetAddOns = getProductAddOns({
    add_ons: [
      { id: "add_your_pet_figurine", label: "Add Your Pet figurine", price: 39900, requires_text: false },
    ],
  });
  assert.equal(upgradedPetAddOns[0].label, "Add a Mini Pet Figurine (5 cm)");
  assert.match(upgradedPetAddOns[0].description, /5 cm/);
  assert.equal(upgradedPetAddOns[0].requires_image, true);
  assert.equal(upgradedPetAddOns[0].image_label, "Upload your pet's photo");

  // Explicit admin edits on the pet add-on are respected
  const explicitPetAddOns = getProductAddOns({
    add_ons: [
      {
        id: "add_your_pet_figurine",
        label: "Add Your Pet figurine",
        price: 39900,
        requires_text: false,
        requires_image: false,
      },
    ],
  });
  assert.equal(explicitPetAddOns[0].label, "Add Your Pet figurine");
  assert.equal(explicitPetAddOns[0].requires_image, false);

  // Image-requiring add-ons preserve image_url on selected_add_ons and don't trip product_box flag
  assert.deepEqual(
    getSelectedAddOnList({
      selected_add_ons: [
        {
          id: "add_your_pet_figurine",
          label: "Add a Mini Pet Figurine (5 cm)",
          price: 39900,
          text: null,
          image_url: "user-1/pet-ref.webp",
        },
      ],
    }),
    [
      {
        id: "add_your_pet_figurine",
        label: "Add a Mini Pet Figurine (5 cm)",
        price: 39900,
        text: "",
        image_url: "user-1/pet-ref.webp",
      },
    ],
  );
  assert.equal(
    buildLegacyAddOnFlags([
      { id: "pet_in_box", label: "Pet in a box", price: 39900, requires_image: true },
    ]).allow_product_box,
    false,
  );
});

test("QA regression guards: discount ceiling, GA zero-discount fallback, priority due dates, and protocol-relative imgs", () => {
  // Invalid discount >= regular price must fall back to regular price
  assert.equal(getVariantDisplayPrice({ price: 50000, discount_price: 60000 }), 50000);
  assert.equal(getVariantDisplayPrice({ price: 50000, discount_price: 50000 }), 50000);
  assert.equal(getVariantDisplayPrice({ price: 50000, discount_price: 0 }), 50000);

  // GA item must not treat discount_price: 0 as free
  assert.equal(
    buildGaItem({
      product: { id: "p1", name: "Test" },
      variant: { id: "v1", price: 49900, discount_price: 0 },
    }).price,
    499,
  );
  assert.equal(
    buildGaItem({
      product: { id: "p1", name: "Test" },
      variant: { id: "v1", price: 49900, discount_price: 59900 },
    }).price,
    499,
  );

  // Order due date respects dynamic working days & priority crafting (2 working days)
  const stdDue = getOrderDueDate({ created_at: "2026-11-30T10:00:00.000Z" }, 7);
  assert.equal(stdDue?.toISOString().slice(0, 10), "2026-12-09");
  const priDue = getOrderDueDate({ created_at: "2026-11-30T10:00:00.000Z", crafting_speed: "priority" }, 7);
  assert.equal(priDue?.toISOString().slice(0, 10), "2026-12-02");

  // richText blocks protocol-relative URLs when stripping/sanitizing (verified via no-DOM path)
  assert.equal(sanitizeRichText('<img src="//evil.com/x.png">'), "");
});

test("SEO helpers prevent null descriptions, escape JSON-LD, map categories, and build valid Product/FAQ schemas", () => {
  // Null / undefined never turn into literal "null"
  assert.equal(plainText(null), "");
  assert.equal(plainText(undefined), "");
  assert.equal(plainText("<p>Hello <b>World</b></p>"), "Hello World");

  // Truncation stays on word boundary without cutting mid-word
  const longDesc = "Handcrafted personalized chibi resin figurine made in Kollam Kerala with a clear WhatsApp preview and UV resistant clear coat for lasting color and desk charm.";
  const truncated = truncateMetaDescription(longDesc, 100);
  assert.ok(truncated.length <= 100);
  assert.ok(truncated.endsWith("…"));

  // Product with null SQL description synthesizes a real fallback description
  const fallbackDesc = buildProductDescription({
    name: "Personalized Funko Pop (Couple)",
    description: null,
    categories: ["Made Just for You"],
    is_custom: true,
    product_variants: [{ price: 99900, is_active: true }],
  });
  assert.ok(!fallbackDesc.toLowerCase().includes("null"));
  assert.match(fallbackDesc, /Personalized Funko Pop \(Couple\)/);
  assert.match(fallbackDesc, /999/);

  // Category mapping & matching
  assert.equal(getCategoryPath("Made Just for You"), "/shop/custom-figurines");
  assert.equal(getCategoryPath("chess"), "/shop/chess-sets");
  assert.equal(matchesCategorySlug({ categories: ["chess"] }, "chess-sets"), true);
  assert.equal(matchesCategorySlug({ is_custom: true, categories: ["Keychains"] }, "custom-figurines"), true);

  // JSON-LD script breakout characters are escaped
  assert.ok(!formatJsonLd({ text: "</script>" }).includes("</script>"));

  // Product schema converts paise to INR and only emits aggregateRating when real reviews exist
  const schemaWithoutReviews = buildProductSchema({
    product: {
      id: "p1",
      slug: "greg-the-chubby-crocodile",
      name: "Greg the Chubby Crocodile",
      description: "Cute handcrafted resin crocodile figurine.",
      categories: ["Animals"],
      product_variants: [{ id: "v1", name: "Standard", price: 39900, stock: 5, is_active: true }],
    },
  });
  assert.equal(schemaWithoutReviews.offers.priceCurrency, "INR");
  assert.equal(schemaWithoutReviews.offers.price, "399.00");
  assert.equal(schemaWithoutReviews.offers.availability, "https://schema.org/InStock");
  assert.equal(schemaWithoutReviews.offers.shippingDetails.shippingRate.value, 80);
  assert.equal(schemaWithoutReviews.aggregateRating, undefined);

  const schemaWithReviews = buildProductSchema({
    product: {
      id: "p2",
      slug: "personalized-couple",
      name: "Custom Couple",
      is_custom: true,
      product_variants: [
        { id: "v1", name: "Small", price: 120000, is_active: true },
        { id: "v2", name: "Large", price: 180000, is_active: true },
      ],
    },
    reviews: [{ rating: 5, reviewer_first_name: "Anu", review_text: "Loved it!" }],
  });
  assert.equal(schemaWithReviews.offers["@type"], "AggregateOffer");
  assert.equal(schemaWithReviews.offers.lowPrice, "1200.00");
  assert.equal(schemaWithReviews.offers.highPrice, "1800.00");
  assert.equal(schemaWithReviews.offers.offers[0].shippingDetails.shippingRate.value, 0);
  assert.equal(schemaWithReviews.aggregateRating.reviewCount, 1);

  const faqSchema = buildFaqSchema(FAQ_DATA, "5 working days");
  assert.equal(faqSchema["@type"], "FAQPage");
  assert.equal(faqSchema.mainEntity.length, 20);
});
