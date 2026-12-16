/** "card" is a card terminal payment recorded at the till (server migration 20261215100000). */
export type PaymentMethod = "momo" | "cash" | "airtel" | "bank" | "card";
export type DebtStatus = "active" | "paid" | "bad_debt";
export type SalePaymentStatus = "paid" | "credit" | "partial";

export interface Profile {
  id: string;
  phone: string;
  phone_normalized: string;
  display_name: string;
  owner_name?: string | null;
  /** A demo shop: sample data only; can be reset. Set once, never cleared. */
  is_demo?: boolean | null;
  business_name?: string | null;
  email?: string | null;
  email_normalized?: string | null;
  shop_code?: string | null;
  /** Trade vertical. See RWANDAN_BUSINESS_CATEGORIES. */
  business_category?: string | null;
  store_description?: string | null;
  store_logo_url?: string | null;
  store_cover_url?: string | null;
  store_address?: string | null;
  store_tin?: string | null;
  pin_hash: string;
  created_at: string;
  updated_at: string;
}

export interface Client {
  id: string;
  /** Local multi-shop isolation (Dexie). Required for new rows. */
  profile_id?: string;
  name: string;
  phone: string | null;
  phone_normalized: string | null;
  address: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface Debt {
  id: string;
  profile_id?: string;
  client_id: string;
  total_amount: number;
  remaining_balance: number;
  due_date: string | null;
  status: DebtStatus;
  paid_at: string | null;
  notes: string | null;
  /** Basket discount already removed from total_amount. Omitted on older rows. */
  discount_amount?: number;
  /** Cash handed back at checkout. Omitted on older rows. */
  change_given?: number;
  receipt_number?: string | null;
  /** Same checkout attempt must not create a second debt. */
  idempotency_key?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DebtItem {
  id: string;
  profile_id?: string;
  debt_id: string;
  inventory_item_id: string | null;
  item_name: string;
  quantity: number;
  unit_price: number;
  created_at: string;
}

export interface Payment {
  id: string;
  profile_id?: string;
  debt_id: string | null;
  client_id: string;
  amount: number;
  payment_method: PaymentMethod;
  reference_number: string | null;
  notes: string | null;
  /** Replays of the same checkout attempt must not post twice. */
  idempotency_key?: string | null;
  created_at: string;
}

/** Common retail units — shops may also store a free-text unit. */
export type InventoryUnit =
  | "pcs"
  | "box"
  | "litre"
  | "kg"
  | "metre"
  | "roll"
  | "bag"
  | "bottle"
  | "set"
  | "other"
  | string;

export type BarcodeFormat =
  | "ean_13"
  | "ean_8"
  | "upc_a"
  | "upc_e"
  | "code_128"
  | "code_39"
  | "itf"
  | "qr_code"
  | "manual";

export type StockReason = "receive" | "count" | "damage" | "return" | "correction";

/** One line of a product's stock history (append-only). */
export interface InventoryMovement {
  id: string;
  item_id: string | null;
  item_name: string;
  reason: StockReason;
  delta: number;
  qty_before: number;
  qty_after: number;
  unit_cost: number | null;
  note: string | null;
  created_at: string;
  /** True while it waits in the offline queue. */
  pending?: boolean;
}

export type StockAdjustInput = {
  item_id: string;
  /** "add": change by quantity (negative for damage). "set": the counted total. */
  mode: "add" | "set";
  quantity: number;
  reason: StockReason;
  unit_cost?: number | null;
  note?: string | null;
  /** Idempotency key; the same key never moves stock twice. */
  client_ref: string;
};

export type StockAdjustResult = {
  item_id: string;
  quantity: number;
  delta: number;
  /** Saved on this device; sent when the connection is back. */
  queued: boolean;
};

export interface InventoryItem {
  id: string;
  profile_id?: string;
  item_name: string;
  quantity: number;
  selling_price: number;
  cost_price: number;
  date_bought: string;
  notes: string | null;
  category?: string | null;
  image_url?: string | null;
  sku?: string | null;
  barcode?: string | null;
  /** How the barcode was captured: ean_13, code_128, qr_code … or "manual". */
  barcode_format?: BarcodeFormat | null;
  unit?: InventoryUnit | null;
  brand?: string | null;
  supplier?: string | null;
  min_quantity?: number | null;
  variant_label?: string | null;
  min_order_qty?: number | null;
  description?: string | null;
  variations?: string | null;
  specifications?: string | null;
  warranty?: string | null;
  dimensions?: string | null;
  weight?: string | null;
  material?: string | null;
  is_available?: boolean | null;
  /** RRA EBM: tax type A (exempt), B (18%), C, D. */
  rra_tax_type?: "A" | "B" | "C" | "D" | null;
  /** RRA EBM: 1 raw material, 2 finished product, 3 service (no stock). */
  rra_product_type?: "1" | "2" | "3" | null;
  /** RRA item classification code (10 digits, from the VSDC list). */
  rra_item_class_code?: string | null;
  /** Assigned when the product is registered with RRA. Read-only for the app. */
  rra_item_code?: string | null;
  rra_registered_at?: string | null;
  created_at: string;
  updated_at: string;
}

export type InventoryWriteInput = {
  item_name: string;
  quantity: number;
  selling_price: number;
  cost_price: number;
  category?: string | null;
  notes?: string | null;
  sku?: string | null;
  barcode?: string | null;
  barcode_format?: BarcodeFormat | null;
  unit?: InventoryUnit | null;
  brand?: string | null;
  supplier?: string | null;
  min_quantity?: number | null;
  variant_label?: string | null;
  min_order_qty?: number | null;
  description?: string | null;
  image_url?: string | null;
  date_bought?: string | null;
  variations?: string | null;
  specifications?: string | null;
  warranty?: string | null;
  dimensions?: string | null;
  weight?: string | null;
  material?: string | null;
  is_available?: boolean | null;
  rra_tax_type?: "A" | "B" | "C" | "D" | null;
  rra_product_type?: "1" | "2" | "3" | null;
  rra_item_class_code?: string | null;
};

export type InventoryUpdatePatch = Partial<
  Pick<
    InventoryItem,
    | "item_name"
    | "quantity"
    | "selling_price"
    | "cost_price"
    | "category"
    | "notes"
    | "sku"
    | "barcode"
    | "barcode_format"
    | "unit"
    | "brand"
    | "supplier"
    | "min_quantity"
    | "variant_label"
    | "min_order_qty"
    | "description"
    | "image_url"
    | "variations"
    | "specifications"
    | "warranty"
    | "dimensions"
    | "weight"
    | "material"
    | "is_available"
    | "rra_tax_type"
    | "rra_product_type"
    | "rra_item_class_code"
  >
>;

export interface Sale {
  id: string;
  profile_id?: string;
  shop_id?: string;
  cashier_user_id?: string | null;
  cashier_name?: string | null;
  client_id: string | null;
  item_name: string;
  quantity: number;
  cost_price: number;
  sale_price: number;
  inventory_item_id: string | null;
  payment_method: PaymentMethod | null;
  payment_status: SalePaymentStatus;
  debt_id: string | null;
  created_at: string;
}

export type SalePaymentSlice = {
  method: PaymentMethod;
  amount: number;
  referenceNumber?: string | null;
};

export type CreateSaleOrderInput = {
  clientName?: string;
  phone?: string;
  dueDate?: string;
  /** @deprecated prefer `payments` slices; true = treat as fully paid with paymentMethod */
  paidNow?: boolean;
  /** Gross merchandise total before discount */
  amount: number;
  discountAmount?: number;
  paymentMethod?: PaymentMethod;
  referenceNumber?: string | null;
  /** Split / partial payments at checkout (sum may be < amount) */
  payments?: SalePaymentSlice[];
  changeGiven?: number;
  /** When the sale happened. Defaults to now. Future timestamps are rejected. */
  soldAt?: string | null;
  cashierUserId?: string | null;
  cashierName?: string | null;
  shopId?: string | null;
  /** Stable across retries of this checkout, including offline replay. */
  idempotencyKey?: string | null;
  /**
   * Invoice number chosen by the till (`S-YYMMDD-TAG-0001`). Kept when it is
   * free for this shop, so the cloud record and the printed receipt match.
   */
  receiptNumber?: string | null;
  items: Array<{
    /** Null only for a custom-amount line (`custom: true`): no stock moves. */
    inventory_item_id: string | null;
    item_name: string;
    quantity: number;
    unit_price: number;
    custom?: boolean;
  }>;
};

export type CreateSaleOrderResult = {
  debt: Debt;
  sales: Sale[];
  payments: Payment[];
  /** @deprecated first payment or null */
  payment: Payment | null;
  paid: number;
  remaining: number;
  changeDue: number;
  /** Cash the customer handed over, including change. */
  cashTendered?: number;
  receiptNumber: string;
  /** True when saved to durable outbox — not yet confirmed by server */
  queuedOffline?: boolean;
  outboxId?: string;
};

export interface SaleRefund {
  id: string;
  debt_id: string;
  amount: number;
  reason: string | null;
  payment_method: PaymentMethod;
  restock: boolean;
  created_at: string;
}

export interface AppSetting {
  id: string;
  profile_id?: string;
  setting_key: string;
  setting_value: string;
  created_at: string;
}

export interface SessionRecord {
  id: string;
  profile_id: string;
  created_at: string;
}

export type StaffRole = "cashier" | "manager";
export type StaffStatus = "active" | "deactivated";

export interface ShopStaff {
  id: string;
  profile_id: string;
  owner_id?: string;
  shop_code: string;
  name: string;
  phone: string;
  phone_normalized: string;
  role: StaffRole;
  status: StaffStatus;
  pin_hash?: string;
  salt?: string;
  last_active_at: string | null;
  session_revoked_at?: string | null;
  total_sales_count?: number;
  total_sales_volume?: number;
  created_at: string;
  updated_at: string;
}

export type MarketplaceOrderStatus =
  | "pending"
  | "confirmed"
  | "preparing"
  | "ready"
  | "completed"
  | "cancelled";

export type MarketplacePaymentStatus = "pending" | "paid" | "failed" | "refunded";
export type MarketplaceDeliveryType = "pickup" | "delivery";

export interface MarketplaceOrder {
  id: string;
  profile_id?: string;
  shop_id?: string;
  shop_code?: string;
  shop_name?: string;
  order_number: string;
  customer_name: string;
  customer_phone: string;
  customer_email?: string | null;
  delivery_type: MarketplaceDeliveryType;
  delivery_address?: string | null;
  status: MarketplaceOrderStatus;
  payment_status: MarketplacePaymentStatus;
  payment_method: PaymentMethod;
  payment_reference?: string | null;
  total_amount: number;
  notes?: string | null;
  items?: MarketplaceOrderItem[];
  created_at: string;
  updated_at: string;
}

export interface MarketplaceOrderItem {
  id: string;
  order_id: string;
  profile_id?: string;
  inventory_item_id?: string | null;
  item_name: string;
  quantity: number;
  unit_price: number;
  total_price: number;
  selected_variation?: string | null;
  created_at: string;
}
