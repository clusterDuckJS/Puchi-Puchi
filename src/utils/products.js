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
  const regularPrice = Number(variant?.price);
  const hasValidRegular = Number.isFinite(regularPrice) && regularPrice >= 0;
  const discountPrice = Number(variant?.discount_price);

  if (
    Number.isFinite(discountPrice) &&
    discountPrice > 0 &&
    (!hasValidRegular || regularPrice === 0 || discountPrice < regularPrice)
  ) {
    return discountPrice;
  }

  return hasValidRegular ? regularPrice : null;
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

export const PET_FIGURINE_ADD_ON_DEFAULTS = {
  id: "add_your_pet_figurine",
  label: "Add a Mini Pet Figurine (5 cm)",
  description: "A custom 5 cm mini figurine of your pet crafted alongside your main figure.",
  price: 39900,
  requires_text: false,
  text_label: "",
  text_placeholder: "",
  requires_image: true,
  image_label: "Upload your pet's photo",
  image_placeholder: "Clear photo of your pet (PNG, JPG, WEBP, or HEIC up to 15MB)",
};

export const STANDARD_ADD_ON_PRESETS = [
  {
    id: "name_plate",
    label: "Add name plate",
    description: "",
    price: 10000,
    requires_text: true,
    text_label: "Name plate text",
    text_placeholder: "Name or short message",
    requires_image: false,
    image_label: "",
    image_placeholder: "",
  },
  {
    id: "custom_name",
    label: "Add name on base",
    description: "",
    price: 0,
    requires_text: true,
    text_label: "Name on base",
    text_placeholder: "Name or short message",
    requires_image: false,
    image_label: "",
    image_placeholder: "",
  },
  {
    id: "product_box",
    label: "Add gift / product box",
    description: "",
    price: 15000,
    requires_text: false,
    text_label: "",
    text_placeholder: "",
    requires_image: false,
    image_label: "",
    image_placeholder: "",
  },
  {
    ...PET_FIGURINE_ADD_ON_DEFAULTS,
  },
];

export const normalizeAddOnId = (value = "", fallbackIndex = 0) => {
  const slug = String(value)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return slug || `addon_${fallbackIndex + 1}`;
};

export const normalizeAddOnOption = (addon = {}, index = 0) => {
  const rawLabel = String(addon?.label || "").trim().slice(0, 80);
  const rawId = String(addon?.id || "").trim() || normalizeAddOnId(rawLabel, index);
  const isLegacyPetAddOn =
    rawId === PET_FIGURINE_ADD_ON_DEFAULTS.id &&
    rawLabel.toLowerCase() === "add your pet figurine" &&
    addon?.requires_image === undefined;

  const label = isLegacyPetAddOn ? PET_FIGURINE_ADD_ON_DEFAULTS.label : rawLabel;
  const description = String(
    addon?.description ?? (isLegacyPetAddOn ? PET_FIGURINE_ADD_ON_DEFAULTS.description : ""),
  ).trim().slice(0, 160);
  const priceNumber = Number(addon?.price ?? 0);
  const price = Number.isFinite(priceNumber) && priceNumber >= 0 ? Math.round(priceNumber) : 0;
  const requiresText = Boolean(addon?.requires_text);
  const textLabel = String(addon?.text_label || "").trim().slice(0, 60);
  const textPlaceholder = String(addon?.text_placeholder || "").trim().slice(0, 80);
  const requiresImage = isLegacyPetAddOn
    ? PET_FIGURINE_ADD_ON_DEFAULTS.requires_image
    : Boolean(addon?.requires_image);
  const imageLabel = String(
    addon?.image_label ?? (isLegacyPetAddOn ? PET_FIGURINE_ADD_ON_DEFAULTS.image_label : ""),
  ).trim().slice(0, 60);
  const imagePlaceholder = String(
    addon?.image_placeholder ?? (isLegacyPetAddOn ? PET_FIGURINE_ADD_ON_DEFAULTS.image_placeholder : ""),
  ).trim().slice(0, 100);
  const previewImageUrl = String(addon?.preview_image_url || addon?.image_url || "").trim();

  return {
    id: rawId,
    label,
    description,
    price,
    requires_text: requiresText,
    text_label: textLabel || (requiresText ? "Personalization text" : ""),
    text_placeholder: textPlaceholder || (requiresText ? "Name or short message" : ""),
    requires_image: requiresImage,
    image_label: imageLabel || (requiresImage ? "Upload reference photo" : ""),
    image_placeholder: imagePlaceholder || (requiresImage ? "PNG, JPG, WEBP, or HEIC up to 15MB" : ""),
    ...(previewImageUrl ? { preview_image_url: previewImageUrl } : {}),
  };
};

export const getProductAddOns = (product) => {
  if (!product) return [];

  if (Array.isArray(product.add_ons)) {
    const seenIds = new Set();
    return product.add_ons
      .map((addon, index) => normalizeAddOnOption(addon, index))
      .filter((addon) => {
        if (!addon.label || seenIds.has(addon.id)) return false;
        seenIds.add(addon.id);
        return true;
      });
  }

  const legacy = [];
  if (product.allow_name_plate === true) legacy.push({ ...STANDARD_ADD_ON_PRESETS[0] });
  if (product.allow_custom_name === true) legacy.push({ ...STANDARD_ADD_ON_PRESETS[1] });
  if (product.allow_product_box === true) legacy.push({ ...STANDARD_ADD_ON_PRESETS[2] });
  return legacy;
};

export const buildLegacyAddOnFlags = (addOns = []) => {
  const normalized = (addOns || []).map((addon, index) => normalizeAddOnOption(addon, index));

  return {
    allow_name_plate: normalized.some(
      (addon) => addon.id === "name_plate" || (addon.requires_text && addon.price > 0),
    ),
    allow_custom_name: normalized.some(
      (addon) => addon.id === "custom_name" || (addon.requires_text && addon.price === 0),
    ),
    allow_product_box: normalized.some(
      (addon) => (
        addon.id === "product_box" ||
        (!addon.requires_text && !addon.requires_image && addon.label.toLowerCase().includes("box"))
      ),
    ),
  };
};

export const getSelectedAddOnList = (customUpload) => {
  if (!customUpload) return [];

  if (Array.isArray(customUpload.selected_add_ons) && customUpload.selected_add_ons.length > 0) {
    return customUpload.selected_add_ons
      .filter((item) => item && (item.label || item.id))
      .map((item) => {
        const imageUrl = item.image_url ? String(item.image_url).trim() : "";
        const imageKey = item.image_key ? String(item.image_key).trim() : "";
        return {
          id: String(item.id || ""),
          label: String(item.label || item.id || "Add-on"),
          price: Math.max(0, Math.round(Number(item.price) || 0)),
          text: item.text ? String(item.text).trim() : "",
          ...(imageUrl ? { image_url: imageUrl } : {}),
          ...(imageKey ? { image_key: imageKey } : {}),
        };
      });
  }

  const list = [];
  const legacyTextFee = Math.max(
    0,
    (Number(customUpload.base_fee) || 0) - (customUpload.product_box ? 15000 : 0),
  );

  if (customUpload.base_text) {
    list.push({
      id: customUpload.custom_text_type === "name_plate" ? "name_plate" : "custom_name",
      label: customUpload.custom_text_type === "name_plate" ? "Name plate" : "Name",
      price: legacyTextFee,
      text: String(customUpload.base_text).trim(),
    });
  }

  if (customUpload.product_box) {
    list.push({
      id: "product_box",
      label: "Product box",
      price: 15000,
      text: "",
    });
  }

  return list;
};
