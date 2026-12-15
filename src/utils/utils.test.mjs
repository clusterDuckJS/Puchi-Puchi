import assert from "node:assert/strict";
import test from "node:test";
import {
  addWorkingDays,
  formatOrderNumber,
  formatOrderStatus,
  getOrderStageIndex,
} from "./orders.js";
import {
  getLowestPricedVariant,
  getLowestVariantPrice,
  getVariantDisplayPrice,
  parseListField,
} from "./products.js";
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
