export const PRODUCT_PLACEHOLDER_IMAGE = "/product-placeholder.svg";

export const parseListField = (value) => {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }

  if (!value) return [];

  return String(value)
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
};

export const getVariantDisplayPrice = (variant) => {
  const discountPrice = Number(variant?.discount_price);
  if (Number.isFinite(discountPrice) && discountPrice > 0) return discountPrice;

  const regularPrice = Number(variant?.price);
  return Number.isFinite(regularPrice) && regularPrice >= 0 ? regularPrice : null;
};

export const getLowestVariantPrice = (variants = []) => {
  const prices = variants
    .filter((variant) => variant.is_active !== false)
    .map(getVariantDisplayPrice)
    .filter((price) => price !== null);

  return prices.length ? Math.min(...prices) : 0;
};

export const getLowestPricedVariant = (variants = []) => variants.reduce((lowestVariant, variant) => {
  const currentPrice = getVariantDisplayPrice(variant);
  const lowestPrice = getVariantDisplayPrice(lowestVariant);

  if (currentPrice === null) return lowestVariant;
  if (!lowestVariant || lowestPrice === null || currentPrice < lowestPrice) {
    return variant;
  }

  return lowestVariant;
}, null);
