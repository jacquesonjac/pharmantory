CREATE TABLE IF NOT EXISTS pharmacies (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  branch TEXT NOT NULL,
  tin TEXT,
  tmda_permit TEXT,
  address TEXT,
  receipt_footer TEXT,
  pricing_policy JSONB NOT NULL DEFAULT '{"roleMaxDiscountPct":{"Cashier":5,"Pharmacist":15,"Admin":100},"minCartSubtotalForDiscount":0}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS staff_users (
  id TEXT PRIMARY KEY,
  pharmacy_id TEXT NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('Admin', 'Pharmacist', 'Cashier')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory_batches (
  id TEXT PRIMARY KEY,
  pharmacy_id TEXT NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  barcode TEXT,
  brand TEXT NOT NULL,
  generic TEXT NOT NULL,
  dosage TEXT NOT NULL,
  category TEXT NOT NULL,
  batch_number TEXT NOT NULL,
  expiry_date DATE NOT NULL,
  qty INTEGER NOT NULL DEFAULT 0 CHECK (qty >= 0),
  reorder_level INTEGER NOT NULL DEFAULT 10,
  cost_tzs NUMERIC(14, 2) NOT NULL DEFAULT 0,
  min_price_tzs NUMERIC(14, 2) NOT NULL DEFAULT 0,
  price_tzs NUMERIC(14, 2) NOT NULL DEFAULT 0,
  max_discount_pct NUMERIC(5, 2) NOT NULL DEFAULT 15,
  storage_condition TEXT NOT NULL DEFAULT 'Room Temp',
  supplier TEXT,
  recalled BOOLEAN NOT NULL DEFAULT FALSE,
  recall_reason TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sales (
  id TEXT PRIMARY KEY,
  pharmacy_id TEXT NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  sale_date DATE NOT NULL,
  customer_name TEXT NOT NULL DEFAULT 'Walk-in Patient',
  payment_method TEXT NOT NULL,
  cashier_name TEXT NOT NULL,
  subtotal_tzs NUMERIC(14, 2) NOT NULL,
  discount_tzs NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_tzs NUMERIC(14, 2) NOT NULL,
  cogs_tzs NUMERIC(14, 2) NOT NULL DEFAULT 0,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
