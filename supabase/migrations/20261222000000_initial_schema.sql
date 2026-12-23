CREATE TABLE IF NOT EXISTS public.pharmacies (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  branch TEXT NOT NULL,
  tin TEXT,
  tmda_permit TEXT,
  address TEXT,
  receipt_footer TEXT,
  pricing_policy JSONB NOT NULL DEFAULT '{"roleMaxDiscountPct":{"Cashier":5,"Pharmacist":15,"Admin":100},"minCartSubtotalForDiscount":0}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.staff_users (
  id TEXT PRIMARY KEY,
  pharmacy_id TEXT NOT NULL REFERENCES public.pharmacies(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('Admin', 'Pharmacist', 'Cashier')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.medicine_catalog (
  id TEXT PRIMARY KEY,
  brand TEXT NOT NULL,
  generic TEXT NOT NULL,
  strength TEXT NOT NULL,
  dosage_form TEXT NOT NULL,
  presentation TEXT NOT NULL,
  category TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'PharmaNtory starter catalogue',
  source_product_id TEXT,
  source_updated_at DATE,
  product_ndc TEXT,
  marketing_category TEXT,
  route TEXT,
  listing_expiration_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.medicine_catalog
  ADD COLUMN IF NOT EXISTS source_product_id TEXT,
  ADD COLUMN IF NOT EXISTS source_updated_at DATE,
  ADD COLUMN IF NOT EXISTS product_ndc TEXT,
  ADD COLUMN IF NOT EXISTS marketing_category TEXT,
  ADD COLUMN IF NOT EXISTS route TEXT,
  ADD COLUMN IF NOT EXISTS listing_expiration_date DATE;

CREATE UNIQUE INDEX IF NOT EXISTS medicine_catalog_source_product_id_idx
  ON public.medicine_catalog (source_product_id)
  WHERE source_product_id IS NOT NULL;

INSERT INTO public.medicine_catalog (id, brand, generic, strength, dosage_form, presentation, category)
VALUES
  ('med-coartem', 'Coartem (ALU)', 'Artemether / Lumefantrine', '20mg / 120mg', 'Tablets', '24 tablets', 'Antimalarials'),
  ('med-amoxil', 'Amoxil', 'Amoxicillin', '500mg', 'Capsules', '10 capsules', 'Antibiotics'),
  ('med-panadol', 'Panadol', 'Paracetamol', '500mg', 'Tablets', '10 tablets', 'Analgesics')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.inventory_batches (
  id TEXT PRIMARY KEY,
  pharmacy_id TEXT NOT NULL REFERENCES public.pharmacies(id) ON DELETE CASCADE,
  medicine_id TEXT REFERENCES public.medicine_catalog(id),
  barcode TEXT,
  brand TEXT NOT NULL,
  generic TEXT NOT NULL,
  dosage TEXT NOT NULL,
  category TEXT NOT NULL,
  batch_number TEXT,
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

ALTER TABLE public.inventory_batches
  ADD COLUMN IF NOT EXISTS medicine_id TEXT REFERENCES public.medicine_catalog(id);

ALTER TABLE public.inventory_batches
  ALTER COLUMN batch_number DROP NOT NULL;

CREATE INDEX IF NOT EXISTS inventory_batches_medicine_id_idx
  ON public.inventory_batches (medicine_id);

CREATE TABLE IF NOT EXISTS public.sales (
  id TEXT PRIMARY KEY,
  pharmacy_id TEXT NOT NULL REFERENCES public.pharmacies(id) ON DELETE CASCADE,
  sale_date DATE NOT NULL,
  customer_name TEXT NOT NULL DEFAULT 'Walk-in Patient',
  payment_method TEXT NOT NULL,
  cashier_name TEXT NOT NULL,
  subtotal_tzs NUMERIC(14, 2) NOT NULL,
  discount_tzs NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_tzs NUMERIC(14, 2) NOT NULL,
  cogs_tzs NUMERIC(14, 2) NOT NULL DEFAULT 0,
  items JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.pharmacies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medicine_catalog ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.pharmacies, public.staff_users,
  public.inventory_batches, public.sales, public.medicine_catalog
  FROM anon, authenticated;
GRANT ALL ON public.pharmacies, public.staff_users,
  public.inventory_batches, public.sales, public.medicine_catalog
  TO service_role;
