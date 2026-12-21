export const SITE_URL = "https://puchipuchi.in";
export const SITE_NAME = "Puchi Puchi";
export const DEFAULT_TITLE = "Puchi Puchi | Custom Chibi & 3D-Printed Resin Figurines India";
export const DEFAULT_DESCRIPTION =
  "Handcrafted custom chibi figurines, personalized couple minis from photos, 3D-printed chess sets, keychains, and collectibles made in Kollam, Kerala. Ships across India & worldwide.";
export const DEFAULT_OG_IMAGE = `${SITE_URL}/og-image.png`;
export const SITE_LOGO_URL = `${SITE_URL}/icon-512.png`;
export const SUPPORT_EMAIL = "puchipuchi073@gmail.com";
export const SUPPORT_PHONE = "+91-7907969115";
export const WHATSAPP_URL = "https://wa.me/917907969115";
export const SOCIAL_PROFILES = [
  "https://www.instagram.com/puchi.puchi.0_0/",
  "https://www.reddit.com/user/Landlord04001/",
];

export const STANDARD_SHIPPING_RUPEES = 80;
export const PRIORITY_SHIPPING_RUPEES = 200;
export const FREE_SHIPPING_THRESHOLD_RUPEES = 1000;

const PLACEHOLDER_IMAGE = "/product-placeholder.svg";

export const escapeHtml = (value = "") => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#039;");

export const escapeXml = (value = "") => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&apos;");

export const plainText = (value = "") => String(value ?? "")
  .replace(/<script[\s\S]*?<\/script>/gi, " ")
  .replace(/<style[\s\S]*?<\/style>/gi, " ")
  .replace(/<[^>]*>/g, " ")
  .replace(/&nbsp;/gi, " ")
  .replace(/&amp;/gi, "&")
  .replace(/&lt;/gi, "<")
  .replace(/&gt;/gi, ">")
  .replace(/&quot;/gi, '"')
  .replace(/&#0?39;/g, "'")
  .replace(/\s+/g, " ")
  .trim();

export const truncateMetaDescription = (value = "", maxLength = 158) => {
  const cleaned = plainText(value);
  if (!cleaned) return "";

  const chars = Array.from(cleaned);
  if (chars.length <= maxLength) return cleaned;

  const sliced = chars.slice(0, Math.max(1, maxLength - 1)).join("");
  const lastSpace = sliced.lastIndexOf(" ");
  const boundary = lastSpace >= Math.floor(maxLength * 0.6)
    ? sliced.slice(0, lastSpace)
    : sliced;

  return `${boundary.replace(/[\s,.;:!?\-–—]+$/u, "")}…`;
};

const parseRawList = (value) => {
  if (Array.isArray(value)) {
    return value.map((item) => String(item ?? "").trim()).filter(Boolean);
  }
  if (!value) return [];
  return String(value).split(",").map((item) => item.trim()).filter(Boolean);
};

export const normalizeCategoryKey = (value = "") =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

export const formatCategoryLabel = (value = "") => {
  const normalized = normalizeCategoryKey(value);
  if (!normalized) return "";
  return normalized
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
};

export const getAbsoluteUrl = (path = "/") => {
  const raw = String(path ?? "/").trim();
  if (/^https?:\/\//i.test(raw)) return raw;
  const normalizedPath = raw.startsWith("/") ? raw : `/${raw}`;
  return `${SITE_URL}${normalizedPath}`;
};

export const getActiveVariants = (product) =>
  (product?.product_variants || []).filter((variant) => variant?.is_active !== false);

export const getEffectiveVariantPricePaise = (variant) => {
  const regular = Number(variant?.price);
  const validRegular = Number.isFinite(regular) && regular >= 0;
  const discount = Number(variant?.discount_price);

  if (
    Number.isFinite(discount) &&
    discount > 0 &&
    (!validRegular || regular === 0 || discount < regular)
  ) {
    return discount;
  }

  return validRegular ? regular : 0;
};

export const getProductPriceRangeRupees = (product) => {
  const variants = getActiveVariants(product);
  const list = variants.length ? variants : (product?.product_variants || []);
  const prices = list
    .map(getEffectiveVariantPricePaise)
    .filter((price) => Number.isFinite(price) && price > 0)
    .map((price) => Math.round(price) / 100);

  if (!prices.length) return { min: 0, max: 0 };
  return { min: Math.min(...prices), max: Math.max(...prices) };
};

export const formatInr = (rupees = 0) =>
  `₹${Number(rupees || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export const isProductCustom = (product) => {
  if (!product) return false;
  if (product.is_custom === true) return true;
  return parseRawList(product.categories || product.category).some((cat) =>
    cat.toLowerCase().replace(/[^a-z0-9]/g, "").includes("madejustforyou"),
  );
};

export const getProductImageList = (product) => {
  const variants = getActiveVariants(product);
  const fallbackVariants = product?.product_variants || [];
  const ordered = variants.length ? [...variants, ...fallbackVariants] : fallbackVariants;

  const images = [
    ...ordered.flatMap((variant) => [
      ...parseRawList(variant?.image_urls),
      ...(variant?.image_url ? [String(variant.image_url).trim()] : []),
    ]),
    ...(product?.image_url ? [String(product.image_url).trim()] : []),
  ]
    .filter((url) => url && url !== PLACEHOLDER_IMAGE)
    .map((url) => (url.startsWith("/") ? `${SITE_URL}${url}` : url));

  const unique = Array.from(new Set(images));
  return unique.length ? unique : [DEFAULT_OG_IMAGE];
};

export const getPrimaryProductImage = (product) => getProductImageList(product)[0];

export const buildProductDescription = (product, maxLength = 158) => {
  const raw = plainText(product?.description);
  if (raw && raw.toLowerCase() !== "null" && raw.length >= 24) {
    return truncateMetaDescription(raw, maxLength);
  }

  const name = String(product?.name || "Handmade Resin Figurine").trim();
  const categories = parseRawList(product?.categories || product?.category)
    .map(formatCategoryLabel)
    .filter(Boolean);
  const categoryPhrase = categories[0] ? `${categories[0]} ` : "";
  const { min } = getProductPriceRangeRupees(product);
  const pricePhrase = min > 0 ? ` from ${formatInr(min)}` : "";
  const customPhrase = isProductCustom(product)
    ? "custom-crafted from your photo with WhatsApp preview"
    : "3D-printed in resin and hand-finished";

  return truncateMetaDescription(
    `Shop ${name}${pricePhrase} at Puchi Puchi — ${categoryPhrase}${customPhrase} in Kollam, Kerala. Ships across India & worldwide.`,
    maxLength,
  );
};

export const buildProductTitle = (product) => {
  const name = String(product?.name || "Figurine").trim();
  return `${name} | ${SITE_NAME}`;
};

export const formatJsonLd = (data) =>
  JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");

export const buildOrganizationSchema = () => ({
  "@context": "https://schema.org",
  "@type": "OnlineStore",
  "@id": `${SITE_URL}/#organization`,
  name: SITE_NAME,
  alternateName: "Puchi Puchi Figurines",
  url: SITE_URL,
  logo: {
    "@type": "ImageObject",
    url: SITE_LOGO_URL,
    width: 512,
    height: 512,
  },
  image: DEFAULT_OG_IMAGE,
  description: DEFAULT_DESCRIPTION,
  email: SUPPORT_EMAIL,
  telephone: SUPPORT_PHONE,
  sameAs: SOCIAL_PROFILES,
  address: {
    "@type": "PostalAddress",
    addressLocality: "Kollam",
    addressRegion: "Kerala",
    addressCountry: "IN",
  },
  areaServed: [
    { "@type": "Country", name: "India" },
    { "@type": "Place", name: "Worldwide" },
  ],
  priceRange: "₹299 - ₹2,500",
  contactPoint: {
    "@type": "ContactPoint",
    contactType: "customer service",
    email: SUPPORT_EMAIL,
    telephone: SUPPORT_PHONE,
    availableLanguage: ["English", "Malayalam", "Hindi"],
  },
});

export const buildWebSiteSchema = () => ({
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": `${SITE_URL}/#website`,
  name: SITE_NAME,
  url: SITE_URL,
  publisher: { "@id": `${SITE_URL}/#organization` },
  inLanguage: "en-IN",
});

export const buildBreadcrumbSchema = (items = []) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: items.map((item, index) => ({
    "@type": "ListItem",
    position: index + 1,
    name: item.name,
    item: getAbsoluteUrl(item.url),
  })),
});

const buildOfferShippingDetails = (priceRupees, isCustom) => {
  const shippingCost = priceRupees >= FREE_SHIPPING_THRESHOLD_RUPEES
    ? 0
    : STANDARD_SHIPPING_RUPEES;

  return {
    "@type": "OfferShippingDetails",
    shippingRate: {
      "@type": "MonetaryAmount",
      value: shippingCost,
      currency: "INR",
    },
    shippingDestination: {
      "@type": "DefinedRegion",
      addressCountry: "IN",
    },
    deliveryTime: {
      "@type": "ShippingDeliveryTime",
      handlingTime: {
        "@type": "QuantitativeValue",
        minValue: isCustom ? 2 : 1,
        maxValue: isCustom ? 7 : 3,
        unitCode: "DAY",
      },
      transitTime: {
        "@type": "QuantitativeValue",
        minValue: 3,
        maxValue: 6,
        unitCode: "DAY",
      },
    },
  };
};

const buildReturnPolicy = (isCustom) => (isCustom
  ? {
    "@type": "MerchantReturnPolicy",
    applicableCountry: "IN",
    returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted",
  }
  : {
    "@type": "MerchantReturnPolicy",
    applicableCountry: "IN",
    returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
    merchantReturnDays: 3,
    returnMethod: "https://schema.org/ReturnByMail",
    returnFees: "https://schema.org/ReturnShippingFees",
  });

export const buildProductSchema = ({
  product,
  canonicalUrl,
  reviews = [],
  customAvailable = true,
} = {}) => {
  if (!product) return null;

  const isCustom = isProductCustom(product);
  const url = getAbsoluteUrl(canonicalUrl || `/product/${product.slug || product.id}`);
  const images = getProductImageList(product);
  const description = buildProductDescription(product, 300);
  const activeVariants = getActiveVariants(product);
  const categories = parseRawList(product.categories || product.category).map(formatCategoryLabel);
  const validReviews = (reviews || []).filter((r) => Number(r?.rating) > 0);

  const variantOffers = activeVariants.map((variant) => {
    const priceRupees = Math.round(getEffectiveVariantPricePaise(variant)) / 100;
    const inStock = isCustom ? customAvailable : Number(variant.stock || 0) > 0;
    return {
      "@type": "Offer",
      url,
      name: variant.name ? `${product.name} - ${variant.name}` : product.name,
      sku: String(variant.id || product.slug || product.id),
      priceCurrency: "INR",
      price: priceRupees.toFixed(2),
      itemCondition: "https://schema.org/NewCondition",
      availability: inStock
        ? (isCustom ? "https://schema.org/PreOrder" : "https://schema.org/InStock")
        : "https://schema.org/OutOfStock",
      seller: { "@id": `${SITE_URL}/#organization` },
      shippingDetails: buildOfferShippingDetails(priceRupees, isCustom),
      hasMerchantReturnPolicy: buildReturnPolicy(isCustom),
    };
  }).filter((offer) => Number(offer.price) > 0);

  const prices = variantOffers.map((offer) => Number(offer.price));
  const offers = variantOffers.length > 1
    ? {
      "@type": "AggregateOffer",
      priceCurrency: "INR",
      lowPrice: Math.min(...prices).toFixed(2),
      highPrice: Math.max(...prices).toFixed(2),
      offerCount: variantOffers.length,
      offers: variantOffers,
    }
    : (variantOffers[0] || undefined);

  const schema = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    url,
    image: images,
    description,
    sku: String(product.slug || product.id),
    brand: {
      "@type": "Brand",
      name: SITE_NAME,
    },
    ...(categories[0] ? { category: categories[0] } : {}),
    ...(offers ? { offers } : {}),
  };

  if (validReviews.length > 0) {
    const sum = validReviews.reduce((acc, r) => acc + Number(r.rating), 0);
    schema.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: Number((sum / validReviews.length).toFixed(1)),
      reviewCount: validReviews.length,
      bestRating: 5,
      worstRating: 1,
    };
    schema.review = validReviews.slice(0, 5).map((r) => ({
      "@type": "Review",
      author: {
        "@type": "Person",
        name: String(r.reviewer_first_name || "Customer").trim(),
      },
      ...(r.review_date ? { datePublished: String(r.review_date).slice(0, 10) } : {}),
      reviewBody: plainText(r.review_text || ""),
      reviewRating: {
        "@type": "Rating",
        ratingValue: Number(r.rating),
        bestRating: 5,
        worstRating: 1,
      },
    }));
  }

  return schema;
};

export const buildFaqSchema = (categories = [], dispatchLabel = "5 working days") => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: categories.flatMap((category) =>
    (category.questions || []).map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: plainText(
          typeof item.answerText === "function"
            ? item.answerText(dispatchLabel)
            : (item.answerText || item.answer),
        ),
      },
    })),
  ),
});

export const buildItemListSchema = ({ name, url, products = [] } = {}) => ({
  "@context": "https://schema.org",
  "@type": "ItemList",
  name,
  url: getAbsoluteUrl(url),
  numberOfItems: products.length,
  itemListElement: products.slice(0, 30).map((product, index) => ({
    "@type": "ListItem",
    position: index + 1,
    url: getAbsoluteUrl(`/product/${product.slug || product.id}`),
    name: product.name,
  })),
});

export const buildArticleSchema = ({
  title,
  description,
  url,
  datePublished = "2026-12-22",
  dateModified = "2026-12-22",
  image = DEFAULT_OG_IMAGE,
} = {}) => ({
  "@context": "https://schema.org",
  "@type": "Article",
  headline: title,
  description,
  url: getAbsoluteUrl(url),
  image,
  datePublished,
  dateModified,
  author: {
    "@type": "Organization",
    name: SITE_NAME,
    url: SITE_URL,
  },
  publisher: {
    "@type": "Organization",
    name: SITE_NAME,
    url: SITE_URL,
    logo: {
      "@type": "ImageObject",
      url: SITE_LOGO_URL,
    },
  },
  mainEntityOfPage: getAbsoluteUrl(url),
});
