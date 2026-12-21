import { isProductCustom, normalizeCategoryKey } from "./seo.js";

export const STORE_CATEGORIES = [
  {
    slug: "custom-figurines",
    label: "Custom Figurines",
    h1: "Custom Chibi & Personalized Figurines",
    title: "Custom Figurines from Photo India | Personalized Chibi Minis | Puchi Puchi",
    description:
      "Turn photos into custom 3D-printed resin figurines, personalized couple & solo minis, pet busts, and photo keychains. Preview on WhatsApp before crafting. Ships across India.",
    intro:
      "Handmade from your favorite photos in Kollam, Kerala. Every custom mini includes a WhatsApp digital preview and 2 free revision rounds before printing and hand-painting.",
    matchCustom: true,
    matchCategories: ["made just for you"],
  },
  {
    slug: "chess-sets",
    label: "Chess Sets",
    h1: "3D-Printed Decorative Chess Sets",
    title: "3D-Printed Ornamental Chess Sets India | Gothic & Fantasy | Puchi Puchi",
    description:
      "Shop detailed 32-piece 3D-printed chess sets including Gothic ornamental, Angels vs Demons, and fantasy-inspired collector boards. Handcrafted in India.",
    intro:
      "Collector-grade 32-piece resin chess sets printed for crisp architectural detail and finished by hand for display boards and memorable gifts.",
    matchCustom: false,
    matchCategories: ["chess"],
  },
  {
    slug: "keychains",
    label: "Keychains",
    h1: "Custom & Collectible Keychains",
    title: "Custom Photo & 3D-Printed Resin Keychains India | Puchi Puchi",
    description:
      "Unique 3D-printed keychains including custom mini photo books, personalized name keychains, skulls, and movie-inspired charms made in India.",
    intro:
      "Pocket-sized handmade resin keychains—from personalized photo books holding 7 memories to detailed movie props and skull charms.",
    matchCustom: false,
    matchCategories: ["keychains"],
  },
  {
    slug: "movie-collectibles",
    label: "Movie & Pop Culture",
    h1: "Movie & Pop Culture Collectibles",
    title: "Movie & Pop Culture Resin Figurines India | Puchi Puchi",
    description:
      "Browse hand-finished movie, TV, and cosplay resin collectibles—Iron Man, Harry Potter, Venom, Batman chibi, Project Hail Mary, and more. Ships across India.",
    intro:
      "Fan-favorite characters and iconic props 3D-printed in crisp resin with hand-painted details and UV-resistant clear coat.",
    matchCustom: false,
    matchCategories: ["movie", "tv show", "cosplay"],
  },
  {
    slug: "home-decor",
    label: "Home Decor",
    h1: "Resin Home Decor & Desk Accessories",
    title: "3D-Printed Resin Home Decor & Desk Figurines India | Puchi Puchi",
    description:
      "Distinctive 3D-printed desk sculptures, Aztec Sun Stone art, Dia de los Muertos skulls, wall key hooks, and playful shelf companions handcrafted in India.",
    intro:
      "Conversation-starting shelf art, functional wall hooks, and playful desk figurines crafted in small batches on our studio table in Kerala.",
    matchCustom: false,
    matchCategories: ["home decor", "utilities", "animals"],
  },
  {
    slug: "pet-gifts",
    label: "Pet & Animal Gifts",
    h1: "Personalized Pet Busts & Animal Figurines",
    title: "Custom Pet Figurine & Animal Gifts India | Puchi Puchi",
    description:
      "Celebrate furry friends with custom bronze-finish pet busts, cat key holder hooks, and adorable chubby animal resin figurines handmade in India.",
    intro:
      "Thoughtful keepsakes for pet parents and animal lovers—custom sculpted from your pet's photo or picked from our ready-to-ship critter favorites.",
    matchCustom: false,
    matchCategories: ["pets", "animals"],
  },
  {
    slug: "religious-figurines",
    label: "Religious Figurines",
    h1: "Handcrafted Religious & Spiritual Figurines",
    title: "3D-Printed Religious & Spiritual Resin Figurines India | Puchi Puchi",
    description:
      "Explore ornate and minimalist Virgin Mary statues and charming Jesus collectible figurines crafted in durable resin. Ships securely across India.",
    intro:
      "Carefully printed and finished devotional sculptures—from minimalist modern silhouettes to richly ornate classic pieces.",
    matchCustom: false,
    matchCategories: ["gods"],
  },
];

export const getCategoryBySlug = (slug = "") =>
  STORE_CATEGORIES.find((cat) => cat.slug === String(slug ?? "").trim().toLowerCase()) || null;

export const getCategoryPath = (categoryName = "") => {
  const normalized = normalizeCategoryKey(categoryName);
  if (!normalized) return "/shop";

  const match = STORE_CATEGORIES.find((cat) =>
    cat.matchCategories.some((candidate) => normalizeCategoryKey(candidate) === normalized),
  );
  return match ? `/shop/${match.slug}` : `/shop?category=${encodeURIComponent(normalized)}`;
};

export const matchesCategorySlug = (product, categorySlug) => {
  const category = getCategoryBySlug(categorySlug);
  if (!category || !product) return false;
  if (category.matchCustom && isProductCustom(product)) return true;

  const rawCategories = Array.isArray(product.categories)
    ? product.categories
    : String(product.categories || product.category || "").split(",");
  const normalizedSet = new Set(rawCategories.map(normalizeCategoryKey).filter(Boolean));

  return category.matchCategories.some((candidate) => normalizedSet.has(normalizeCategoryKey(candidate)));
};

export const FAQ_DATA = [
  {
    id: "shipping",
    label: "Shipping & Delivery",
    questions: [
      {
        question: "How long does shipping take?",
        answerText: (dispatchLabel) =>
          `Our standard production and dispatch time is ${dispatchLabel}. In a hurry? You can opt to 'skip the queue' for a 50% surcharge, and we'll prioritize your design, printing, and painting to dispatch your mini within 2 working days (48 working hours)!\nOnce your figurine is on its way, Standard Delivery takes 3-6 days (free for orders of ₹1,000 or more). For a speedier arrival, our Priority Delivery takes just 2-3 days.`,
      },
      {
        question: "Do you ship internationally?",
        answerText:
          "Yes! We ship worldwide. International orders typically take 7-14 business days depending on the destination. Please note that customs duties and taxes may apply for international shipments.",
      },
      {
        question: "How much does shipping cost?",
        answerText:
          "Standard Delivery is ₹80 and Priority Delivery is ₹200. Orders of ₹1,000 or more qualify for free Standard Delivery.",
      },
      {
        question: "Can I track my order?",
        answerText:
          "Yes! Once dispatched, you can find your tracking ID in the Orders tab of your profile. You can also check there anytime to track your order's production progress.",
      },
      {
        question: "What if my order is late?",
        answerText:
          "We monitor all shipments closely. If your order is delayed beyond the estimated window, please contact us and we will investigate immediately. For custom orders, we will notify you if any production delays occur.",
      },
    ],
  },
  {
    id: "products",
    label: "Products & Quality",
    questions: [
      {
        question: "What materials are the figurines made of?",
        answerText:
          "Our figurines are crafted from premium resin, which allows for incredible, crisp details and a beautiful hand-painted finish. They are carefully sculpted and designed to last for years with proper care.",
      },
      {
        question: "How big are the figurines?",
        answerText:
          "Most of our standard figurines are 8-12cm tall. Larger collectible editions may vary and will have their dimensions listed on the product page.",
      },
      {
        question: "How does the custom minis process work?",
        answerText:
          "Simply upload a clear photo of yourself or the person you'd like to turn into a custom chibi mini! I will create a digital preview and share it with you via WhatsApp for your approval. Once you love it, I'll get straight to work on the 3D modelling, printing, curing, painting, and final quality checks before shipping it your way.",
      },
      {
        question: "Can I request design revisions for custom orders?",
        answerText:
          "Yes! Every custom order includes up to 2 rounds of free design revisions. We want to make sure your figurine looks exactly how you envisioned it.",
      },
      {
        question: "How should I care for my figurine?",
        answerText:
          "Before shipping, I apply a UV-resistant clear coat to every mini, ensuring the paint remains vibrant and fade-resistant! To keep your figurine looking its best, please avoid using strong detergents or harsh soaps. A simple, gentle wipe with a smooth, wet cloth is all it takes to keep it clean.",
      },
    ],
  },
  {
    id: "orders",
    label: "Orders & Payments",
    questions: [
      {
        question: "What payment methods do you accept?",
        answerText:
          "We accept all major credit and debit cards, UPI, net banking, and popular digital wallets via Cashfree. All transactions are securely encrypted for your safety.",
      },
      {
        question: "Can I modify or cancel my order?",
        answerText:
          "Since every mini is custom-crafted, the cancellation policy depends on how far along I am in the creation process:\n\nWithin 2 hours of ordering: Free cancellation with a 100% refund!\n\nModelling Phase: 20% cancellation fee.\n\nPrinting Phase: 70% cancellation fee (as materials and 3D printing time have been used).\n\nPainting Phase: 100% cancellation fee (no refund, as your custom mini is fully brought to life).\n\nIf you need to make a change or cancel, please reach out to me as soon as possible!",
      },
      {
        question: "What is The Puchi Armor Guarantee?",
        answerText:
          "The Puchi Armor Guarantee (+₹100) is the ultimate protection for your mini! When you add this, I pack your order with extreme care using expanding foam, double boxes, and extra cushioning to ensure it survives even the roughest transit handling.\n\nIf the unthinkable happens and it still arrives damaged, you are completely covered. All you have to do is provide a clear unboxing video, and I will craft and ship a free replacement to you at priority speed! The best part? You don't even have to deal with the hassle of returning the damaged figure.",
      },
      {
        question: "Will I receive an order confirmation?",
        answerText:
          "Yes, you will see an instant payment confirmation on screen right after checkout completes. You can also view all your orders and their live production status anytime in the 'My Orders' section of your Profile.",
      },
      {
        question: "Do you offer gift boxes?",
        answerText:
          "Yes! Eligible figurines include an optional gift / product box add-on right on the product page before you add the item to your cart.",
      },
    ],
  },
  {
    id: "returns",
    label: "Returns & Exchanges",
    questions: [
      {
        question: "What is your return policy?",
        answerText:
          "I accept returns within 3 days of delivery for unused, non-custom items in their original packaging. Since custom minis are made uniquely for you, they are non-returnable! If you do need to send an eligible item back, please ensure it is packed very securely—I cannot issue a refund if the figurine gets damaged in transit on its way back to me.",
      },
      {
        question: "How do I initiate a return?",
        hasRichBullets: true,
        answerText:
          "To report a mini damaged in transit, simply reach out to me via WhatsApp. With the Puchi Armor Guarantee: just send me your unboxing video and I will send you a free replacement even for minor damage without returning the original figure. Without the Guarantee: send me your unboxing video on WhatsApp and I will share my return address; pack the figure carefully because further damage during return transit may reduce or void the refund.",
      },
      {
        question: "What if my figurine arrives damaged?",
        answerText:
          "If your mini takes a bump during its journey, don't worry! Please contact me via WhatsApp within 24 hours of delivery and share your unboxing video.\n\nIf you added the Puchi Armor Guarantee, I'll get a free replacement started for you right away (no need to mail the broken one back!). If you didn't select the guarantee, I will review your video and provide a return address so we can begin the standard return or replacement process.",
      },
      {
        question: "Can I exchange for a different figurine?",
        answerText:
          "Since every single mini is uniquely crafted, 3D printed, and painted specifically for you, I do not offer exchanges for different models. If you have any concerns about the figurine you received, please drop me a message on WhatsApp!",
      },
      {
        question: "Who pays for return shipping?",
        answerText:
          "Without the Puchi Armor Guarantee, you will be responsible for covering any return shipping fees.",
      },
    ],
  },
];

export const POLICY_PAGES = [
  {
    slug: "shipping-policy",
    title: "Shipping Policy | Puchi Puchi",
    heading: "Shipping Policy",
    description:
      "Shipping rates, free delivery threshold (₹1,000+), crafting dispatch times, priority queue, and international delivery details for Puchi Puchi figurines.",
    updated: "December 2026",
    sections: [
      {
        heading: "Production & Dispatch Time",
        paragraphs: [
          "Ready-to-ship figurines are packed and dispatched from our studio in Kollam, Kerala within 1–3 working days.",
          "Custom made-on-order figurines are crafted after you approve your digital preview on WhatsApp. Standard dispatch time is shown on each custom product page (typically 5 working days after approval).",
          "In a hurry? Select Priority Crafting ('skip the queue', +50% surcharge) to prioritize design, printing, and painting for dispatch within 2 working days (48 working hours).",
        ],
      },
      {
        heading: "Domestic Shipping Rates (India)",
        list: [
          "Standard Delivery (3–6 days): ₹80 — FREE on orders of ₹1,000 or more.",
          "Priority Delivery (2–3 days): ₹200.",
          "Optional Puchi Armor Guarantee (+₹100): Expanding foam, double-box packing, and free priority replacement with no return needed if transit damage occurs (clear unboxing video required within 24 hours).",
        ],
      },
      {
        heading: "International Shipping",
        paragraphs: [
          "We ship worldwide. International transit typically takes 7–14 business days depending on destination and customs clearance. Any import duties, taxes, or customs fees are the responsibility of the recipient.",
        ],
      },
      {
        heading: "Order Tracking & Delays",
        paragraphs: [
          "Once dispatched, your tracking ID appears in the Orders section of your Puchi Puchi profile. If your shipment is delayed beyond the estimated window, reach out on WhatsApp or email puchipuchi073@gmail.com and we will investigate promptly.",
        ],
      },
    ],
  },
  {
    slug: "return-policy",
    title: "Return, Refund & Cancellation Policy | Puchi Puchi",
    heading: "Return, Refund & Cancellation Policy",
    description:
      "Learn about Puchi Puchi's 3-day return policy for non-custom figurines, custom order cancellation stages, and Puchi Armor transit-damage replacements.",
    updated: "December 2026",
    sections: [
      {
        heading: "Returns (Non-Custom Items)",
        paragraphs: [
          "Unused, non-custom figurines in their original packaging can be returned within 3 days of delivery. Without the Puchi Armor Guarantee, return shipping costs are paid by the customer. Please pack returned items securely—refunds cannot be issued if items are damaged during return transit.",
        ],
      },
      {
        heading: "Custom Made-on-Order Items",
        paragraphs: [
          "Because personalized figurines, pet busts, and custom photo gifts are sculpted specifically from your photos, custom items are non-returnable and non-exchangeable once delivered (unless damaged in transit).",
        ],
      },
      {
        heading: "Custom Order Cancellations",
        list: [
          "Within 2 hours of ordering: Free cancellation with a 100% refund.",
          "Modelling Phase: 20% cancellation fee.",
          "Printing Phase: 70% cancellation fee (materials and print time already used).",
          "Painting Phase: 100% cancellation fee (non-refundable).",
        ],
      },
      {
        heading: "Transit Damage & Puchi Armor Guarantee",
        paragraphs: [
          "If your order arrives damaged, contact us on WhatsApp within 24 hours of delivery with a continuous, clear unboxing video.",
          "With Puchi Armor Guarantee (+₹100): We craft and ship a free priority replacement even for minor damage, and you do not need to return the damaged figurine.",
          "Without Puchi Armor Guarantee: After reviewing your unboxing video, we will share our return address to begin a standard return or replacement process.",
        ],
      },
    ],
  },
  {
    slug: "privacy-policy",
    title: "Privacy Policy | Puchi Puchi",
    heading: "Privacy Policy",
    description:
      "How Puchi Puchi collects, uses, stores, and protects customer photos, account information, delivery addresses, and Cashfree payment details.",
    updated: "December 2026",
    sections: [
      {
        heading: "Information We Collect",
        list: [
          "Account & Contact Details: Name, email address, phone/WhatsApp number, and login credentials handled securely via Supabase Auth.",
          "Order & Delivery Information: Shipping address, order items, add-on instructions, and tracking updates.",
          "Custom Reference Photos: Images you upload solely to sculpt and craft your custom figurine or pet bust. Uploaded reference photos are stored privately and never sold or shared with third parties.",
          "Analytics: We use Google Analytics (excluding localhost and admin routes) to understand storefront traffic and improve shopping experience.",
        ],
      },
      {
        heading: "Payments",
        paragraphs: [
          "Online payments are processed through Cashfree Payments. Puchi Puchi never stores your full card numbers, CVV, or UPI PINs.",
        ],
      },
      {
        heading: "How We Use Your Data",
        paragraphs: [
          "We use your information to craft your orders, send WhatsApp previews for custom minis, ship parcels, verify payments, provide customer support, and send order-related updates.",
        ],
      },
      {
        heading: "Your Privacy Rights & Contact",
        paragraphs: [
          "You can request access, correction, or deletion of your account data or custom reference photos by emailing puchipuchi073@gmail.com or messaging us on WhatsApp.",
        ],
      },
    ],
  },
  {
    slug: "terms",
    title: "Terms of Service | Puchi Puchi",
    heading: "Terms of Service",
    description:
      "Terms and conditions for browsing, ordering custom resin figurines, payments, intellectual property, and delivery on puchipuchi.in.",
    updated: "December 2026",
    sections: [
      {
        heading: "Handmade Nature of Products",
        paragraphs: [
          "Every Puchi Puchi figurine is 3D-printed in resin, cured, painted, and sealed by hand in small batches. Subtle variations in brush finish, texture, or tone are natural parts of handmade craftsmanship.",
        ],
      },
      {
        heading: "Custom Orders & Previews",
        paragraphs: [
          "By uploading a photo for a custom figurine, you confirm you have permission to use that image. Every custom order includes up to 2 rounds of free digital preview revisions via WhatsApp before printing begins.",
        ],
      },
      {
        heading: "Pricing, Availability & Payments",
        paragraphs: [
          "All prices on puchipuchi.in are listed in Indian Rupees (INR). Custom order capacity is limited each month so every piece receives proper care; if slots fill up, new custom orders may temporarily pause.",
        ],
      },
      {
        heading: "Shipping, Returns & Contact",
        paragraphs: [
          "Shipping, cancellation, return, and Puchi Armor replacement terms are governed by our Shipping Policy and Return Policy. Questions? Email puchipuchi073@gmail.com or reach us on WhatsApp.",
        ],
      },
    ],
  },
];

export const getPolicyBySlug = (slug = "") =>
  POLICY_PAGES.find((page) => page.slug === String(slug ?? "").trim().toLowerCase()) || null;

export const GUIDES = [
  {
    slug: "custom-couple-gift-ideas-india",
    title: "Custom Couple Figurine Gifts in India: Turning Photos into Keepsakes",
    metaTitle: "Custom Couple Figurine Gifts in India | Guide | Puchi Puchi",
    description:
      "Looking for a meaningful anniversary, wedding, or birthday gift in India? Discover how to turn a favorite couple photo into a hand-painted resin mini.",
    readTime: "4 min read",
    datePublished: "2026-12-22",
    relatedCategory: "custom-figurines",
    ctaLabel: "Explore Custom Figurines",
    sections: [
      {
        heading: "Why Personalized Figurines Beat Generic Gifts",
        paragraphs: [
          "Flowers fade and mugs pile up in kitchen cabinets, but a tiny sculpted figurine of a favorite moment stays on a desk or bookshelf for years. In India, custom couple figurines have become a standout pick for anniversaries, engagements, weddings, housewarmings, and long-distance gifts.",
        ],
      },
      {
        heading: "How to Choose the Best Photo for a Custom Couple Mini",
        list: [
          "Pick a well-lit front-facing photo where faces, hairstyles, and outfits are clearly visible.",
          "Include signature details you love—glasses, a favorite jacket, flowers, wedding attire, or even a tiny pet beside you.",
          "Avoid heavy filters or cropped group shots; clear proportions help us sculpt a more recognizable likeness.",
        ],
      },
      {
        heading: "Preview Before Printing Makes All the Difference",
        paragraphs: [
          "At Puchi Puchi, we never print blind. After sculpting your digital model, we send a preview on WhatsApp so you can check outfits, poses, and expressions—with 2 free revision rounds included before we fire up the resin printers.",
        ],
      },
      {
        heading: "Packaging & Safe Delivery Across India",
        paragraphs: [
          "Orders of ₹1,000 or more qualify for free Standard Delivery across India. If you're shipping a delicate surprise directly to your partner, consider adding the optional gift box and Puchi Armor Guarantee (+₹100) for expanding-foam, double-box protection.",
        ],
      },
    ],
  },
  {
    slug: "how-custom-resin-figurines-are-made",
    title: "From Photo to Desk: How Our 3D-Printed Resin Figurines Are Made",
    metaTitle: "How Custom 3D-Printed Resin Figurines Are Made | Puchi Puchi",
    description:
      "Go behind the scenes at our Kollam workshop to see how a customer photo becomes a hand-painted, UV-coated resin figurine step by step.",
    readTime: "4 min read",
    datePublished: "2026-12-22",
    relatedCategory: "custom-figurines",
    ctaLabel: "Start Your Custom Mini",
    sections: [
      {
        heading: "Step 1: Photo Review & Digital Sculpting",
        paragraphs: [
          "Every custom mini begins with your reference photo and notes (like base text or mini pet add-ons). We translate outfits, hair, and facial charm into a stylized chibi or pop-figure 3D sculpt—balancing crisp silhouettes with sturdy proportions that print cleanly.",
        ],
      },
      {
        heading: "Step 2: WhatsApp Preview & Free Revisions",
        paragraphs: [
          "Before touching resin, we message you the digital preview on WhatsApp. Want a slightly different hairstyle, name plate wording, or outfit shade? You get 2 free revision rounds until it feels just right.",
        ],
      },
      {
        heading: "Step 3: High-Detail Resin Printing & Curing",
        paragraphs: [
          "Once approved, our studio printers (Mars and Saturn) print your figurine layer by layer in photopolymer resin. Each piece is washed, carefully stripped of supports, sanded where needed, and UV-cured for long-term strength.",
        ],
      },
      {
        heading: "Step 4: Hand-Painting, UV Clear Coat & Quality Check",
        paragraphs: [
          "Next comes hand-painting, fine detail checks, and a protective UV-resistant clear coat that keeps colors vibrant against dust and sunlight. Finally, every figurine is packed snugly on our dining table in Kollam and dispatched across India or worldwide.",
        ],
      },
    ],
  },
  {
    slug: "personalized-gifts-under-1500-india",
    title: "Personalized Handmade Gift Ideas Under ₹1,500 in India",
    metaTitle: "Personalized Gifts Under ₹1,500 India | Puchi Puchi Guide",
    description:
      "Thoughtful, handcrafted gifts under ₹1,500—custom mini photo-book keychains, solo chibi figures, bronze pet busts, and collectible desk buddies.",
    readTime: "3 min read",
    datePublished: "2026-12-22",
    relatedCategory: "keychains",
    ctaLabel: "Browse Keychains & Minis",
    sections: [
      {
        heading: "Meaningful Gifts Don't Need a Luxury Price Tag",
        paragraphs: [
          "Finding a gift under ₹1,500 that doesn't feel mass-produced is tough. Handmade resin keepsakes hit the sweet spot between personal effort, display-worthy quality, and friendly pricing.",
        ],
      },
      {
        heading: "Top Picks Under ₹1,500",
        list: [
          "Custom Mini Photo Book Keychain (7 Photos) — ₹299: Compact memory keeper for partners, siblings, or best friends.",
          "Personalized Bronze Pet Bust — from ₹399: A classy miniature tribute sculpted from your pet's photo.",
          "Personalized Keychains — from ₹499: Everyday custom resin charms built to last.",
          "Personalized Solo Pop Figurine — from ₹599: Turn a friend, graduate, or coworker into a desk-sized mini-me.",
          "Personalized Couple Figurine — from ₹999: Two characters on one keepsake base, qualifying right away for free Standard Delivery.",
        ],
      },
      {
        heading: "Tip: Ordering for a Tight Deadline",
        paragraphs: [
          "Standard custom crafting dispatches within 5 working days of preview approval. If a birthday or anniversary sneaks up on you, Priority Crafting dispatches within 2 working days, and Priority Delivery arrives in 2–3 days across most of India.",
        ],
      },
    ],
  },
  {
    slug: "resin-vs-clay-vs-vinyl-figurines",
    title: "Resin vs Polymer Clay vs Vinyl Figurines: Which One Lasts Best?",
    metaTitle: "Resin vs Polymer Clay vs Vinyl Figurines | Puchi Puchi",
    description:
      "Compare UV-cured resin, handmade polymer clay, and factory vinyl figurines across detail, durability, customization, and price.",
    readTime: "3 min read",
    datePublished: "2026-12-22",
    relatedCategory: "movie-collectibles",
    ctaLabel: "Shop Resin Collectibles",
    sections: [
      {
        heading: "UV-Cured Resin (Best for Crisp Custom Detail)",
        paragraphs: [
          "High-resolution resin 3D printing captures ultra-fine folds, glasses, hair strands, and miniature props cleanly—making it ideal for custom couple minis, pet busts, and ornate chess pieces. Sealed with a UV-resistant clear coat, resin resists yellowing and fading indoors.",
        ],
      },
      {
        heading: "Polymer Clay (Charming & Soft-Edged)",
        paragraphs: [
          "Hand-sculpted clay figures have a cozy artisanal look, though tiny thin details like eyeglasses or weapons can be more fragile over time and likeness consistency varies heavily between pieces.",
        ],
      },
      {
        heading: "Mass-Produced Vinyl (Great for Big Franchises)",
        paragraphs: [
          "Factory vinyl figures are sturdy and inexpensive at huge scale, but injection molds cost thousands—meaning vinyl cannot be economically customized into a one-of-one figurine of your friend, partner, or pet.",
        ],
      },
    ],
  },
  {
    slug: "care-guide-hand-painted-resin-figurines",
    title: "How to Clean & Display Hand-Painted Resin Figurines",
    metaTitle: "Care Guide for Hand-Painted Resin Figurines | Puchi Puchi",
    description:
      "Simple dusting, cleaning, sunlight, and shelf-display tips to keep your hand-painted resin figurines and custom minis vibrant for years.",
    readTime: "3 min read",
    datePublished: "2026-12-22",
    relatedCategory: "home-decor",
    ctaLabel: "View Decor & Figurines",
    sections: [
      {
        heading: "Simple Cleaning Routine",
        paragraphs: [
          "Every Puchi Puchi figurine leaves our workshop with a protective UV-resistant clear coat. Dust lightly with a soft makeup brush or gently wipe with a smooth, slightly damp cloth. Skip harsh soaps, alcohol wipes, or abrasive scrubbers.",
        ],
      },
      {
        heading: "Ideal Display Spots",
        list: [
          "Place away from prolonged harsh direct afternoon sunlight or extreme heat sources.",
          "Keep delicate edges and props out of reach of playful pets or toddlers.",
          "Flat, stable shelves, glass cabinets, or monitor risers make great homes for 8–12 cm figurines.",
        ],
      },
      {
        heading: "Moving or Gifting Safely",
        paragraphs: [
          "When packing a figurine for a move, wrap it loosely in soft tissue paper first, then bubble wrap, and brace it inside a sturdy box so accessories cannot flex against the walls.",
        ],
      },
    ],
  },
];

export const getGuideBySlug = (slug = "") =>
  GUIDES.find((guide) => guide.slug === String(slug ?? "").trim().toLowerCase()) || null;
