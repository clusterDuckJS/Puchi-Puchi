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
