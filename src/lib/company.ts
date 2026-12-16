/**
 * KUBANA Friend TECHNOLOGIES LTD — the company that owns and sells Sella.
 *
 * The registered details below are copied exactly from the RDB certificate
 * ("Full registration information of domestic company", Office of the
 * Registrar General, registered 2026/11/14, printed 2026/11/20). They are
 * printed on Sella's invoices and receipts, so they are fixed here rather than
 * read from build settings: change them only when the RDB record changes.
 */
export const RDB_REGISTRATION = {
  name: "KUBANA Friend TECHNOLOGIES LTD",
  /** "Company Code/TIN" on the certificate; also the RRA tax number. */
  tin: "157374984",
  address:
    "P.O. Box 4062, Kigali, Rwanda, Kigarama, Nyagahinga, Rusororo, Gasabo, Umujyi wa Kigali, Rwanda",
  phone: "+250796580545",
  email: "hervekubana.dev@gmail.com",
  chiefExecutiveOfficer: "Friend Herve KUBANA",
  registrationDate: "2026-11-14",
  category: "Private",
  type: "Company Limited By Shares",
} as const;

/** Human-readable phone for website / support copy (billing PDFs keep digits tight). */
export const COMPANY_PHONE_DISPLAY = "+250 796 580 545";

export const COMPANY = {
  legalName: RDB_REGISTRATION.name,
  /** Registered company name and office, as on the RDB certificate. */
  registeredName: RDB_REGISTRATION.name,
  address: RDB_REGISTRATION.address,
  phone: RDB_REGISTRATION.phone,
  phoneDisplay: COMPANY_PHONE_DISPLAY,
  productName: "SELLA",
  merchantBrand: "SELLA",
  founderName: RDB_REGISTRATION.chiefExecutiveOfficer,
  businessEmail: RDB_REGISTRATION.email,
  /** RRA tax number (TIN), printed on Sella's invoices and receipts. */
  tin: RDB_REGISTRATION.tin,
  country: "Rwanda",
  countryCode: "RW",
  supportNote:
    "Merchant registration and KYC must match MTN MoMo / Airtel Money onboarding.",
} as const;
