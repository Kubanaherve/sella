/**
 * English and Kinyarwanda copy for the public landing page.
 * Every visible string on "/" comes from here so the EN / RW toggle switches
 * the whole page at once. Other app languages fall back to English.
 */

export type LandingLang = "en" | "rw";

export function landingLang(lang: string): LandingLang {
  return lang === "rw" ? "rw" : "en";
}

const en = {
  seoTitle: "Sella — Shop POS, Stock & Customer Credit for Rwanda",
  seoDescription:
    "Sella is the offline-first shop register for Rwanda: sell, send WhatsApp PDF receipts, track Ideni credit, control stock and close the day in seconds.",
  skip: "Skip to main content",
  nav: {
    features: "Features",
    demo: "Interactive Demo",
    pricing: "Pricing",
    downloads: "Downloads",
    support: "Support",
    signIn: "Sign In",
    trial: "Start 7-Day Free Trial",
    trialShort: "Free trial",
    openMenu: "Open menu",
    closeMenu: "Close menu",
    language: "Language",
  },
  hero: {
    eyebrow: "Built in Kigali for Rwandan shops",
    titleA: "Run your whole shop",
    titleB: "from one phone.",
    pitch:
      "Sell at the counter, send a WhatsApp PDF receipt, track every Ideni and know your true profit — even when the internet drops.",
    primary: "Start 7-Day Free Trial",
    tour: "Watch Quick Tour",
    seeDemo: "See it in action",
    noCard: "No card needed · Cancel anytime · Pay with MoMo",
    closeVideo: "Close video",
  },
  pills: {
    offline: "100% Offline-First Sync",
    collected: "184,800 FRW Collected",
    receipt: "1-Tap WhatsApp PDF Receipt",
    pin: "4-Digit Staff PIN Security",
  },
  showcaseAlt: {
    dashboard: "Sella dashboard showing today's sales",
    newSale: "Sella new sale screen",
    debts: "Sella Ideni customer credit ledger",
    stock: "Sella stock and inventory screen",
    checkout: "Sella checkout review before saving a sale",
    ideniSaved: "Sella Ideni saved, with a short message ready for WhatsApp or SMS",
    addProduct: "Sella add product card showing the profit on each item",
    sales: "Sella sales report",
    laptop: "The Sella desktop app showing today's dashboard",
  },
  story: {
    eyebrow: "A sale, start to finish",
    title: "From the first tap to money in the book.",
    steps: [
      { key: "newSale", title: "Tap what they're buying", body: "One card at a time. Tap a product or scan its barcode; the total updates as you go." },
      { key: "checkout", title: "Check it, then save", body: "Cash, MoMo, Airtel, bank or Ideni. One last look at the total; nothing is saved until you tap Save." },
      { key: "ideniSaved", title: "Ideni with just a name and a phone", body: "Sella writes a short, polite message with the items and the amount. Send it by WhatsApp or SMS in one tap." },
      { key: "dashboard", title: "Your day, already added up", body: "Money in, new Ideni and today's sales land on the home screen the moment you save, online or offline." },
    ],
  },
  gallery: {
    eyebrow: "Real screens",
    title: "Every feature, exactly as it looks in the app.",
    subtitle: "Captured from Sella running with a real Kigali shop's stock, sales and Ideni. No mock-ups. Tap any screen to look closer.",
    open: "Open preview",
    close: "Close preview",
    prev: "Previous screen",
    next: "Next screen",
    items: [
      { key: "dashboard", title: "Today at a glance", body: "Money in, new Ideni, recent sales and who to collect from next." },
      { key: "newSale", title: "Sell, card by card", body: "Tap or scan products, change quantities, see the total before you charge." },
      { key: "checkout", title: "Review, then save", body: "Cash, MoMo, Airtel, bank or Ideni, checked before it's written." },
      { key: "ideniSaved", title: "Ideni in two fields", body: "A name and a phone. The reminder message is written for you." },
      { key: "debts", title: "The Ideni book", body: "Every customer's balance, with a one-tap WhatsApp reminder." },
      { key: "stock", title: "Stock and margins", body: "Stock value, cost, expected profit and low-stock warnings." },
      { key: "addProduct", title: "Add a product in three cards", body: "Scan the barcode, type two prices, and see the profit on each item." },
      { key: "sales", title: "Sales report", body: "Today, this week or this month, ready to export as CSV or PDF." },
    ],
  },
  workflow: {
    eyebrow: "Interactive Demo",
    title: "Three workflows. One tap each.",
    subtitle: "Tap a workflow to see the real Sella screen behind it.",
    tabs: [
      {
        id: "pos",
        label: "Instant POS & WhatsApp PDF",
        short: "POS",
        title: "Sell in seconds, send the receipt in one tap",
        points: [
          "Tap or scan products, then take Cash, MoMo, Airtel or bank",
          "Check the total on the last card before it is saved",
          "Share a PDF receipt straight to the customer's WhatsApp",
        ],
      },
      {
        id: "ideni",
        label: "Customer Ideni Debt Ledger",
        short: "Ideni",
        title: "Every Ideni, every franc, never forgotten",
        points: [
          "Only a name and a phone number. Part payment is optional",
          "Sella writes a short, polite message with the items and amount",
          "Send it by WhatsApp or SMS, and record payments as they come in",
        ],
      },
      {
        id: "stock",
        label: "Stock, Barcodes & Profit",
        short: "Stock",
        title: "Stock that counts itself",
        points: [
          "Scan a barcode and the product name fills itself in",
          "Type the buying and selling price, and see the profit on each item",
          "17 units, from pieces to kg and litres, with low-stock alerts",
        ],
      },
    ],
  },
  metrics: {
    eyebrow: "Authority & speed",
    title: "Your week, counted to the last franc.",
    exampleLabel: "Example week · Kigali shop",
    collected: "RWF collected",
    trend: "vs Monday",
    avgPerDay: "Avg / day",
    bestDay: "Best day",
    days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
    badges: [
      { title: "Offline-First", body: "Sales save on the phone and sync later." },
      { title: "17 Units", body: "From pieces to litres and kitchen portions." },
      { title: "Staff PINs", body: "Every sale is tied to a cashier." },
      { title: "Built in Kigali 🇷🇼", body: "Kinyarwanda first, RWF native." },
    ],
  },
  features: {
    eyebrow: "Features",
    title: "Everything the counter needs. Nothing it doesn't.",
    subtitle: "Six tools that replace the notebook, the calculator and the guesswork.",
    pro: "Pro",
    ebmModes: ["Tax A–D on every item", "RRA VSDC signature", "SDC info & RRA QR"],
    items: [
      {
        id: "stock",
        title: "Anti-theft stock & kitchen auto-deduction",
        body: "Track stock in 17 measurement units. Recipes deduct ingredients on every sale, so missing stock shows up the same day.",
      },
      {
        id: "ideni",
        title: "Smart Ideni ledger + WhatsApp reminders",
        body: "Credit sales become debts with line items and partial payments. Remind customers in one tap with the exact balance.",
      },
      {
        id: "receipt",
        title: "1-tap WhatsApp PDF receipts",
        body: "Shares the PDF file directly where the phone supports it, and falls back to a WhatsApp link everywhere else.",
      },
      {
        id: "pin",
        title: "4-digit staff PIN accountability",
        body: "Owner and cashier roles. Cashier mode hides costs and deletes, and every sale records who made it.",
      },
      {
        id: "close",
        title: "10-second end-of-day cash audit",
        body: "Count the cash box, compare it with recorded sales and see your true net profit before you lock up.",
      },
      {
        id: "ebm",
        title: "RRA EBM built into every sale",
        body: "Every product carries its RRA tax type and item code. Once your shop's EBM device is active, the RRA VSDC signs each sale before the receipt prints, with SDC information and the RRA QR code. SELLA never creates an RRA signature itself.",
      },
    ],
  },
  steps: {
    eyebrow: "Easy like Sunday",
    title: "Open for business in three steps.",
    items: [
      { title: "Create your shop", body: "Name, phone and shop type. About 60 seconds." },
      { title: "Add products & staff PINs", body: "Type them in or import from Excel. Give each cashier a 4-digit PIN." },
      { title: "Sell — online or offline", body: "Start selling today with 7 days free, full Pro access included." },
    ],
  },
  pricing: {
    eyebrow: "Pricing",
    title: "Simple pricing in Rwandan francs.",
    subtitle: "Start with 7 days free with full Pro access. Choose a plan when you are ready.",
  },
  downloads: {
    eyebrow: "Downloads",
    title: "On every screen at your counter.",
    subtitle: "Android, iPhone, the web and desktop. One account, the same data.",
  },
  faq: {
    eyebrow: "Questions",
    title: "What shopkeepers ask us first.",
    items: [
      {
        q: "Does Sella work without internet?",
        a: "Yes. Every sale is saved on your phone first and synced automatically when the connection returns. Nothing is lost if the network drops in the middle of a sale.",
      },
      {
        q: "What if my phone is lost or stolen?",
        a: "Your shop data lives in your Sella account, not only on the phone. Sign in on a new phone and your products, sales and Ideni come back. Staff PINs keep cashiers out of owner tools.",
      },
      {
        q: "How does the 7-day free trial work?",
        a: "Create your shop and use every Pro feature for 7 days. No card is needed. When the trial ends, choose Normal or Pro to keep selling.",
      },
      {
        q: "How do I pay with MTN MoMo?",
        a: "Choose a plan on the website, confirm your MoMo number and approve the prompt on your phone. Your plan activates as soon as the payment is confirmed.",
      },
      {
        q: "How does SELLA work with RRA EBM?",
        a: "EBM is part of every sale. When RRA activates your shop's EBM device, the RRA VSDC signs each sale and SELLA prints the receipt with the SDC information and RRA QR code. Until then, Pro shops get every sale laid out ready for RRA's EBM 2.1 app. SELLA never creates an RRA signature itself.",
      },
    ],
  },
  cta: {
    title: "Your counter, sorted by tonight.",
    body: "Create your shop in a minute and sell with 7 days free.",
    button: "Start 7-Day Free Trial",
  },
  footer: {
    tagline: "Sales, stock and customer credit for shops in Rwanda — online or offline.",
    product: "Product",
    company: "Company",
    legal: "Legal",
    privacy: "Privacy Policy",
    terms: "Terms of Service",
    deleteAccount: "Delete Account",
    support: "Support",
    contact: "Contact",
    rights: "All rights reserved.",
    madeIn: "Made in Kigali, Rwanda 🇷🇼",
    productBy: "A product by KUBANA FRIEND TECHNOLOGIES.",
    copyright: "© 2026 KUBANA FRIEND TECHNOLOGIES. All rights reserved.",
    backToTop: "Back to top",
  },
};

export type LandingCopy = typeof en;

const rw: LandingCopy = {
  seoTitle: "Sella — Kugurisha, sitoki n'amadeni by'iduka mu Rwanda",
  seoDescription:
    "Sella ni imashini yo kugurisha ikora no hatari interineti: gurisha, ohereza resi ya PDF kuri WhatsApp, kurikirana Ideni, genzura sitoki kandi ufunge umunsi mu masegonda.",
  skip: "Jya ku bikubiyemo",
  nav: {
    features: "Ibiranga",
    demo: "Igerageza rizima",
    pricing: "Ibiciro",
    downloads: "Kuramo",
    support: "Ubufasha",
    signIn: "Injira",
    trial: "Tangira iminsi 7 ku buntu",
    trialShort: "Gerageza",
    openMenu: "Fungura menu",
    closeMenu: "Funga menu",
    language: "Ururimi",
  },
  hero: {
    eyebrow: "Byakorewe i Kigali ku maduka yo mu Rwanda",
    titleA: "Cunga iduka ryawe ryose",
    titleB: "kuri telefone imwe.",
    pitch:
      "Gurisha, ohereza resi ya PDF kuri WhatsApp, kurikirana buri Ideni kandi umenye inyungu nyayo — kabone n'iyo interineti yabuze.",
    primary: "Tangira iminsi 7 ku buntu",
    tour: "Reba uko ikora",
    seeDemo: "Reba igerageza",
    noCard: "Nta karita isabwa · Hagarika igihe ushakiye · Ishyura na MoMo",
    closeVideo: "Funga videwo",
  },
  pills: {
    offline: "Ikora 100% nta interineti",
    collected: "184,800 FRW yinjiye",
    receipt: "Resi ya PDF kuri WhatsApp ukanze rimwe",
    pin: "PIN y'imibare 4 y'abakozi",
  },
  showcaseAlt: {
    dashboard: "Ahabanza ha Sella herekana ibyagurishijwe uyu munsi",
    newSale: "Urupapuro rwa Sella rwo kugurisha",
    debts: "Igitabo cy'Ideni cya Sella",
    stock: "Sitoki n'ibicuruzwa muri Sella",
    checkout: "Kugenzura igurisha mbere yo kubika muri Sella",
    ideniSaved: "Ideni ryabitswe muri Sella, n'ubutumwa bugufi bwo kohereza kuri WhatsApp cyangwa SMS",
    addProduct: "Kongeramo igicuruzwa muri Sella, herekana inyungu kuri buri kimwe",
    sales: "Raporo y'igurisha muri Sella",
    laptop: "Porogaramu ya Sella kuri mudasobwa yerekana ahabanza",
  },
  story: {
    eyebrow: "Igurisha, kuva ritangiye kugeza rirangiye",
    title: "Kuva ku gukanda kwa mbere kugeza amafaranga yanditswe.",
    steps: [
      { key: "newSale", title: "Kanda ibyo agura", body: "Ikarita imwe ku yindi. Kanda igicuruzwa cyangwa usome barcode yacyo; igiteranyo kigahita kiboneka." },
      { key: "checkout", title: "Genzura, hanyuma ubike", body: "Cash, MoMo, Airtel, banki cyangwa Ideni. Reba igiteranyo bwa nyuma; nta kibikwa utakanze Bika." },
      { key: "ideniSaved", title: "Ideni: izina na telefone gusa", body: "Sella yandika ubutumwa bugufi kandi bwiyubashye burimo ibyo yatwaye n'amafaranga. Bwohereze kuri WhatsApp cyangwa SMS ukanze rimwe." },
      { key: "dashboard", title: "Umunsi wawe, wabazwe", body: "Amafaranga yinjiye, Ideni rishya n'ibyagurishijwe uyu munsi bigaragara ahabanza ukimara kubika, ufite interineti cyangwa utayifite." },
    ],
  },
  gallery: {
    eyebrow: "Amashusho nyayo",
    title: "Buri gikorwa, uko kigaragara muri porogaramu.",
    subtitle: "Byafotowe muri Sella ikoreshwa n'iduka ry'i Kigali rifite sitoki, igurisha n'Ideni nyabyo. Nta bihimbano. Kanda kuri screen urebe neza.",
    open: "Fungura urebe",
    close: "Funga",
    prev: "Ibibanziriza",
    next: "Ibikurikira",
    items: [
      { key: "dashboard", title: "Uyu munsi wose ku jisho rimwe", body: "Amafaranga yinjiye, Ideni rishya, ibyagurishijwe vuba n'uwo kwishyuza." },
      { key: "newSale", title: "Gurisha, ikarita ku yindi", body: "Kanda cyangwa usome ibicuruzwa, hindura umubare, urebe igiteranyo mbere yo kwishyuza." },
      { key: "checkout", title: "Genzura, hanyuma ubike", body: "Cash, MoMo, Airtel, banki cyangwa Ideni, bigenzurwa mbere yo kwandikwa." },
      { key: "ideniSaved", title: "Ideni mu myanya ibiri", body: "Izina na telefone. Ubutumwa bwo kumwibutsa bwandikwa na Sella." },
      { key: "debts", title: "Igitabo cy'Ideni", body: "Umwenda wa buri mukiriya, n'ubutumwa bwa WhatsApp ukanze rimwe." },
      { key: "stock", title: "Sitoki n'inyungu", body: "Agaciro k'ububiko, igiciro cyo kurangura, inyungu n'ibimenyetso bya sitoki iri gushira." },
      { key: "addProduct", title: "Ongeraho igicuruzwa mu makarita 3", body: "Soma barcode, wandike ibiciro bibiri, urebe inyungu kuri buri kimwe." },
      { key: "sales", title: "Raporo y'igurisha", body: "Uyu munsi, iki cyumweru cyangwa uku kwezi, ishobora kubikwa muri CSV cyangwa PDF." },
    ],
  },
  workflow: {
    eyebrow: "Igerageza rizima",
    title: "Imirimo itatu. Gukanda rimwe kuri buri wose.",
    subtitle: "Kanda ku murimo urebe urupapuro nyarwo rwa Sella.",
    tabs: [
      {
        id: "pos",
        label: "Kugurisha & resi ya PDF kuri WhatsApp",
        short: "Kugurisha",
        title: "Gurisha mu masegonda, wohereze resi ukanze rimwe",
        points: [
          "Kanda cyangwa usome ibicuruzwa, wishyurwe Cash, MoMo, Airtel cyangwa banki",
          "Reba igiteranyo ku ikarita ya nyuma mbere yo kubika",
          "Ohereza resi ya PDF kuri WhatsApp y'umukiriya",
        ],
      },
      {
        id: "ideni",
        label: "Igitabo cy'Ideni ry'abakiriya",
        short: "Ideni",
        title: "Buri Ideni, buri franga, ntibyibagirana",
        points: [
          "Izina na numero ya telefone gusa. Kwishyura igice si ngombwa",
          "Sella yandika ubutumwa bugufi burimo ibyo yatwaye n'amafaranga",
          "Bwohereze kuri WhatsApp cyangwa SMS, wandike ubwishyu uko bwinjiye",
        ],
      },
      {
        id: "stock",
        label: "Sitoki, barcode n'inyungu",
        short: "Sitoki",
        title: "Sitoki yibara ubwayo",
        points: [
          "Soma barcode, izina ry'igicuruzwa ryiyandike",
          "Andika igiciro waguzeho n'icyo ugurishaho, urebe inyungu kuri buri kimwe",
          "Ibipimo 17, kuva ku bice kugeza kuri kg na litiro, n'imenyesha rya sitoki iri gushira",
        ],
      },
    ],
  },
  metrics: {
    eyebrow: "Ubwizerwe & umuvuduko",
    title: "Icyumweru cyawe, kibaze kugeza ku franga rya nyuma.",
    exampleLabel: "Urugero rw'icyumweru · iduka ry'i Kigali",
    collected: "RWF yinjiye",
    trend: "ugereranyije na Mbere",
    avgPerDay: "Ku munsi",
    bestDay: "Umunsi mwiza",
    days: ["Mbere", "Kabiri", "Gatatu", "Kane", "Gatanu"],
    badges: [
      { title: "Ikora nta interineti", body: "Ibyagurishijwe bibikwa kuri telefone, bigahuzwa nyuma." },
      { title: "Ibipimo 17", body: "Kuva ku bice kugeza kuri litiro n'ibyokurya." },
      { title: "PIN z'abakozi", body: "Buri igurisha rifitanye isano n'umukozi." },
      { title: "Byakorewe i Kigali 🇷🇼", body: "Ikinyarwanda mbere, RWF nyayo." },
    ],
  },
  features: {
    eyebrow: "Ibiranga",
    title: "Ibyo kontwari ikeneye byose. Nta kirenga.",
    subtitle: "Ibikoresho bitandatu bisimbura ikayi, mudasobwa y'imibare n'ugukeka.",
    pro: "Pro",
    ebmModes: ["Umusoro A–D kuri buri gicuruzwa", "Umukono wa VSDC ya RRA", "Amakuru ya SDC na QR ya RRA"],
    items: [
      {
        id: "stock",
        title: "Sitoki irinda ubujura & igikoni kikuramo ubwacyo",
        body: "Kurikirana sitoki mu bipimo 17. Ibisobanuro by'ibiryo bikuramo ibikoresho kuri buri igurisha, ibibura bikagaragara uwo munsi.",
      },
      {
        id: "ideni",
        title: "Igitabo cy'Ideni + kwibutsa kuri WhatsApp",
        body: "Kugurisha ku ideni bihinduka umwenda ufite ibicuruzwa n'ubwishyu bw'igice. Ibutsa umukiriya ukanze rimwe n'amafaranga asigaye nyayo.",
      },
      {
        id: "receipt",
        title: "Resi ya PDF kuri WhatsApp ukanze rimwe",
        body: "Yohereza dosiye ya PDF ubwayo aho telefone ibyemera, ahandi igakoresha umuyoboro wa WhatsApp.",
      },
      {
        id: "pin",
        title: "Inshingano z'abakozi na PIN y'imibare 4",
        body: "Nyir'iduka n'umucungamari. Uburyo bw'umukozi buhisha ibiciro byo kurangura no gusiba, kandi buri igurisha ryandika uwarikoze.",
      },
      {
        id: "close",
        title: "Igenzura ry'amafaranga mu masegonda 10",
        body: "Bara amafaranga ari mu isanduku, uyagereranye n'ibyagurishijwe kandi urebe inyungu nyayo mbere yo gufunga.",
      },
      {
        id: "ebm",
        title: "RRA EBM iri muri buri gurisha",
        body: "Buri gicuruzwa gifite ubwoko bw'umusoro wa RRA na kode yacyo. Iyo EBM y'iduka ryawe imaze gutangizwa, VSDC ya RRA isinya buri gurisha mbere y'uko resi isohoka, iriho amakuru ya SDC na QR ya RRA. SELLA ntiyigera ikora umukono wa RRA ubwayo.",
      },
    ],
  },
  steps: {
    eyebrow: "Byoroshye cyane",
    title: "Fungura iduka mu ntambwe eshatu.",
    items: [
      { title: "Fungura iduka ryawe", body: "Izina, telefone n'ubwoko bw'iduka. Hafi amasegonda 60." },
      { title: "Ongeramo ibicuruzwa & PIN z'abakozi", body: "Byandike cyangwa ubikure muri Excel. Ha buri mukozi PIN y'imibare 4." },
      { title: "Gurisha — kuri interineti cyangwa utayifite", body: "Tangira kugurisha uyu munsi, iminsi 7 ku buntu na Pro yose." },
    ],
  },
  pricing: {
    eyebrow: "Ibiciro",
    title: "Ibiciro byoroshye mu mafaranga y'u Rwanda.",
    subtitle: "Tangira iminsi 7 ku buntu ufite Pro yose. Hitamo ifatabuguzi igihe witeguye.",
  },
  downloads: {
    eyebrow: "Kuramo",
    title: "Kuri buri screen iri ku meza yawe.",
    subtitle: "Android, iPhone, urubuga na mudasobwa. Konti imwe, amakuru amwe.",
  },
  faq: {
    eyebrow: "Ibibazo",
    title: "Ibyo abacuruzi batubaza mbere.",
    items: [
      {
        q: "Sella ikora nta interineti?",
        a: "Yego. Buri igurisha ribikwa kuri telefone yawe mbere, rigahuzwa ubwaryo interineti igarutse. Nta kibura n'iyo umuyoboro wabuze hagati mu igurisha.",
      },
      {
        q: "Bigenda bite telefone yanjye ibuze cyangwa yibwe?",
        a: "Amakuru y'iduka ryawe abikwa kuri konti yawe ya Sella, si kuri telefone gusa. Injira kuri telefone nshya ibicuruzwa, ibyagurishijwe n'Ideni bigaruke. PIN z'abakozi zibabuza kugera ku bikoresho bya nyir'iduka.",
      },
      {
        q: "Iminsi 7 y'igerageza ikora ite?",
        a: "Fungura iduka ukoreshe ibya Pro byose iminsi 7. Nta karita isabwa. Igerageza rirangiye, hitamo Isanzwe cyangwa Pro ukomeze kugurisha.",
      },
      {
        q: "Nishyura nte na MTN MoMo?",
        a: "Hitamo ifatabuguzi ku rubuga, wemeze nimero yawe ya MoMo hanyuma wemere ubutumwa kuri telefone. Ifatabuguzi ritangira ubwishyu bukimara kwemezwa.",
      },
      {
        q: "SELLA ikorana ite na RRA EBM?",
        a: "EBM iri muri buri gurisha. Iyo RRA itangije EBM y'iduka ryawe, VSDC ya RRA isinya buri gurisha maze SELLA igasohora resi iriho amakuru ya SDC na QR ya RRA. Mbere y'aho, amaduka ya Pro abona buri gurisha ritegurwa neza ngo ryinjizwe muri EBM 2.1 ya RRA. SELLA ntiyigera ikora umukono wa RRA ubwayo.",
      },
    ],
  },
  cta: {
    title: "Kontwari yawe, itunganye uyu mugoroba.",
    body: "Fungura iduka mu munota umwe, ugurishe iminsi 7 ku buntu.",
    button: "Tangira iminsi 7 ku buntu",
  },
  footer: {
    tagline: "Kugurisha, sitoki n'amadeni ku maduka yo mu Rwanda — kuri interineti cyangwa utayifite.",
    product: "Igicuruzwa",
    company: "Ikigo",
    legal: "Amategeko",
    privacy: "Politiki y'ibanga",
    terms: "Amabwiriza yo gukoresha",
    deleteAccount: "Siba konti",
    support: "Ubufasha",
    contact: "Twandikire",
    rights: "Uburenganzira bwose burabitswe.",
    madeIn: "Byakorewe i Kigali, mu Rwanda 🇷🇼",
    productBy: "A product by KUBANA FRIEND TECHNOLOGIES.",
    copyright: "© 2026 KUBANA FRIEND TECHNOLOGIES. All rights reserved.",
    backToTop: "Subira hejuru",
  },
};

export const LANDING_COPY: Record<LandingLang, LandingCopy> = { en, rw };

export type WorkflowId = LandingCopy["workflow"]["tabs"][number]["id"];
