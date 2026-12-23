CREATE TABLE IF NOT EXISTS public.pharmacy_memberships (
  pharmacy_id TEXT NOT NULL REFERENCES public.pharmacies(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('Admin', 'Pharmacist', 'Cashier')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (pharmacy_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.staff_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  pharmacy_id TEXT NOT NULL REFERENCES public.pharmacies(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('Admin', 'Pharmacist', 'Cashier')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.workspace_snapshots (
  pharmacy_id TEXT PRIMARY KEY REFERENCES public.pharmacies(id) ON DELETE CASCADE,
  payload JSONB NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  revision BIGINT NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_by UUID NOT NULL REFERENCES auth.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION public.is_pharmacy_member(target_pharmacy_id TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.pharmacy_memberships membership
    WHERE membership.pharmacy_id = target_pharmacy_id
      AND membership.user_id = (SELECT auth.uid())
      AND membership.active
  );
$$;

REVOKE ALL ON FUNCTION public.is_pharmacy_member(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_pharmacy_member(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.provision_pharmacy_for_auth_user()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  metadata JSONB := NEW.raw_user_meta_data;
  pharmacy_id TEXT := gen_random_uuid()::TEXT;
  pharmacy_name TEXT := NULLIF(trim(metadata ->> 'pharmacy_name'), '');
  admin_name TEXT := NULLIF(trim(metadata ->> 'admin_name'), '');
  workspace JSONB := metadata -> 'initial_workspace';
BEGIN
  IF pharmacy_name IS NULL OR admin_name IS NULL THEN
    RAISE EXCEPTION 'Pharmacy name and administrator name are required';
  END IF;
  IF workspace IS NULL OR jsonb_typeof(workspace) <> 'object' THEN
    RAISE EXCEPTION 'A valid initial pharmacy workspace is required';
  END IF;
  IF jsonb_typeof(workspace -> 'settings') IS DISTINCT FROM 'object'
    OR jsonb_typeof(workspace -> 'inventory') IS DISTINCT FROM 'array'
    OR jsonb_typeof(workspace -> 'salesHistory') IS DISTINCT FROM 'array'
    OR jsonb_typeof(workspace -> 'receiveHistory') IS DISTINCT FROM 'array'
    OR jsonb_typeof(workspace -> 'stockTakeHistory') IS DISTINCT FROM 'array'
    OR jsonb_typeof(workspace -> 'expenses') IS DISTINCT FROM 'array'
    OR jsonb_typeof(workspace -> 'transferHistory') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Initial workspace data is incomplete';
  END IF;
  IF workspace ->> 'schemaVersion' IS DISTINCT FROM '1' THEN
    RAISE EXCEPTION 'Unsupported initial workspace version';
  END IF;

  INSERT INTO public.pharmacies (
    id, code, name, branch, tin, tmda_permit, address
  ) VALUES (
    pharmacy_id,
    'PH-' || upper(substr(replace(pharmacy_id, '-', ''), 1, 10)),
    pharmacy_name,
    COALESCE(NULLIF(trim(metadata ->> 'branch'), ''), 'Dar es Salaam'),
    NULLIF(trim(metadata ->> 'tin'), ''),
    NULLIF(trim(metadata ->> 'tmda_permit'), ''),
    NULLIF(trim(metadata ->> 'branch'), '')
  );

  INSERT INTO public.pharmacy_memberships (pharmacy_id, user_id, role)
  VALUES (pharmacy_id, NEW.id, 'Admin');

  INSERT INTO public.staff_profiles (id, pharmacy_id, full_name, role)
  VALUES (NEW.id, pharmacy_id, admin_name, 'Admin');

  INSERT INTO public.workspace_snapshots (pharmacy_id, payload, updated_by)
  VALUES (
    pharmacy_id,
    (workspace - 'users') || jsonb_build_object(
      'pharmacyId', pharmacy_id,
      'settings', COALESCE(workspace -> 'settings', '{}'::JSONB)
        || jsonb_build_object('name', pharmacy_name)
    ),
    NEW.id
  );

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.provision_pharmacy_for_auth_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created_provision_pharmacy ON auth.users;
CREATE TRIGGER on_auth_user_created_provision_pharmacy
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.provision_pharmacy_for_auth_user();

CREATE OR REPLACE FUNCTION public.save_workspace_snapshot(
  target_pharmacy_id TEXT,
  expected_revision BIGINT,
  new_payload JSONB
)
RETURNS BIGINT
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_revision BIGINT;
  next_revision BIGINT;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(new_payload) IS DISTINCT FROM 'object'
    OR octet_length(new_payload::TEXT) > 5242880 THEN
    RAISE EXCEPTION 'Workspace data is invalid or exceeds the 5 MB limit';
  END IF;
  IF jsonb_typeof(new_payload -> 'settings') IS DISTINCT FROM 'object'
    OR jsonb_typeof(new_payload -> 'inventory') IS DISTINCT FROM 'array'
    OR jsonb_typeof(new_payload -> 'salesHistory') IS DISTINCT FROM 'array'
    OR jsonb_typeof(new_payload -> 'receiveHistory') IS DISTINCT FROM 'array'
    OR jsonb_typeof(new_payload -> 'stockTakeHistory') IS DISTINCT FROM 'array'
    OR jsonb_typeof(new_payload -> 'expenses') IS DISTINCT FROM 'array'
    OR jsonb_typeof(new_payload -> 'transferHistory') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Workspace data is incomplete';
  END IF;
  IF new_payload ->> 'schemaVersion' IS DISTINCT FROM '1' THEN
    RAISE EXCEPTION 'Unsupported workspace version';
  END IF;
  IF NOT public.is_pharmacy_member(target_pharmacy_id) THEN
    RAISE EXCEPTION 'Pharmacy access denied' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.pharmacy_memberships membership
    WHERE membership.pharmacy_id = target_pharmacy_id
      AND membership.user_id = (SELECT auth.uid())
      AND membership.active
      AND membership.role = 'Admin'
  ) THEN
    RAISE EXCEPTION 'Pharmacy administrator access is required'
      USING ERRCODE = '42501';
  END IF;

  SELECT revision INTO current_revision
  FROM public.workspace_snapshots
  WHERE pharmacy_id = target_pharmacy_id
  FOR UPDATE;

  IF current_revision IS NULL
    OR expected_revision IS NULL
    OR current_revision <> expected_revision THEN
    RAISE EXCEPTION 'Workspace changed elsewhere; reload before saving'
      USING ERRCODE = '40001';
  END IF;

  next_revision := current_revision + 1;
  UPDATE public.workspace_snapshots
  SET payload = new_payload - 'users',
      revision = next_revision,
      updated_by = (SELECT auth.uid()),
      updated_at = NOW()
  WHERE pharmacy_id = target_pharmacy_id;

  RETURN next_revision;
END;
$$;

REVOKE ALL ON FUNCTION public.save_workspace_snapshot(TEXT, BIGINT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_workspace_snapshot(TEXT, BIGINT, JSONB) TO authenticated;

ALTER TABLE public.pharmacies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pharmacy_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medicine_catalog ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pharmacies_member_read ON public.pharmacies;
CREATE POLICY pharmacies_member_read ON public.pharmacies
  FOR SELECT TO authenticated
  USING (public.is_pharmacy_member(id));

DROP POLICY IF EXISTS pharmacies_tenant_guard ON public.pharmacies;
CREATE POLICY pharmacies_tenant_guard ON public.pharmacies
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.is_pharmacy_member(id))
  WITH CHECK (public.is_pharmacy_member(id));

DROP POLICY IF EXISTS staff_users_deny_client_access ON public.staff_users;
CREATE POLICY staff_users_deny_client_access ON public.staff_users
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (FALSE)
  WITH CHECK (FALSE);

DROP POLICY IF EXISTS pharmacy_memberships_own_read ON public.pharmacy_memberships;
CREATE POLICY pharmacy_memberships_own_read ON public.pharmacy_memberships
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS staff_profiles_own_read ON public.staff_profiles;
CREATE POLICY staff_profiles_own_read ON public.staff_profiles
  FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS workspace_snapshots_member_read ON public.workspace_snapshots;
CREATE POLICY workspace_snapshots_member_read ON public.workspace_snapshots
  FOR SELECT TO authenticated
  USING (public.is_pharmacy_member(pharmacy_id));

DROP POLICY IF EXISTS inventory_batches_tenant_guard ON public.inventory_batches;
CREATE POLICY inventory_batches_tenant_guard ON public.inventory_batches
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.is_pharmacy_member(pharmacy_id))
  WITH CHECK (public.is_pharmacy_member(pharmacy_id));

DROP POLICY IF EXISTS inventory_batches_member_read ON public.inventory_batches;
CREATE POLICY inventory_batches_member_read ON public.inventory_batches
  FOR SELECT TO authenticated
  USING (public.is_pharmacy_member(pharmacy_id));

DROP POLICY IF EXISTS sales_tenant_guard ON public.sales;
CREATE POLICY sales_tenant_guard ON public.sales
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.is_pharmacy_member(pharmacy_id))
  WITH CHECK (public.is_pharmacy_member(pharmacy_id));

DROP POLICY IF EXISTS sales_member_read ON public.sales;
CREATE POLICY sales_member_read ON public.sales
  FOR SELECT TO authenticated
  USING (public.is_pharmacy_member(pharmacy_id));

REVOKE ALL ON public.pharmacies, public.staff_users, public.inventory_batches,
  public.sales, public.pharmacy_memberships, public.staff_profiles,
  public.workspace_snapshots FROM anon, authenticated;
GRANT SELECT ON public.pharmacies, public.pharmacy_memberships,
  public.staff_profiles, public.workspace_snapshots,
  public.inventory_batches, public.sales TO authenticated;
GRANT SELECT ON public.medicine_catalog TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;

DROP POLICY IF EXISTS medicine_catalog_read_access ON public.medicine_catalog;
CREATE POLICY medicine_catalog_read_access ON public.medicine_catalog
  FOR SELECT TO anon, authenticated
  USING (TRUE);
