import { useEffect, useRef } from "react";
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
import { formatCartPrice, INSURANCE_AMOUNT } from "../../utils/cart";
import { formatWorkingDaysLabel, useStoreSettings } from "../../utils/storeSettings";
import "./faq.css";

const faqCategories = [
  {
    id: "shipping",
    label: "Shipping & Delivery",
    icon: LuPackageCheck,
    questions: [
      {
        question: "How long does shipping take?",
        answer: (dispatchLabel) =>
          `Our standard production and dispatch time is ${dispatchLabel}. In a hurry? You can opt to 'skip the queue' for a 50% surcharge, and we'll prioritize your design, printing, and painting to dispatch your mini within 2 working days (48 working hours)!
Once your figurine is on its way, Standard Delivery takes 3-6 days (free for orders of ₹1,000 or more). For a speedier arrival, our Priority Delivery takes just 2-3 days.`
      },
      {
        question: "Do you ship internationally?",
        answer:
          "Yes! We ship worldwide. International orders typically take 7-14 business days depending on the destination. Please note that customs duties and taxes may apply for international shipments.",
      },
      {
        question: "How much does shipping cost?",
        answer:
          "Standard Delivery is ₹80 and Priority Delivery is ₹200. Orders of ₹1,000 or more qualify for free Standard Delivery.",
      },
      {
        question: "Can I track my order?",
        answer:
          "Yes! Once dispatched, you can find your tracking ID in the Orders tab of your profile. You can also check there anytime to track your order's production progress.",
      },
      {
        question: "What if my order is late?",
        answer:
          "We monitor all shipments closely. If your order is delayed beyond the estimated window, please contact us and we will investigate immediately. For custom orders, we will notify you if any production delays occur.",
      },
    ],
  },
  {
    id: "products",
    label: "Products & Quality",
    icon: LuSparkles,
    questions: [
      {
        question: "What materials are the figurines made of?",
        answer:
          "Our figurines are crafted from premium resin, which allows for incredible, crisp details and a beautiful hand-painted finish. They are carefully sculpted and designed to last for years with proper care.",
      },
      {
        question: "How big are the figurines?",
        answer:
          "Most of our standard figurines are 8-12cm tall. Larger collectible editions may vary and will have their dimensions listed on the product page.",
      },
      {
        question: "How does the custom minis process work?",
        answer:
          "Simply upload a clear photo of yourself or the person you'd like to turn into a custom chibi mini! I will create a digital preview and share it with you via WhatsApp for your approval. Once you love it, I'll get straight to work on the 3D modelling, printing, curing, painting, and final quality checks before shipping it your way.",
      },
      {
        question: "Can I request design revisions for custom orders?",
        answer:
          "Yes! Every custom order includes up to 2 rounds of free design revisions. We want to make sure your figurine looks exactly how you envisioned it.",
      },
      {
        question: "How should I care for my figurine?",
        answer:
          "Before shipping, I apply a UV-resistant clear coat to every mini, ensuring the paint remains vibrant and fade-resistant! To keep your figurine looking its best, please avoid using strong detergents or harsh soaps. A simple, gentle wipe with a smooth, wet cloth is all it takes to keep it clean",
      },
    ],
  },
  {
    id: "orders",
    label: "Orders & Payments",
    icon: LuCreditCard,
    questions: [
      {
        question: "What payment methods do you accept?",
        answer:
          "We accept all major credit and debit cards, UPI, net banking, and popular digital wallets. All transactions are securely encrypted for your safety.",
      },
      {
        question: "Can I modify or cancel my order?",
        answer: `Since every mini is custom-crafted, the cancellation policy depends on how far along I am in the creation process:

Within 2 hours of ordering: Free cancellation with a 100% refund!

Modelling Phase: 20% cancellation fee.

Printing Phase: 70% cancellation fee (as materials and 3D printing time have been used).

Painting Phase: 100% cancellation fee (no refund, as your custom mini is fully brought to life).

If you need to make a change or cancel, please reach out to me as soon as possible!`,
      },
      {
        question: "What is The Puchi Armor Guarantee?",
        answer: `The Puchi Armor Guarantee (+₹100) is the ultimate protection for your mini! When you add this, I pack your order with extreme care using expanding foam, double boxes, and extra cushioning to ensure it survives even the roughest transit handling. 

If the unthinkable happens and it still arrives damaged, you are completely covered. All you have to do is provide a clear unboxing video, and I will craft and ship a free replacement to you at priority speed! The best part? You don't even have to deal with the hassle of returning the damaged figure.`
      },
      {
        question: "Will I receive an order confirmation?",
        answer:
          "Yes, you will see an instant payment confirmation on screen right after checkout completes. You can also view all your orders and their live production status anytime in the 'My Orders' section of your Profile.",
      },
      {
        question: "Do you offer gift boxes?",
        answer:
          "Yes! Eligible figurines include an optional gift / product box add-on right on the product page before you add the item to your cart.",
      },
    ],
  },
  {
    id: "returns",
    label: "Returns & Exchanges",
    icon: LuRefreshCcw,
    questions: [
      {
        question: "What is your return policy?",
        answer:
          "I accept returns within 3 days of delivery for unused, non-custom items in their original packaging. Since custom minis are made uniquely for you, they are non-returnable! If you do need to send an eligible item back, please ensure it is packed very securely—I cannot issue a refund if the figurine gets damaged in transit on its way back to me",
      },
      {
        question: "How do I initiate a return?",
        answer: (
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
        ),
      },
      {
        question: "What if my figurine arrives damaged?",
       answer: `If your mini takes a bump during its journey, don't worry! Please contact me via WhatsApp within 24 hours of delivery and share your unboxing video. 

If you added the Puchi Armor Guarantee, I'll get a free replacement started for you right away (no need to mail the broken one back!). If you didn't select the guarantee, I will review your video and provide a return address so we can begin the standard return or replacement process.`
      },
      {
        question: "Can I exchange for a different figurine?",
        answer:
          "Since every single mini is uniquely crafted, 3D printed, and painted specifically for you, I do not offer exchanges for different models. If you have any concerns about the figurine you received, please drop me a message on WhatsApp!",
      },
      {
        question: "Who pays for return shipping?",
        answer:
          "Without the Puchi Armor Guarantee, you will be responsible for covering any return shipping fees",
      },
    ],
  },
];

function Faq() {
  const location = useLocation();
  const navigate = useNavigate();
  const tabRefs = useRef([]);
  const storeSettings = useStoreSettings();
  const dispatchLabel = formatWorkingDaysLabel(storeSettings?.customDispatchWorkingDays);
  const hashCategoryId = location.hash.replace("#", "");
  const hashTargetCategory = faqCategories.find((category) => category.id === hashCategoryId);
  const activeCategoryId = hashTargetCategory?.id ?? faqCategories[0].id;
  const activeCategory = faqCategories.find((category) => category.id === activeCategoryId) ?? faqCategories[0];

  useEffect(() => {
    if (!hashTargetCategory) return;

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
    if (event.key === "ArrowRight") nextIndex = (index + 1) % faqCategories.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + faqCategories.length) % faqCategories.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = faqCategories.length - 1;
    else return;

    event.preventDefault();
    const targetCategory = faqCategories[nextIndex];
    if (targetCategory) {
      selectCategory(targetCategory.id);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <main className="faq-page">
      <section className="faq-hero" aria-labelledby="faq-heading">
        <small className="tag faq-eyebrow">
          <LuHeartHandshake /> We are here to help
        </small>
        <h1 id="faq-heading" className="bold-800">Frequently Asked Questions</h1>
        <p>
          Everything you need to know about Puchi Puchi figurines, custom orders,
          shipping, and more.
        </p>
      </section>

      <section className="faq-content" aria-label="FAQ categories">
        <div className="faq-tabs" role="tablist" aria-label="FAQ categories">
          {faqCategories.map((category, index) => {
            const Icon = category.icon;
            const isActive = category.id === activeCategory.id;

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
                <Icon />
                <span>{category.label}</span>
              </button>
            );
          })}
        </div>

        <div
          id={`faq-panel-${activeCategory.id}`}
          className="faq-panel"
          role="tabpanel"
          aria-labelledby={`faq-tab-${activeCategory.id}`}
        >
          <div className="faq-section-heading">
            <h2 className="bold-800">{activeCategory.label}</h2>
            <p>{activeCategory.questions.length} helpful answers</p>
          </div>

          <div className="faq-list">
            {activeCategory.questions.map((item, index) => {
              const renderedAnswer = typeof item.answer === "function"
                ? item.answer(dispatchLabel)
                : item.answer;

              return (
                <details className="faq-item" key={item.question} open={index === 0}>
                  <summary>
                    <span>{item.question}</span>
                    <LuChevronDown />
                  </summary>
                  {typeof renderedAnswer === "string" ? (
                    <p>{renderedAnswer}</p>
                  ) : (
                    renderedAnswer
                  )}
                </details>
              );
            })}
          </div>
        </div>

        <div className="faq-contact-card">
          <div className="faq-contact-icon">
            <LuMessageCircle />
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
          <LuShieldCheck />
          <span>
            Optional Puchi Armor Guarantee (+{formatCartPrice(INSURANCE_AMOUNT)} at checkout) covers free no-return transit damage replacement.{" "}
            <Link to="/faq#returns">Unboxing video &amp; T&amp;Cs apply.</Link>
          </span>
        </div>
      </section>
    </main>
  );
}

export default Faq;
