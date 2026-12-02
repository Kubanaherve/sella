/** KUBANA FRIEND TECHNOLOGIES — merchant / product identity for Sella. */

export const COMPANY = {
  legalName: "KUBANA FRIEND TECHNOLOGIES",
  /** Registered company name and office, as shown in the public site footer. */
  registeredName: "KUBANA Friend TECHNOLOGIES LTD",
  address: "Kigarama, Nyagahinga, Rusororo, Gasabo, Kigali, Rwanda",
  productName: "SELLA",
  merchantBrand: "SELLA",
  founderName: "Hervé Friend Kubana",
  businessEmail: import.meta.env.VITE_BUSINESS_EMAIL || "h.kubana@alustudent.com",
  country: "Rwanda",
  countryCode: "RW",
  supportNote:
    "Merchant registration and KYC must match MTN MoMo / Airtel Money onboarding.",
} as const;
