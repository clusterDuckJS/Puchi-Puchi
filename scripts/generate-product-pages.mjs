import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { loadEnv } from "vite";
import {
  buildArticleSchema,
  buildBreadcrumbSchema,
  buildFaqSchema,
  buildItemListSchema,
  buildOrganizationSchema,
  buildProductDescription,
  buildProductSchema,
  buildProductTitle,
  buildWebSiteSchema,
  DEFAULT_DESCRIPTION,
  DEFAULT_OG_IMAGE,
  DEFAULT_TITLE,
  escapeHtml,
  escapeXml,
  formatCategoryLabel,
  formatInr,
  formatJsonLd,
  FREE_SHIPPING_THRESHOLD_RUPEES,
  getAbsoluteUrl,
  getActiveVariants,
  getPrimaryProductImage,
  getProductImageList,
  getProductPriceRangeRupees,
  isProductCustom,
  plainText,
  SITE_NAME,
  SITE_URL,
  STANDARD_SHIPPING_RUPEES,
} from "../src/utils/seo.js";
import {
  FAQ_DATA,
  getCategoryPath,
  GUIDES,
  matchesCategorySlug,
  POLICY_PAGES,
  STORE_CATEGORIES,
} from "../src/utils/seoData.js";

const env = loadEnv("production", process.cwd(), "");
const supabaseUrl = env.VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const supabaseAnonKey = env.VITE_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error("VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are required to generate SEO pages.");
}

const DIST_ROOT = resolve(process.cwd(), "dist");
const SAFE_SEGMENT = /^[a-z0-9][a-z0-9._-]*$/i;

const isSafeSegment = (value) => SAFE_SEGMENT.test(String(value || "")) && !String(value).includes("..");

const parseList = (value) => {
  if (Array.isArray(value)) return value.map((item) => String(item ?? "").trim()).filter(Boolean);
  if (!value) return [];
  return String(value).split(",").map((item) => item.trim()).filter(Boolean);
};

const toIsoDate = (value, fallback = new Date().toISOString().slice(0, 10)) => {
  if (!value) return fallback;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed.toISOString().slice(0, 10);
};

const fetchSupabaseJson = async (path, params = {}) => {
  const endpoint = new URL(`${supabaseUrl.replace(/\/$/, "")}/rest/v1/${path}`);
  Object.entries(params).forEach(([key, value]) => endpoint.searchParams.set(key, value));
  const response = await fetch(endpoint, {
    headers: {
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${supabaseAnonKey}`,
    },
  });
  if (!response.ok) {
    throw new Error(`Supabase fetch failed for ${path}: ${response.status} ${await response.text()}`);
  }
  return response.json();
};

const baseTemplate = await readFile(resolve(DIST_ROOT, "index.html"), "utf8");

const stripDefaultSeoTags = (html) =>
  html
    .replace(/<title>[\s\S]*?<\/title>/i, "")
    .replace(/<meta\s+name="description"[^>]*>/gi, "")
    .replace(/<meta\s+name="robots"[^>]*>/gi, "")
    .replace(/<link\s+rel="canonical"[^>]*>/gi, "")
    .replace(/<meta\s+property="og:[^"]+"[^>]*>/gi, "")
    .replace(/<meta\s+name="twitter:[^"]+"[^>]*>/gi, "")
    .replace(/<link\s+rel="preload"[^>]*data-seo-preload="true"[^>]*>/gi, "")
    .replace(/<script\s+type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/gi, "");

const renderHeadTags = ({
  title,
  description,
  canonicalPath,
  image = DEFAULT_OG_IMAGE,
  ogType = "website",
  robots = null,
  preloadImage = null,
  jsonLd = [],
}) => {
  const canonicalUrl = getAbsoluteUrl(canonicalPath);
  const ogImage = image ? getAbsoluteUrl(image) : DEFAULT_OG_IMAGE;
  const schemas = (Array.isArray(jsonLd) ? jsonLd : [jsonLd]).filter(Boolean);

  return [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    robots ? `<meta name="robots" content="${escapeHtml(robots)}" />` : "",
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
    `<meta property="og:type" content="${escapeHtml(ogType)}" />`,
    `<meta property="og:site_name" content="${escapeHtml(SITE_NAME)}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:image" content="${escapeHtml(ogImage)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(ogImage)}" />`,
    preloadImage
      ? `<link rel="preload" as="image" href="${escapeHtml(preloadImage)}" fetchpriority="high" data-seo-preload="true" />`
      : "",
    ...schemas.map(
      (schema) =>
        `<script type="application/ld+json" data-seo-ld="true">${formatJsonLd(schema)}</script>`,
    ),
  ]
    .filter(Boolean)
    .join("\n    ");
};

const renderPage = ({ head, bodyHtml = "" }) => {
  const cleaned = stripDefaultSeoTags(baseTemplate);
  const withHead = cleaned.replace("</head>", `    ${head}\n  </head>`);
  return withHead.replace(
    /<div id="root"><\/div>/,
    `<div id="root">${bodyHtml}</div>`,
  );
};

const writeRouteHtml = async (routePath, html) => {
  if (routePath === "/" || routePath === "") {
    await writeFile(resolve(DIST_ROOT, "index.html"), html, "utf8");
    return;
  }
  const clean = routePath.replace(/^\/+|\/+$/g, "");
  const outDir = resolve(DIST_ROOT, clean);
  await mkdir(outDir, { recursive: true });
  await writeFile(resolve(outDir, "index.html"), html, "utf8");
};

const renderProductCardsHtml = (products) =>
  products
    .map((product) => {
      const slug = product.slug || product.id;
      const image = getPrimaryProductImage(product);
      const { min } = getProductPriceRangeRupees(product);
      return `<article>
        <a href="/product/${escapeHtml(encodeURIComponent(slug))}">
          <img src="${escapeHtml(image)}" alt="${escapeHtml(product.name)}" width="600" height="600" loading="lazy" />
          <h3>${escapeHtml(product.name)}</h3>
          ${min > 0 ? `<p>From ${escapeHtml(formatInr(min))}</p>` : ""}
        </a>
      </article>`;
    })
    .join("\n");

const renderFooterLinksHtml = () => `<nav aria-label="Site links">
  <a href="/shop">Shop All Figurines</a>
  ${STORE_CATEGORIES.map((c) => `<a href="/shop/${escapeHtml(c.slug)}">${escapeHtml(c.label)}</a>`).join(" ")}
  <a href="/gallery">Gallery</a>
  <a href="/about">About</a>
  <a href="/faq">FAQ</a>
  <a href="/guides">Guides</a>
  ${POLICY_PAGES.map((p) => `<a href="/${escapeHtml(p.slug)}">${escapeHtml(p.heading)}</a>`).join(" ")}
</nav>`;

const renderStaticShell = (mainHtml) => `<main style="max-width:1100px;margin:0 auto;padding:2rem 1.25rem;color:#4a2932;">
  ${mainHtml}
  ${renderFooterLinksHtml()}
</main>`;

const [products, reviews] = await Promise.all([
  fetchSupabaseJson("products", {
    select: "id,slug,name,category,categories,description,is_custom,is_featured,is_best_seller,is_new_arrival,created_at,product_variants(id,name,price,discount_price,stock,image_urls,image_url,is_active)",
    is_active: "eq.true",
    order: "created_at.desc",
  }),
  fetchSupabaseJson("reviews", {
    select: "product_id,rating,reviewer_first_name,review_text,review_date",
    is_approved: "eq.true",
  }).catch(() => []),
]);

let dispatchLabel = "5 working days";
let customAvailable = true;
try {
  const settingsRows = await fetchSupabaseJson("store_settings", {
    select: "custom_dispatch_working_days,custom_monthly_order_limit,custom_orders_this_month,custom_slots_override",
    limit: "1",
  });
  const settings = Array.isArray(settingsRows) ? settingsRows[0] : null;
  if (settings?.custom_dispatch_working_days) {
    const days = Number(settings.custom_dispatch_working_days);
    dispatchLabel = `${days} working ${days === 1 ? "day" : "days"}`;
  }
  if (settings?.custom_slots_override !== null && settings?.custom_slots_override !== undefined) {
    customAvailable = Number(settings.custom_slots_override) > 0;
  } else if (settings?.custom_monthly_order_limit !== undefined && settings?.custom_orders_this_month !== undefined) {
    customAvailable = Number(settings.custom_monthly_order_limit) - Number(settings.custom_orders_this_month) > 0;
  }
} catch {
  // Use defaults if store_settings is not publicly readable.
}

const reviewsByProduct = new Map();
for (const review of reviews || []) {
  if (!review?.product_id) continue;
  const list = reviewsByProduct.get(review.product_id) || [];
  list.push(review);
  reviewsByProduct.set(review.product_id, list);
}

const sitemapEntries = [];
const today = new Date().toISOString().slice(0, 10);

const addSitemapUrl = (path, { lastmod = today, changefreq = "weekly", priority = "0.7", images = [] } = {}) => {
  sitemapEntries.push({
    loc: getAbsoluteUrl(path),
    lastmod,
    changefreq,
    priority,
    images,
  });
};

// 1. Homepage (/)
const heroProducts = [
  ...products.filter((p) => p.is_featured),
  ...products.filter((p) => isProductCustom(p) && !p.is_featured),
  ...products,
].filter((item, index, arr) => arr.findIndex((other) => other.id === item.id) === index).slice(0, 3);
const primaryHeroImage = heroProducts[0] ? getPrimaryProductImage(heroProducts[0]) : DEFAULT_OG_IMAGE;

await writeRouteHtml(
  "/",
  renderPage({
    head: renderHeadTags({
      title: DEFAULT_TITLE,
      description: DEFAULT_DESCRIPTION,
      canonicalPath: "/",
      image: DEFAULT_OG_IMAGE,
      preloadImage: primaryHeroImage,
      jsonLd: [buildOrganizationSchema(), buildWebSiteSchema()],
    }),
    bodyHtml: renderStaticShell(`
      <h1>Tiny figurines, big feelings — Custom Chibi &amp; 3D-Printed Resin Figurines in India</h1>
      <p>${escapeHtml(DEFAULT_DESCRIPTION)}</p>
      <section>
        <h2>Featured Figurines</h2>
        ${renderProductCardsHtml(heroProducts)}
      </section>
      <section>
        <h2>Shop by Category</h2>
        <ul>
          ${STORE_CATEGORIES.map((c) => `<li><a href="/shop/${escapeHtml(c.slug)}">${escapeHtml(c.label)}</a> — ${escapeHtml(c.description)}</li>`).join("\n")}
        </ul>
      </section>
    `),
  }),
);
addSitemapUrl("/", { lastmod: today, changefreq: "daily", priority: "1.0" });

// 2. Shop (/shop)
await writeRouteHtml(
  "/shop",
  renderPage({
    head: renderHeadTags({
      title: "Shop Handmade Chibi & Custom Resin Figurines | Puchi Puchi",
      description:
        "Browse handcrafted chibi figurines, custom couple minis from photos, 3D-printed chess sets, keychains, and collectibles made in Kollam, Kerala. Free delivery ₹1,000+.",
      canonicalPath: "/shop",
      jsonLd: [
        buildItemListSchema({ name: "All Figurines", url: "/shop", products }),
        buildBreadcrumbSchema([
          { name: "Home", url: "/" },
          { name: "Shop", url: "/shop" },
        ]),
      ],
    }),
    bodyHtml: renderStaticShell(`
      <h1>Handmade Chibi &amp; Custom Resin Figurines</h1>
      <p>Browse our full collection of custom photo figurines, decorative chess sets, keychains, and desk collectibles.</p>
      ${renderProductCardsHtml(products)}
    `),
  }),
);
addSitemapUrl("/shop", { lastmod: today, changefreq: "daily", priority: "0.9" });

// 3. Category pages (/shop/<slug>)
for (const category of STORE_CATEGORIES) {
  const categoryProducts = products.filter((product) => matchesCategorySlug(product, category.slug));
  const canonicalPath = `/shop/${category.slug}`;
  await writeRouteHtml(
    canonicalPath,
    renderPage({
      head: renderHeadTags({
        title: category.title,
        description: category.description,
        canonicalPath,
        image: categoryProducts[0] ? getPrimaryProductImage(categoryProducts[0]) : DEFAULT_OG_IMAGE,
        jsonLd: [
          buildItemListSchema({ name: category.h1, url: canonicalPath, products: categoryProducts }),
          buildBreadcrumbSchema([
            { name: "Home", url: "/" },
            { name: "Shop", url: "/shop" },
            { name: category.label, url: canonicalPath },
          ]),
        ],
      }),
      bodyHtml: renderStaticShell(`
        <nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/shop">Shop</a> / <span>${escapeHtml(category.label)}</span></nav>
        <h1>${escapeHtml(category.h1)}</h1>
        <p>${escapeHtml(category.intro)}</p>
        ${renderProductCardsHtml(categoryProducts)}
      `),
    }),
  );
  addSitemapUrl(canonicalPath, { lastmod: today, changefreq: "weekly", priority: "0.85" });
}

// 4. Product pages (/product/<slug> + legacy /product/<id>)
let generatedSlugs = 0;
for (const product of products) {
  if (!product.slug || !isSafeSegment(product.slug)) continue;
  const canonicalPath = `/product/${product.slug}`;
  const productReviews = reviewsByProduct.get(product.id) || [];
  const title = buildProductTitle(product);
  const description = buildProductDescription(product);
  const images = getProductImageList(product);
  const primaryImage = images[0];
  const { min, max } = getProductPriceRangeRupees(product);
  const categories = parseList(product.categories || product.category).map(formatCategoryLabel);
  const primaryCategory = categories[0] || "Figurines";
  const priceLabel = min > 0
    ? (max > min ? `${formatInr(min)} – ${formatInr(max)}` : formatInr(min))
    : "";
  const descriptionText = plainText(product.description);
  const safeDescription = descriptionText && descriptionText.toLowerCase() !== "null"
    ? descriptionText
    : description;

  const productSchema = buildProductSchema({
    product,
    canonicalUrl: canonicalPath,
    reviews: productReviews,
    customAvailable,
  });
  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: "Home", url: "/" },
    { name: "Shop", url: "/shop" },
    ...(categories[0] ? [{ name: categories[0], url: getCategoryPath(categories[0]) }] : []),
    { name: product.name, url: canonicalPath },
  ]);

  await writeRouteHtml(
    canonicalPath,
    renderPage({
      head: renderHeadTags({
        title,
        description,
        canonicalPath,
        image: primaryImage,
        ogType: "product",
        preloadImage: primaryImage,
        jsonLd: [productSchema, breadcrumbSchema],
      }),
      bodyHtml: renderStaticShell(`
        <nav aria-label="Breadcrumb">
          <a href="/">Home</a> / <a href="/shop">Shop</a> /
          ${categories[0] ? `<a href="${escapeHtml(getCategoryPath(categories[0]))}">${escapeHtml(primaryCategory)}</a> /` : ""}
          <span>${escapeHtml(product.name)}</span>
        </nav>
        <article>
          <h1>${escapeHtml(product.name)}</h1>
          ${priceLabel ? `<p><strong>${escapeHtml(priceLabel)}</strong></p>` : ""}
          <img src="${escapeHtml(primaryImage)}" alt="${escapeHtml(product.name)}" width="900" height="900" fetchpriority="high" />
          <h2>About this figurine</h2>
          <p>${escapeHtml(safeDescription)}</p>
          <p>Standard Delivery: ₹${STANDARD_SHIPPING_RUPEES} (free on orders of ₹${FREE_SHIPPING_THRESHOLD_RUPEES.toLocaleString("en-IN")}+). Crafted in Kollam, Kerala.</p>
          ${productReviews.length > 0 ? `<section><h2>Customer Reviews (${productReviews.length})</h2>${productReviews.slice(0, 5).map((r) => `<article><strong>${escapeHtml(r.reviewer_first_name || "Customer")}</strong> (${escapeHtml(r.rating)}/5): <p>${escapeHtml(plainText(r.review_text))}</p></article>`).join("")}</section>` : ""}
        </article>
      `),
    }),
  );

  addSitemapUrl(canonicalPath, {
    lastmod: toIsoDate(product.created_at, today),
    changefreq: "weekly",
    priority: "0.8",
    images: images.slice(0, 5).map((url) => ({ loc: url, title: product.name })),
  });
  generatedSlugs += 1;

  // Legacy UUID redirect stub (never redirects slug URLs to /)
  if (product.id && isSafeSegment(product.id) && product.id !== product.slug) {
    const uuidDir = resolve(DIST_ROOT, "product", product.id);
    await mkdir(uuidDir, { recursive: true });
    await writeFile(
      resolve(uuidDir, "index.html"),
      `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(title)}</title>
    <meta name="robots" content="noindex,follow" />
    <link rel="canonical" href="${escapeHtml(getAbsoluteUrl(canonicalPath))}" />
    <meta http-equiv="refresh" content="0; url=${escapeHtml(canonicalPath)}" />
    <script>window.location.replace(${JSON.stringify(canonicalPath)});</script>
  </head>
  <body><a href="${escapeHtml(canonicalPath)}">View ${escapeHtml(product.name)}</a></body>
</html>`,
      "utf8",
    );
  }
}

// 5. About (/about)
await writeRouteHtml(
  "/about",
  renderPage({
    head: renderHeadTags({
      title: "Our Story | Handmade Resin Figurines in Kollam | Puchi Puchi",
      description:
        "Meet the maker behind Puchi Puchi—a one-person handmade resin figurine studio in Kollam, Kerala crafting custom chibi minis on Mars and Saturn printers.",
      canonicalPath: "/about",
      jsonLd: buildBreadcrumbSchema([
        { name: "Home", url: "/" },
        { name: "About", url: "/about" },
      ]),
    }),
    bodyHtml: renderStaticShell(`
      <h1>Our Story</h1>
      <p>Puchi Puchi is a one-person handmade resin figurine studio in Kollam, Kerala, turning ideas and photos into custom chibi and pop collectibles printed on Mars and Saturn resin printers.</p>
      <p><a href="/shop/custom-figurines">Explore Custom Figurines</a> | <a href="/guides/how-custom-resin-figurines-are-made">See How They Are Made</a></p>
    `),
  }),
);
addSitemapUrl("/about", { lastmod: today, changefreq: "monthly", priority: "0.7" });

// 6. FAQ (/faq)
await writeRouteHtml(
  "/faq",
  renderPage({
    head: renderHeadTags({
      title: "FAQ | Shipping, Custom Orders & Returns | Puchi Puchi",
      description:
        "Answers about custom figurine previews, 2 free revisions, shipping rates (₹80 standard, free ₹1,000+), international delivery, cancellations, and Puchi Armor.",
      canonicalPath: "/faq",
      jsonLd: [
        buildFaqSchema(FAQ_DATA, dispatchLabel),
        buildBreadcrumbSchema([
          { name: "Home", url: "/" },
          { name: "FAQ", url: "/faq" },
        ]),
      ],
    }),
    bodyHtml: renderStaticShell(`
      <h1>Frequently Asked Questions</h1>
      ${FAQ_DATA.map((cat) => `<section id="${escapeHtml(cat.id)}">
        <h2>${escapeHtml(cat.label)}</h2>
        ${cat.questions.map((q) => {
          const text = typeof q.answerText === "function" ? q.answerText(dispatchLabel) : q.answerText;
          return `<details open><summary>${escapeHtml(q.question)}</summary><p>${escapeHtml(text)}</p></details>`;
        }).join("\n")}
      </section>`).join("\n")}
    `),
  }),
);
addSitemapUrl("/faq", { lastmod: today, changefreq: "monthly", priority: "0.7" });

// 7. Gallery (/gallery)
await writeRouteHtml(
  "/gallery",
  renderPage({
    head: renderHeadTags({
      title: "Gallery | Finished Custom Figurines & Creations | Puchi Puchi",
      description:
        "See finished custom chibi figurines, personalized gifts, pet busts, and resin collectibles crafted at the Puchi Puchi studio in Kollam, Kerala.",
      canonicalPath: "/gallery",
      jsonLd: buildBreadcrumbSchema([
        { name: "Home", url: "/" },
        { name: "Gallery", url: "/gallery" },
      ]),
    }),
    bodyHtml: renderStaticShell(`
      <h1>Gallery</h1>
      <p>A wall of handmade favorites, custom gifts, and finished chibi keepsakes from our Kollam studio.</p>
      <p><a href="/shop">Shop All Figurines</a></p>
    `),
  }),
);
addSitemapUrl("/gallery", { lastmod: today, changefreq: "weekly", priority: "0.65" });

// 8. Guides (/guides and /guides/<slug>)
await writeRouteHtml(
  "/guides",
  renderPage({
    head: renderHeadTags({
      title: "Gift Guides & Figurine Care | Puchi Puchi",
      description:
        "Explore handmade gift guides for India, behind-the-scenes 3D resin crafting stories, material comparisons, and care tips for custom figurines.",
      canonicalPath: "/guides",
      jsonLd: buildBreadcrumbSchema([
        { name: "Home", url: "/" },
        { name: "Guides", url: "/guides" },
      ]),
    }),
    bodyHtml: renderStaticShell(`
      <h1>Figurine Guides &amp; Gift Ideas</h1>
      <ul>
        ${GUIDES.map((g) => `<li><a href="/guides/${escapeHtml(g.slug)}">${escapeHtml(g.title)}</a> — ${escapeHtml(g.description)}</li>`).join("\n")}
      </ul>
    `),
  }),
);
addSitemapUrl("/guides", { lastmod: today, changefreq: "monthly", priority: "0.75" });

for (const guide of GUIDES) {
  const canonicalPath = `/guides/${guide.slug}`;
  await writeRouteHtml(
    canonicalPath,
    renderPage({
      head: renderHeadTags({
        title: guide.metaTitle,
        description: guide.description,
        canonicalPath,
        ogType: "article",
        jsonLd: [
          buildArticleSchema({
            title: guide.title,
            description: guide.description,
            url: canonicalPath,
            datePublished: guide.datePublished,
            dateModified: guide.datePublished,
          }),
          buildBreadcrumbSchema([
            { name: "Home", url: "/" },
            { name: "Guides", url: "/guides" },
            { name: guide.title, url: canonicalPath },
          ]),
        ],
      }),
      bodyHtml: renderStaticShell(`
        <article>
          <h1>${escapeHtml(guide.title)}</h1>
          <p>${escapeHtml(guide.description)}</p>
          ${guide.sections.map((section) => `<section>
            <h2>${escapeHtml(section.heading)}</h2>
            ${(section.paragraphs || []).map((p) => `<p>${escapeHtml(p)}</p>`).join("\n")}
            ${section.list ? `<ul>${section.list.map((li) => `<li>${escapeHtml(li)}</li>`).join("\n")}</ul>` : ""}
          </section>`).join("\n")}
          <p><a href="/shop/${escapeHtml(guide.relatedCategory)}">${escapeHtml(guide.ctaLabel)}</a></p>
        </article>
      `),
    }),
  );
  addSitemapUrl(canonicalPath, { lastmod: guide.datePublished, changefreq: "monthly", priority: "0.7" });
}

// 9. Policies (/shipping-policy, /return-policy, /privacy-policy, /terms)
for (const policy of POLICY_PAGES) {
  const canonicalPath = `/${policy.slug}`;
  await writeRouteHtml(
    canonicalPath,
    renderPage({
      head: renderHeadTags({
        title: policy.title,
        description: policy.description,
        canonicalPath,
        jsonLd: buildBreadcrumbSchema([
          { name: "Home", url: "/" },
          { name: policy.heading, url: canonicalPath },
        ]),
      }),
      bodyHtml: renderStaticShell(`
        <article>
          <h1>${escapeHtml(policy.heading)}</h1>
          ${policy.sections.map((section) => `<section>
            <h2>${escapeHtml(section.heading)}</h2>
            ${(section.paragraphs || []).map((p) => `<p>${escapeHtml(p)}</p>`).join("\n")}
            ${section.list ? `<ul>${section.list.map((li) => `<li>${escapeHtml(li)}</li>`).join("\n")}</ul>` : ""}
          </section>`).join("\n")}
        </article>
      `),
    }),
  );
  addSitemapUrl(canonicalPath, { lastmod: today, changefreq: "yearly", priority: "0.4" });
}

// 10. Utility SPA shells (HTTP 200, noindex,nofollow)
for (const utilityRoute of ["/cart", "/profile", "/payment-status", "/admin", "/admin/login"]) {
  await writeRouteHtml(
    utilityRoute,
    renderPage({
      head: renderHeadTags({
        title: `${SITE_NAME}`,
        description: DEFAULT_DESCRIPTION,
        canonicalPath: utilityRoute,
        robots: "noindex,nofollow",
      }),
      bodyHtml: "",
    }),
  );
}

// 11. sitemap.xml
const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${sitemapEntries
  .map(
    (entry) => `  <url>
    <loc>${escapeXml(entry.loc)}</loc>
    <lastmod>${escapeXml(entry.lastmod)}</lastmod>
    <changefreq>${escapeXml(entry.changefreq)}</changefreq>
    <priority>${escapeXml(entry.priority)}</priority>${entry.images
      .map(
        (img) => `
    <image:image>
      <image:loc>${escapeXml(img.loc)}</image:loc>
      <image:title>${escapeXml(img.title)}</image:title>
    </image:image>`,
      )
      .join("")}
  </url>`,
  )
  .join("\n")}
</urlset>
`;
await writeFile(resolve(DIST_ROOT, "sitemap.xml"), sitemapXml, "utf8");

// 12. Google Merchant Center Product Feed (merchant-feed.xml)
const merchantItems = [];
for (const product of products) {
  if (!product.slug) continue;
  const activeVariants = getActiveVariants(product);
  const link = getAbsoluteUrl(`/product/${product.slug}`);
  const description = buildProductDescription(product, 500);
  const images = getProductImageList(product);
  const isCustom = isProductCustom(product);
  const categories = parseList(product.categories || product.category).map(formatCategoryLabel);
  const productType = categories.join(" > ") || "Collectible Figurines";

  for (const variant of activeVariants) {
    const regularPaise = Number(variant.price || 0);
    const discountPaise = Number(variant.discount_price || 0);
    if (!Number.isFinite(regularPaise) || regularPaise <= 0) continue;

    const hasSale = Number.isFinite(discountPaise) && discountPaise > 0 && discountPaise < regularPaise;
    const effectiveRupees = (hasSale ? discountPaise : regularPaise) / 100;
    const shippingRupees = effectiveRupees >= FREE_SHIPPING_THRESHOLD_RUPEES ? 0 : STANDARD_SHIPPING_RUPEES;
    const inStock = isCustom ? customAvailable : Number(variant.stock || 0) > 0;
    const itemTitle = activeVariants.length > 1 && variant.name
      ? `${product.name} - ${variant.name}`
      : product.name;

    merchantItems.push(`    <item>
      <g:id>${escapeXml(String(variant.id || product.slug))}</g:id>
      ${activeVariants.length > 1 ? `<g:item_group_id>${escapeXml(product.slug)}</g:item_group_id>` : ""}
      <g:title>${escapeXml(itemTitle)}</g:title>
      <g:description>${escapeXml(description)}</g:description>
      <g:link>${escapeXml(link)}</g:link>
      <g:image_link>${escapeXml(images[0])}</g:image_link>${images
        .slice(1, 5)
        .map((img) => `\n      <g:additional_image_link>${escapeXml(img)}</g:additional_image_link>`)
        .join("")}
      <g:availability>${inStock ? (isCustom ? "preorder" : "in_stock") : "out_of_stock"}</g:availability>
      <g:price>${(regularPaise / 100).toFixed(2)} INR</g:price>${hasSale ? `\n      <g:sale_price>${(discountPaise / 100).toFixed(2)} INR</g:sale_price>` : ""}
      <g:brand>${escapeXml(SITE_NAME)}</g:brand>
      <g:condition>new</g:condition>
      <g:identifier_exists>no</g:identifier_exists>
      <g:product_type>${escapeXml(productType)}</g:product_type>
      <g:google_product_category>Toys &amp; Games &gt; Toys &gt; Dolls, Playsets &amp; Toy Figures</g:google_product_category>
      <g:shipping>
        <g:country>IN</g:country>
        <g:service>Standard Delivery</g:service>
        <g:price>${shippingRupees.toFixed(2)} INR</g:price>
      </g:shipping>
    </item>`);
  }
}

const merchantFeedXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>${escapeXml(SITE_NAME)}</title>
    <link>${escapeXml(SITE_URL)}</link>
    <description>${escapeXml(DEFAULT_DESCRIPTION)}</description>
${merchantItems.join("\n")}
  </channel>
</rss>
`;
await writeFile(resolve(DIST_ROOT, "merchant-feed.xml"), merchantFeedXml, "utf8");

console.log(
  `Generated ${generatedSlugs} product pages, ${STORE_CATEGORIES.length} category pages, ${GUIDES.length} guides, ${POLICY_PAGES.length} policies, sitemap.xml (${sitemapEntries.length} URLs), and merchant-feed.xml (${merchantItems.length} offers).`,
);
