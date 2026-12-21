import { useEffect } from "react";
import {
  DEFAULT_DESCRIPTION,
  DEFAULT_OG_IMAGE,
  DEFAULT_TITLE,
  formatJsonLd,
  getAbsoluteUrl,
  SITE_NAME,
} from "../../utils/seo";

const upsertMeta = (attribute, key, content) => {
  if (!key || content === undefined || content === null || content === "") return;
  const selector = `meta[${attribute}="${key}"]`;
  let el = document.head.querySelector(selector);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attribute, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", String(content));
};

const removeMeta = (attribute, key) => {
  const el = document.head.querySelector(`meta[${attribute}="${key}"]`);
  if (el) el.remove();
};

const upsertCanonical = (href) => {
  let el = document.head.querySelector('link[rel="canonical"]');
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", "canonical");
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
};

function SeoHead({
  title = DEFAULT_TITLE,
  description = DEFAULT_DESCRIPTION,
  canonicalPath = "/",
  image = DEFAULT_OG_IMAGE,
  ogType = "website",
  noindex = false,
  robots = null,
  jsonLd = null,
}) {
  const resolvedTitle = title || DEFAULT_TITLE;
  const resolvedDescription = description || DEFAULT_DESCRIPTION;
  const resolvedCanonical = getAbsoluteUrl(canonicalPath);
  const resolvedImage = image ? getAbsoluteUrl(image) : DEFAULT_OG_IMAGE;
  const resolvedRobots = robots || (noindex ? "noindex,nofollow" : null);
  const jsonLdPayload = jsonLd
    ? (Array.isArray(jsonLd) ? jsonLd.filter(Boolean) : [jsonLd])
    : [];
  const jsonLdKey = jsonLdPayload.length ? formatJsonLd(jsonLdPayload) : "";

  useEffect(() => {
    document.title = resolvedTitle;
    upsertMeta("name", "description", resolvedDescription);
    upsertCanonical(resolvedCanonical);

    if (resolvedRobots) {
      upsertMeta("name", "robots", resolvedRobots);
    } else {
      removeMeta("name", "robots");
    }

    upsertMeta("property", "og:type", ogType);
    upsertMeta("property", "og:site_name", SITE_NAME);
    upsertMeta("property", "og:title", resolvedTitle);
    upsertMeta("property", "og:description", resolvedDescription);
    upsertMeta("property", "og:image", resolvedImage);
    upsertMeta("property", "og:url", resolvedCanonical);

    upsertMeta("name", "twitter:card", "summary_large_image");
    upsertMeta("name", "twitter:title", resolvedTitle);
    upsertMeta("name", "twitter:description", resolvedDescription);
    upsertMeta("name", "twitter:image", resolvedImage);

    document.head
      .querySelectorAll('script[type="application/ld+json"][data-seo-ld="true"]')
      .forEach((node) => node.remove());

    if (jsonLdKey) {
      const items = JSON.parse(jsonLdKey);
      items.forEach((entry) => {
        const script = document.createElement("script");
        script.type = "application/ld+json";
        script.setAttribute("data-seo-ld", "true");
        script.textContent = formatJsonLd(entry);
        document.head.appendChild(script);
      });
    }
  }, [
    resolvedTitle,
    resolvedDescription,
    resolvedCanonical,
    resolvedImage,
    ogType,
    resolvedRobots,
    jsonLdKey,
  ]);

  return null;
}

export default SeoHead;
