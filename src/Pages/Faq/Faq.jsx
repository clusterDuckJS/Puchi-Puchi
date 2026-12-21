import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  LuChevronDown,
  LuCreditCard,
  LuHeartHandshake,
  LuMessageCircle,
  LuPackageCheck,
  LuRefreshCcw,
  LuShieldCheck,
  LuSparkles,
} from "react-icons/lu";
import SeoHead from "../../Components/SeoHead/SeoHead";
import { formatCartPrice, INSURANCE_AMOUNT } from "../../utils/cart";
import { buildBreadcrumbSchema, buildFaqSchema } from "../../utils/seo";
import { FAQ_DATA } from "../../utils/seoData";
import { formatWorkingDaysLabel, useStoreSettings } from "../../utils/storeSettings";
import "./faq.css";

const CATEGORY_ICONS = {
  shipping: LuPackageCheck,
  products: LuSparkles,
  orders: LuCreditCard,
  returns: LuRefreshCcw,
};

function FaqAnswerContent({ item, dispatchLabel }) {
  if (item.hasRichBullets) {
    return (
      <div className="faq-answer-rich">
        <p>
          To report a mini damaged in transit, simply reach out to me via WhatsApp (just click the &apos;Contact Us&apos; button at the bottom of this page!).
        </p>
        <ul>
          <li>
            <strong>With the Puchi Armor Guarantee:</strong> Just send me your unboxing video! I will send you a free replacement even for minor damage and you don&apos;t even need to return the original figure.
          </li>
          <li>
            <strong>Without the Guarantee:</strong> Send me your unboxing video on WhatsApp, and I will provide you with my return address. Please pack the figure carefully! If it sustains further damage during the return trip, your refund may be reduced or denied.
          </li>
        </ul>
      </div>
    );
  }

  const text = typeof item.answerText === "function"
    ? item.answerText(dispatchLabel)
    : item.answerText;

  return <p>{text}</p>;
}

function Faq() {
  const location = useLocation();
  const navigate = useNavigate();
  const tabRefs = useRef([]);
  const panelRefs = useRef({});
  const storeSettings = useStoreSettings();
  const dispatchLabel = formatWorkingDaysLabel(storeSettings?.customDispatchWorkingDays);
  const hashCategoryId = location.hash.replace("#", "");
  const hashTargetCategory = FAQ_DATA.find((category) => category.id === hashCategoryId);
  const activeCategoryId = hashTargetCategory?.id ?? FAQ_DATA[0].id;
  const [supportsUntilFound] = useState(
    () => typeof HTMLElement !== "undefined" && "onbeforematch" in HTMLElement.prototype,
  );

  useEffect(() => {
    if (!supportsUntilFound) return undefined;

    const cleanups = FAQ_DATA.map((category) => {
      const panelEl = panelRefs.current[category.id];
      if (!panelEl) return null;

      const handleBeforeMatch = () => {
        navigate(`${location.pathname}#${category.id}`, { replace: true });
      };

      panelEl.addEventListener("beforematch", handleBeforeMatch);
      return () => panelEl.removeEventListener("beforematch", handleBeforeMatch);
    }).filter(Boolean);

    return () => cleanups.forEach((fn) => fn());
  }, [supportsUntilFound, location.pathname, navigate]);

  useEffect(() => {
    if (!hashTargetCategory) return undefined;

    const timer = window.setTimeout(() => {
      document.getElementById(`faq-panel-${hashTargetCategory.id}`)?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 0);

    return () => window.clearTimeout(timer);
  }, [hashTargetCategory, location.key]);

  const selectCategory = (categoryId) => {
    navigate(`${location.pathname}#${categoryId}`, { replace: true });
  };

  const handleTabKeyDown = (event, index) => {
    let nextIndex = index;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % FAQ_DATA.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + FAQ_DATA.length) % FAQ_DATA.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = FAQ_DATA.length - 1;
    else return;

    event.preventDefault();
    const targetCategory = FAQ_DATA[nextIndex];
    if (targetCategory) {
      selectCategory(targetCategory.id);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  const faqJsonLd = useMemo(
    () => [
      buildFaqSchema(FAQ_DATA, dispatchLabel),
      buildBreadcrumbSchema([
        { name: "Home", url: "/" },
        { name: "FAQ", url: "/faq" },
      ]),
    ],
    [dispatchLabel],
  );

  return (
    <main className="faq-page">
      <SeoHead
        title="FAQ | Shipping, Custom Orders & Returns | Puchi Puchi"
        description="Answers about custom figurine previews, 2 free revisions, shipping rates (₹80 standard, free ₹1,000+), international delivery, cancellations, and Puchi Armor."
        canonicalPath="/faq"
        jsonLd={faqJsonLd}
      />

      <section className="faq-hero" aria-labelledby="faq-heading">
        <small className="tag faq-eyebrow">
          <LuHeartHandshake aria-hidden="true" /> We are here to help
        </small>
        <h1 id="faq-heading" className="bold-800">Frequently Asked Questions</h1>
        <p>
          Everything you need to know about Puchi Puchi figurines, custom orders,
          shipping, and more.
        </p>
      </section>

      <section className="faq-content" aria-label="FAQ categories">
        <div
          className="faq-tabs"
          role={supportsUntilFound ? "tablist" : "navigation"}
          aria-label="FAQ categories"
        >
          {FAQ_DATA.map((category, index) => {
            const Icon = CATEGORY_ICONS[category.id] || LuSparkles;
            const isActive = category.id === activeCategoryId;

            if (!supportsUntilFound) {
              return (
                <a
                  key={category.id}
                  href={`#faq-panel-${category.id}`}
                  className={`faq-tab ${isActive ? "active" : ""}`}
                >
                  <Icon aria-hidden="true" />
                  <span>{category.label}</span>
                </a>
              );
            }

            return (
              <button
                key={category.id}
                ref={(el) => { tabRefs.current[index] = el; }}
                id={`faq-tab-${category.id}`}
                className={`faq-tab ${isActive ? "active" : ""}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                tabIndex={isActive ? 0 : -1}
                aria-controls={`faq-panel-${category.id}`}
                onClick={() => selectCategory(category.id)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
              >
                <Icon aria-hidden="true" />
                <span>{category.label}</span>
              </button>
            );
          })}
        </div>

        <div className="faq-panels-stack">
          {FAQ_DATA.map((category) => {
            const isActive = category.id === activeCategoryId;
            const shouldHide = supportsUntilFound && !isActive;

            return (
              <div
                key={category.id}
                id={`faq-panel-${category.id}`}
                ref={(el) => { panelRefs.current[category.id] = el; }}
                className="faq-panel-slot"
                role={supportsUntilFound ? "tabpanel" : "region"}
                aria-labelledby={supportsUntilFound ? `faq-tab-${category.id}` : `faq-heading-${category.id}`}
                hidden={shouldHide ? "until-found" : undefined}
              >
                <div className="faq-panel">
                  <div className="faq-section-heading">
                    <h2 id={`faq-heading-${category.id}`} className="bold-800">{category.label}</h2>
                    <p>{category.questions.length} helpful answers</p>
                  </div>

                  <div className="faq-list">
                    {category.questions.map((item, index) => (
                      <details
                        className="faq-item"
                        key={item.question}
                        open={isActive && index === 0}
                      >
                        <summary>
                          <span>{item.question}</span>
                          <LuChevronDown aria-hidden="true" />
                        </summary>
                        <FaqAnswerContent item={item} dispatchLabel={dispatchLabel} />
                      </details>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="faq-contact-card">
          <div className="faq-contact-icon">
            <LuMessageCircle aria-hidden="true" />
          </div>
          <div>
            <h3 className="bold-800">Still have questions?</h3>
            <p>
              Our friendly support team is always happy to help. Reach out and we
              will get back to you within 24 hours.
            </p>
          </div>
          <a
            className="faq-contact-btn"
            href="https://wa.me/917907969115"
            target="_blank"
            rel="noopener noreferrer"
          >
            Contact Us
          </a>
        </div>

        <div className="faq-guarantee-note">
          <LuShieldCheck aria-hidden="true" />
          <span>
            Optional Puchi Armor Guarantee (+{formatCartPrice(INSURANCE_AMOUNT)} at checkout) covers free no-return transit damage replacement.{" "}
            <Link to="/return-policy">Full return &amp; replacement policy.</Link>
          </span>
        </div>
      </section>
    </main>
  );
}

export default Faq;
