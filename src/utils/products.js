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

export const getVariantDiscountPercent = (variant) => {
  const regularPrice = Number(variant?.price);
  const discountPrice = Number(variant?.discount_price);

  if (
    !Number.isFinite(regularPrice) ||
    !Number.isFinite(discountPrice) ||
    regularPrice <= 0 ||
    discountPrice <= 0 ||
    discountPrice >= regularPrice
  ) {
    return 0;
  }

  return Math.round(((regularPrice - discountPrice) / regularPrice) * 100);
};

export const isCustomProduct = (product) => {
  if (!product) return false;
  if (product.is_custom === true) return true;

  return parseListField(product.categories || product.category).some((category) => (
    category.toLowerCase().replace(/[^a-z0-9]/g, "").includes("madejustforyou")
  ));
};

export const isProductAvailable = (product, customAvailability = null) => {
  const activeVariants = (product?.product_variants || []).filter((variant) => variant.is_active !== false);
  if (!activeVariants.length) return false;

  if (isCustomProduct(product)) {
    const remainingSlots = customAvailability?.remainingSlots;
    return remainingSlots === undefined || remainingSlots === null
      ? true
      : Number(remainingSlots) > 0;
  }

  return activeVariants.some((variant) => Number(variant.stock || 0) > 0);
};
