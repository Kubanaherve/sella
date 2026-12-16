import { t, type CatalogueId } from "@/i18n";
import {
  cashAcknowledgmentMessage,
  debtReminderMessage,
  paymentReceiptMessage,
} from "@/i18n/customerMessages";
import { getAppLanguage } from "@/lib/appLanguage";

/** Catalogue ids for labels that must follow the preferred language exactly. */
const LABEL_IDS = {
  home: "MISC-001",
  dashboard: "MISC-001",
  debtsTab: "MISC-002",
  salesTab: "MISC-003",
  stockTab: "MISC-004",
  moreTab: "MISC-005",
  more: "MISC-005",
  assistantRow: "MISC-006",
  assistantPlaceholder: "MISC-007",
  assistantHint: "MISC-007",
  newSale: "SALE-027",
  addDebt: "SALE-027",
  inventoryTitle: "INV-001",
  searchProducts: "SALE-002",
  allCategories: "SALE-003",
  outOfStock: "SALE-005",
  subtotal: "SALE-010",
  discount: "SALE-011",
  total: "SALE-012",
  cash: "SALE-014",
  momo: "SALE-015",
  airtel: "SALE-016",
  bank: "SALE-017",
  payingNow: "SALE-018",
  balanceDue: "SALE-019",
  changeDue: "SALE-020",
  customerName: "SALE-021",
  dueDate: "SALE-022",
  saleCompleted: "SALE-024",
  print: "SALE-025",
  clientsRow: "CLI-001",
  remind: "DEBT-008",
  moreTitle: "SETT-001",
  accountRow: "SETT-002",
  accountHint: "SETT-003",
  receiptRow: "SETT-004",
  receiptHint: "SETT-005",
  installRow: "SETT-007",
  billingRow: "SETT-008",
  inbox: "NOTIF-001",
  inboxRow: "NOTIF-001",
  saleRecorded: "NOTIF-003",
  saleSavedSuccess: "NOTIF-003",
  debtSavedSuccess: "NOTIF-004",
  markedAsPaid: "NOTIF-005",
  invalidPin: "NOTIF-006",
  notEnoughStock: "NOTIF-008",
  paid: "PDF-014",
  amount: "PDF-010",
  quantity: "PDF-008",
  receipt: "PDF-002",
  today: "DASH-005",
  week: "DASH-006",
  totalUnpaid: "DASH-007",
  moneyInToday: "DASH-009",
  moneyInWeek: "DASH-010",
  salesValue: "DASH-011",
  creditToday: "DASH-012",
  creditWeek: "UI-019",
  quickActions: "DASH-013",
  viewSales: "DASH-015",
  debtList: "DASH-016",
  stockShort: "DASH-017",
  goodMorning: "UI-001",
  goodAfternoon: "UI-002",
  goodEvening: "UI-003",
  customers: "UI-004",
  totalDebt: "UI-005",
  search: "UI-006",
  noDebts: "UI-007",
  unpaid: "UI-008",
  partial: "UI-009",
  chooseProducts: "UI-010",
  chooseProductsHint: "UI-011",
  emptyCart: "UI-012",
  emptyCartHint: "UI-013",
  productsTitle: "UI-014",
  productsSubtitle: "UI-015",
  close: "UI-016",
  cartStepHint: "UI-017",
  checkoutStepHint: "UI-018",
} as const satisfies Record<string, CatalogueId>;

/** Kinyarwanda-first copy. Catalogue keys follow the preferred language. */
const labelSource = {
  // Auth & Navigation
  login: "Injira",
  logout: "Sohoka",
  pin: "PIN",
  name: "Izina",
  welcome: "Murakaza neza",
  home: "Ahabanza",
  debtsTab: "Ideni",
  salesTab: "Amafaranga",
  stockTab: "Ububiko",
  moreTab: "Ibindi",
  newSale: "Igurisha rishya",
  viewSales: "Reba amafaranga",
  quickActions: "Ibikorwa byihuse",
  back: "Subira",
  more: "Ibindi",

  // Dashboard
  dashboard: "Ahabanza",
  addDebt: "Igurisha rishya",
  debtList: "Ideni",
  stockShort: "Ububiko",
  salesTracking: "Raporo y'amafaranga",
  inventoryTitle: "Ububiko",
  inventorySubtitle: "Ibicuruzwa biri mu bubiko",
  addInventoryItem: "Ongeraho ikicuruzwa",
  noInventory: "Nta kicuruzwa kihari",
  totalUnpaid: "Ideni ritarishyurwa",
  moneyInToday: "Yinjiye",
  moneyInWeek: "Yinjiye",
  today: "Uyu munsi",
  week: "Icyumweru",
  salesValue: "Agaciro k'ibicuruzwa",
  creditToday: "Ideni ryatanzwe uyu munsi",
  creditWeek: "Ideni ryatanzwe iki cyumweru",
  goodMorning: "Mwaramutse",
  goodAfternoon: "Mwiriwe",
  goodEvening: "Muramuke",

  // Customer & Debt Fields
  customerName: "Izina ry'umukiriya",
  phoneNumber: "Numero ya telefone",
  itemsTaken: "Ibicuruzwa byafashwe",
  amount: "Amafaranga",
  dueDate: "Itariki yo kwishyura",
  dateTaken: "Itariki yo gufata",
  paymentStatus: "Imiterere y'ubwishyu",
  willPayLater: "Azishyura nyuma",
  paid: "Yishyuye",
  unpaid: "Ntarishyura",
  partial: "Yishyuye igice",
  credit: "Ideni",
  inbox: "Ubutumwa",

  // Sales Fields
  itemName: "Izina ry'ikicuruzwa",
  costPrice: "Igiciro cyo kurangura",
  salePrice: "Igiciro cyo kugurisha",
  quantity: "Umubare",
  dateSold: "Itariki byagurishijweho",
  dateBought: "Itariki byaguzweho",
  cart: "Agatebo",
  checkout: "Kwishyura",
  subtotal: "Igiteranyo",
  discount: "Kugabanya",
  total: "Igiteranyo cyose",
  payingNow: "Arishyura nonaha",
  balanceDue: "Asigaye / ideni",
  changeDue: "Amafaranga yo gusubiza",
  searchProducts: "Shakisha ibicuruzwa…",
  allCategories: "Byose",
  noProducts: "Nta bicuruzwa byabonetse",
  addStock: "Ongeraho mu bubiko",
  outOfStock: "Byashize mu bubiko",
  notEnoughStock: "Ntabwo bihagije mu bubiko",
  customerRequired: "Andika izina ry'umukiriya (hari ideni)",
  saleRecorded: "Igurisha ryanditswe",
  saleFailed: "Igurisha ntiryagenze neza",
  saving: "Birimo kubikwa…",
  confirmPay: "Emeza",
  cash: "Cash",
  momo: "MTN MoMo",
  airtel: "Airtel Money",
  bank: "Banki",

  // Actions
  save: "Bika",
  cancel: "Hagarika",
  addNew: "Ongeraho ikindi",
  delete: "Siba",
  edit: "Hindura",
  call: "Hamagara",
  sendMessage: "Ohereza ubutumwa",
  markAsPaid: "Andika ko yishyuye",
  remind: "Ibuka / ohereza ubutumwa",
  filter: "Tondeka",
  search: "Shakisha",
  ok: "Yego",
  confirm: "Emeza",
  finish: "Rangiza",
  print: "Printinga",
  receipt: "Resi",

  // Summary
  totalSales: "Amafaranga yose yinjiye",
  totalProfit: "Igiteranyo cy'inyungu",
  totalDebt: "Ideni ryose",
  customers: "Abakiriya",
  moneyCollected: "Amafaranga yakiriwe",
  stillOwed: "Akiri ku ideni",
  recentSales: "Igurisha rya vuba",

  // Messages / toasts
  debtSavedSuccess: "Ideni ryanditswe neza",
  saleSavedSuccess: "Igurisha ryanditswe neza",
  markedAsPaid: "Byanditswe ko byishyuwe",
  confirmDelete: "Urashaka gusiba?",
  confirmResetAll: "Urashaka gusiba amafaranga yose no gutangira bushya?",
  resetAll: "Tangira bushya",
  resetSuccess: "Amafaranga yasubijwe kuri 0!",
  noDebts: "Nta deni rihari",
  noSales: "Nta kintu cyagurishijwe",
  invalidPin: "PIN ntiyemewe",
  couldNotLoadStats: "Ntibashoboye kubona imibare",
  subscriptionExpired:
    "Subscription yarangiye — jya kuri Billing wishyure kugira ngo ukomeze",
  renewWithMomo: "Ongera wishyure na MoMo →",
  writeRequiresSub: "bisaba subscription ikora",
  openBilling: "Fungura Billing →",
  renewMoMoMonth: (price: string) =>
    `Ongera wishyure RWF ${price}/ukwezi na MTN MoMo.`,

  // More / settings
  moreTitle: "Ibindi",
  moreSubtitle: "Ibikoresho n'igenamiterere ya shop",
  clientsRow: "Abakiriya",
  clientsHint: "Urutonde rw'abakiriya",
  inboxRow: "Ubutumwa",
  inboxHint: "Kwibutsa abafite ideni",
  billingRow: "Kwishyura / Plan",
  accountRow: "Konti & PIN",
  accountHint: "Umwirondoro, guhindura PIN, gusiba",
  receiptRow: "Igenamiterere ya resi",
  receiptHint: "Printer, PDF na WhatsApp",
  installRow: "Shyira app kuri téléphone",
  installHint: "Ongeraho ku screen y'ibanze",
  importRow: "Kuzana abakiriya",
  importHint: "Kuva muri dosiye ya JSON",
  importInventoryRow: "Kuzana ububiko",
  importInventoryHint: "Ibicuruzwa byinshi icyarimwe",
  assistantRow: "Ask ChatSella",
  assistantHint: "Baza ChatSella mu Kinyarwanda ku bijyanye na shop yawe",
  chooseProducts: "Hitamo ibicuruzwa",
  chooseProductsHint: "Fungura urutonde · shakisha · shyira umubare",
  emptyCart: "Agatebo karimo ubusa",
  emptyCartHint: "Kanda «Hitamo ibicuruzwa» utangire",
  productsTitle: "Ibicuruzwa",
  productsSubtitle: "Hitamo ikintu · shyira umubare",
  close: "Funga",
  cartStepHint: "Hitamo ibicuruzwa · hindura umubare",
  checkoutStepHint: "Ishyura, gabanya, cyangwa usige ideni",
  signOut: "Sohoka",
  madeForRwanda: "Sella · yakorewe ubucuruzi mu Rwanda",

  // Sale complete
  saleCompleted: "Igurisha ryarangiye",
  received: "Byakiriwe",
  balance: "Asigaye",
  statusPaid: "YISHYUYE",
  statusPartial: "IGICE",
  statusCredit: "IDENI",

  // Assistant
  assistantTitle: "ChatSella",
  assistantSubtitle: "Ask ChatSella — subiza mu Kinyarwanda hashingiye ku makuru ya shop yawe",
  assistantPlaceholder: "Baza ChatSella… urugero: Amafaranga yinjiye uyu munsi?",
  assistantThinking: "ChatSella irimo gusubiza…",
  assistantSend: "Ohereza",
  assistantWelcome:
    "Muraho! Ndi ChatSella. Mbaza ku bijyanye n'amafaranga, ideni, ububiko, cyangwa uko wakoresha app. Andika ikibazo mu Kinyarwanda.",

  // App Info
  appName: "Sella",
  businessTagline: "Ubucuruzi bwawe",
} as const;

export type Labels = typeof labelSource;

/** English text for labels that have no catalogue id; used only when the app language is English. */
const LABELS_EN: Partial<Record<keyof typeof labelSource, unknown>> = {
  login: "Sign in",
  logout: "Sign out",
  pin: "PIN",
  name: "Name",
  welcome: "Welcome",
  back: "Back",
  salesTracking: "Sales report",
  inventorySubtitle: "Products in stock",
  addInventoryItem: "Add item",
  noInventory: "No items yet",
  phoneNumber: "Phone number",
  itemsTaken: "Items taken",
  dateTaken: "Date taken",
  paymentStatus: "Payment status",
  willPayLater: "Will pay later",
  credit: "Credit (Ideni)",
  itemName: "Item name",
  costPrice: "Cost price",
  salePrice: "Selling price",
  dateSold: "Date sold",
  dateBought: "Date bought",
  cart: "Cart",
  checkout: "Checkout",
  noProducts: "No products found",
  addStock: "Add to stock",
  customerRequired: "Enter the customer name (this is a credit sale)",
  saleFailed: "The sale could not be saved",
  saving: "Saving…",
  confirmPay: "Confirm",
  save: "Save",
  cancel: "Cancel",
  addNew: "Add another",
  delete: "Delete",
  edit: "Edit",
  call: "Call",
  sendMessage: "Send message",
  markAsPaid: "Mark as paid",
  filter: "Filter",
  ok: "OK",
  confirm: "Confirm",
  finish: "Finish",
  totalSales: "Total sales",
  totalProfit: "Total profit",
  moneyCollected: "Money collected",
  stillOwed: "Still owed",
  recentSales: "Recent sales",
  confirmDelete: "Delete this?",
  confirmResetAll: "Delete all amounts and start fresh?",
  resetAll: "Start fresh",
  resetSuccess: "Amounts were reset to 0!",
  noSales: "No sales yet",
  couldNotLoadStats: "Could not load the numbers",
  subscriptionExpired: "Your plan has ended. Open Billing to pay and continue.",
  renewWithMomo: "Renew with MoMo →",
  writeRequiresSub: "needs an active plan",
  openBilling: "Open Billing →",
  renewMoMoMonth: (price: string) => `Renew for RWF ${price}/month with MTN MoMo.`,
  moreSubtitle: "Shop tools and settings",
  clientsHint: "Customer list",
  inboxHint: "Remind customers who owe you",
  installHint: "Add to your home screen",
  importRow: "Import customers",
  importHint: "From a JSON file",
  importInventoryRow: "Import stock",
  importInventoryHint: "Many products at once",
  signOut: "Sign out",
  madeForRwanda: "Sella · made for business in Rwanda",
  received: "Received",
  balance: "Balance",
  statusPaid: "PAID",
  statusPartial: "PART-PAID",
  statusCredit: "CREDIT",
  assistantTitle: "ChatSella",
  assistantSubtitle: "Ask ChatSella — answers based on your shop's own data",
  assistantThinking: "ChatSella is replying…",
  assistantSend: "Send",
  assistantWelcome:
    "Hello! I'm ChatSella. Ask me about money collected, debts, stock, or how to use the app.",
  appName: "Sella",
  businessTagline: "Your business",
};

export const labels: Labels = new Proxy(labelSource, {
  get(target, prop, receiver) {
    if (typeof prop === "string" && prop in LABEL_IDS) {
      return t(LABEL_IDS[prop as keyof typeof LABEL_IDS], getAppLanguage());
    }
    if (typeof prop === "string" && prop in LABELS_EN && getAppLanguage() === "en") {
      return LABELS_EN[prop as keyof typeof LABELS_EN];
    }
    return Reflect.get(target, prop, receiver);
  },
});

/** @deprecated use labels.inbox */
export const Inbox = labels.inbox;

// Customer messages follow the preferred language set in settings.
export const smsTemplates = {
  debtConfirmation: (items: string, amount: string) =>
    debtReminderMessage(items, amount),

  debtReminder: (items: string, amount: string, dueDate?: string) =>
    debtReminderMessage(items, amount, dueDate),

  cashAcknowledgment: (amount: string, method: string, remaining: string) =>
    cashAcknowledgmentMessage(amount, method, remaining),

  paymentReceipt: (
    receiptId: string,
    amount: string,
    method: string,
    clientName: string,
    remaining: string
  ) => paymentReceiptMessage(receiptId, amount, method, clientName, remaining),
};

// Comma grouping everywhere ("12,000 FRW"). The rw-RW locale formats differently per
// engine (iOS WebKit prints "12.000"), which made the same amount look different between screens.
const CURRENCY_FORMAT = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

export const formatCurrency = (amount: number): string => `${CURRENCY_FORMAT.format(amount)} FRW`;

const WEEKDAY_LABELS_RW = [
  "Ku Cyumweru",
  "Kuwa Mbere",
  "Kuwa Kabiri",
  "Kuwa Gatatu",
  "Kuwa Kane",
  "Kuwa Gatanu",
  "Kuwa Gatandatu",
];

export const MONTH_LABELS_RW = [
  "Mutarama",
  "Gashyantare",
  "Werurwe",
  "Mata",
  "Gicurasi",
  "Kamena",
  "Nyakanga",
  "Kanama",
  "Nzeri",
  "Ukwakira",
  "Ugushyingo",
  "Ukuboza",
];

export function formatDateRw(
  date: Date,
  options: { weekday?: boolean; year?: boolean } = {}
): string {
  const weekday = options.weekday ? `${WEEKDAY_LABELS_RW[date.getDay()]}, ` : "";
  const year = options.year ? ` ${date.getFullYear()}` : "";
  return `${weekday}${date.getDate()} ${MONTH_LABELS_RW[date.getMonth()]}${year}`;
}

function toDate(date: Date | string): Date {
  return typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? new Date(`${date}T12:00:00`)
    : typeof date === "string"
      ? new Date(date)
      : date;
}

const MONTH_LABELS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "3 Dec 2026" in English, "3 Ukuboza 2026" in Kinyarwanda. Never a locale-guessed US/FR format. */
export const formatDate = (date: Date | string): string => {
  const d = toDate(date);
  if (Number.isNaN(d.getTime())) return "";
  return getAppLanguage() === "en"
    ? `${d.getDate()} ${MONTH_LABELS_EN[d.getMonth()]} ${d.getFullYear()}`
    : formatDateRw(d, { year: true });
};

/** Date plus a 24-hour clock, e.g. "3 Dec 2026, 01:26". */
export const formatDateTime = (date: Date | string): string => {
  const d = toDate(date);
  if (Number.isNaN(d.getTime())) return "";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${formatDate(d)}, ${hh}:${mm}`;
};

/** Name stored for sales with no named customer. A system record, never shown raw. */
export const WALK_IN_CLIENT = "Walk-in";

export const isWalkInClient = (name?: string | null): boolean =>
  !name || name.trim().toLowerCase() === WALK_IN_CLIENT.toLowerCase();

/** "Umukiriya wanyuze" / "Walk-in customer" for the system record, the real name otherwise. */
export const clientDisplayName = (name?: string | null): string =>
  isWalkInClient(name)
    ? getAppLanguage() === "en"
      ? "Walk-in customer"
      : "Umukiriya wanyuze"
    : String(name).trim();
