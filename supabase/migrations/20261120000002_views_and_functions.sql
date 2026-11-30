-- ==============================================================================
-- A1 Chicken Center — Phase 4 Database Migration: Step 2 Views & Stored Functions
-- Migration: 20261120000002_views_and_functions.sql
-- Description: Public catalog view, security helpers, audit logging, atomic 
--              intraday transitions, owner bootstrap, and Phase 6 analytics RPCs.
-- ==============================================================================

-- 1. Whitelisted, Public-Safe Catalog View (Owned by postgres with security_barrier)
CREATE OR REPLACE VIEW public.public_catalog_items
WITH (security_barrier = true) AS
SELECT 
    p.id AS product_id,
    p.category_id,
    c.name AS category_name,
    p.name AS product_name,
    p.description,
    p.culinary_use,
    p.image_src,
    p.unit_type,
    p.default_weight,
    p.is_catch_weight,
    p.pieces_per_unit,
    -- Strictly whitelist approved customization keys to prevent internal data leakage
    pg_catalog.jsonb_build_object(
        'supportsPieceSize', COALESCE((p.customizations->>'supportsPieceSize')::boolean, false),
        'pieceSizes', COALESCE(p.customizations->'pieceSizes', '[]'::jsonb),
        'supportsSkinOption', COALESCE((p.customizations->>'supportsSkinOption')::boolean, false),
        'skinOptions', COALESCE(p.customizations->'skinOptions', '[]'::jsonb),
        'supportsKeema', COALESCE((p.customizations->>'supportsKeema')::boolean, false),
        'keemaOptions', COALESCE(p.customizations->'keemaOptions', '[]'::jsonb),
        'supportsCleaningStyle', COALESCE((p.customizations->>'supportsCleaningStyle')::boolean, false),
        'cleaningOptions', COALESCE(p.customizations->'cleaningOptions', '[]'::jsonb),
        'customNotesAllowed', COALESCE((p.customizations->>'customNotesAllowed')::boolean, true)
    ) AS customizations,
    p.display_order,
    pr.price_per_unit,
    pr.currency,
    pr.pricing_unit,
    COALESCE(av.status, 'unconfirmed'::public.availability_status_enum) AS availability_status
FROM public.products p
JOIN public.categories c ON p.category_id = c.id
LEFT JOIN public.product_price_history pr 
    ON p.id = pr.product_id 
    AND p.unit_type = pr.pricing_unit 
    AND pr.is_current = true
LEFT JOIN public.product_availability_logs av 
    ON p.id = av.product_id 
    AND av.is_current = true
WHERE p.is_active = true AND c.is_active = true;

ALTER VIEW public.public_catalog_items OWNER TO postgres;

-- 2. Hardened Non-Recursive Active Admin Helper Function
CREATE OR REPLACE FUNCTION public.get_current_admin_role()
RETURNS public.admin_role_enum
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role public.admin_role_enum;
BEGIN
  -- Direct indexed lookup in admin_profiles with NO RLS recursion
  SELECT ap.role INTO v_role
  FROM public.admin_profiles ap
  WHERE ap.id = auth.uid() AND ap.is_active = true;

  RETURN v_role;
END;
$$;

-- 3. Internal-Only Tamper-Proof Audit Logging Procedure
CREATE OR REPLACE FUNCTION public.internal_log_admin_action(
    p_admin_id UUID,
    p_action public.audit_action_enum,
    p_resource_type VARCHAR(50),
    p_resource_id VARCHAR(100),
    p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_log_id UUID;
BEGIN
  INSERT INTO public.admin_audit_logs (
    admin_id, action, resource_type, resource_id, metadata
  ) VALUES (
    p_admin_id, p_action, p_resource_type, p_resource_id,
    pg_catalog.jsonb_strip_nulls(p_metadata)
  ) RETURNING id INTO v_log_id;

  RETURN v_log_id;
END;
$$;

-- 4. Concurrency-Safe Last-Owner Protection Trigger Function
CREATE OR REPLACE FUNCTION public.protect_last_active_owner()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner_count INT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.role = 'owner' AND OLD.is_active = true THEN
      PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('admin_last_owner_lock'));

      SELECT COUNT(*) INTO v_owner_count
      FROM public.admin_profiles
      WHERE role = 'owner' AND is_active = true AND id != OLD.id;

      IF v_owner_count = 0 THEN
        RAISE EXCEPTION 'Operation Aborted: Cannot delete the sole active store owner.';
      END IF;
    END IF;
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.role = 'owner' AND (NEW.role IS DISTINCT FROM 'owner' OR NEW.is_active = false) THEN
      -- Serialize owner checks using advisory lock
      PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('admin_last_owner_lock'));

      SELECT COUNT(*) INTO v_owner_count
      FROM public.admin_profiles
      WHERE role = 'owner' AND is_active = true AND id != OLD.id;

      IF v_owner_count = 0 THEN
        RAISE EXCEPTION 'Operation Aborted: Cannot demote or deactivate the sole active store owner.';
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_last_owner ON public.admin_profiles;
CREATE TRIGGER trg_protect_last_owner
BEFORE UPDATE OR DELETE ON public.admin_profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_last_active_owner();

-- 5. Owner Staff Management Procedure
CREATE OR REPLACE FUNCTION public.admin_manage_staff_profile(
    p_target_id UUID,
    p_new_role public.admin_role_enum,
    p_is_active BOOLEAN,
    p_full_name VARCHAR(100)
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_role public.admin_role_enum;
BEGIN
  -- Strict caller verification (Fails closed on NULL or non-owner)
  v_caller_role := public.get_current_admin_role();
  IF v_caller_role IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'Access Denied: Owner role required.';
  END IF;

  INSERT INTO public.admin_profiles (id, role, full_name, is_active)
  VALUES (p_target_id, p_new_role, p_full_name, p_is_active)
  ON CONFLICT (id) DO UPDATE 
  SET role = p_new_role, is_active = p_is_active, full_name = p_full_name, updated_at = pg_catalog.now();

  PERFORM public.internal_log_admin_action(
    auth.uid(), 'STAFF_ROLE_CHANGE', 'ADMIN_PROFILE', p_target_id::text,
    pg_catalog.jsonb_build_object('role', p_new_role, 'active', p_is_active)
  );

  RETURN pg_catalog.jsonb_build_object('status', 'success', 'target_id', p_target_id);
END;
$$;

-- 6. Modern Secret Key Owner Bootstrap Function
CREATE OR REPLACE FUNCTION public.execute_owner_bootstrap(
    p_user_email TEXT,
    p_bootstrap_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_target_user_id UUID;
  v_email_confirmed TIMESTAMPTZ;
  v_existing_owners INT;
  v_expected_key TEXT;
BEGIN
  -- 1. Reject NULL or empty bootstrap key input
  IF p_bootstrap_key IS NULL OR pg_catalog.btrim(p_bootstrap_key) = '' THEN
    RAISE EXCEPTION 'Bootstrap key cannot be null or empty.';
  END IF;

  -- 2. Reject NULL or empty email input
  IF p_user_email IS NULL OR pg_catalog.btrim(p_user_email) = '' THEN
    RAISE EXCEPTION 'Target user email cannot be null or empty.';
  END IF;

  -- 3. Retrieve expected server-side secret
  v_expected_key := pg_catalog.current_setting('app.settings.bootstrap_secret', true);
  IF v_expected_key IS NULL OR pg_catalog.btrim(v_expected_key) = '' THEN
    RAISE EXCEPTION 'Bootstrap secret is not configured on server.';
  END IF;

  -- 4. NULL-safe comparison of provided key vs expected secret
  IF p_bootstrap_key IS DISTINCT FROM v_expected_key THEN
    RAISE EXCEPTION 'Invalid bootstrap secret key.';
  END IF;

  -- 5. Advisory Lock to serialize bootstrap executions
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('a1_owner_bootstrap_lock'));

  -- 6. Verify no active owner exists
  SELECT COUNT(*) INTO v_existing_owners 
  FROM public.admin_profiles 
  WHERE role = 'owner' AND is_active = true;

  IF v_existing_owners > 0 THEN
    RAISE EXCEPTION 'Bootstrap Aborted: Active owner already initialized.';
  END IF;

  -- 7. Verify user exists in auth.users with verified email
  SELECT id, email_confirmed_at INTO v_target_user_id, v_email_confirmed
  FROM auth.users
  WHERE email = pg_catalog.lower(pg_catalog.btrim(p_user_email));

  IF v_target_user_id IS NULL THEN
    RAISE EXCEPTION 'Bootstrap Aborted: User does not exist in Supabase Auth.';
  END IF;

  IF v_email_confirmed IS NULL THEN
    RAISE EXCEPTION 'Bootstrap Aborted: Target user email is unverified.';
  END IF;

  -- 8. Insert or promote to owner
  INSERT INTO public.admin_profiles (id, role, full_name, is_active)
  VALUES (v_target_user_id, 'owner', 'Primary Store Owner', true)
  ON CONFLICT (id) DO UPDATE 
  SET role = 'owner', is_active = true, updated_at = pg_catalog.now();

  PERFORM public.internal_log_admin_action(
    v_target_user_id, 'STAFF_ROLE_CHANGE', 'ADMIN_PROFILE', v_target_user_id::text,
    pg_catalog.jsonb_build_object('action', 'INITIAL_OWNER_BOOTSTRAP', 'email', p_user_email)
  );

  RETURN pg_catalog.jsonb_build_object('status', 'success', 'owner_id', v_target_user_id);
END;
$$;

-- 7. Atomic Intraday Price Publishing Procedure
CREATE OR REPLACE FUNCTION public.publish_intraday_price(
    p_product_id VARCHAR(80),
    p_pricing_unit public.unit_type_enum,
    p_new_price NUMERIC(8, 2),
    p_currency VARCHAR(3) DEFAULT 'INR',
    p_reason TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_role public.admin_role_enum;
  v_product_unit public.unit_type_enum;
  v_transition_time TIMESTAMPTZ;
  v_old_id UUID;
  v_new_id UUID;
BEGIN
  -- 1. Role verification (Fails closed on NULL or non-admin)
  v_caller_role := public.get_current_admin_role();
  IF v_caller_role IS NULL OR (v_caller_role IS DISTINCT FROM 'owner' AND v_caller_role IS DISTINCT FROM 'staff') THEN
    RAISE EXCEPTION 'Unauthorized: Active administrator status required.';
  END IF;

  -- 2. Concurrency lock on product
  SELECT unit_type INTO v_product_unit 
  FROM public.products 
  WHERE id = p_product_id AND is_active = true 
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product does not exist or is inactive.';
  END IF;

  IF p_pricing_unit != v_product_unit THEN
    RAISE EXCEPTION 'Packaging unit mismatch.';
  END IF;

  -- 3. Monotonic Transition Timestamp
  v_transition_time := pg_catalog.clock_timestamp();

  -- 4. Close existing record
  SELECT id INTO v_old_id 
  FROM public.product_price_history
  WHERE product_id = p_product_id AND pricing_unit = p_pricing_unit AND is_current = true
  FOR UPDATE;

  IF v_old_id IS NOT NULL THEN
    UPDATE public.product_price_history
    SET is_current = false, effective_to = v_transition_time
    WHERE id = v_old_id;
  END IF;

  -- 5. Insert new active rate identifying verified admin actor
  INSERT INTO public.product_price_history (
    product_id, pricing_unit, price_per_unit, currency, reason_for_change,
    effective_from, effective_to, is_current, recorded_by_type, updated_by
  ) VALUES (
    p_product_id, p_pricing_unit, p_new_price, p_currency, p_reason,
    v_transition_time, NULL, true, 'admin', auth.uid()
  ) RETURNING id INTO v_new_id;

  PERFORM public.internal_log_admin_action(
    auth.uid(), 'PRICE_UPDATE', 'PRODUCT_PRICE', p_product_id,
    pg_catalog.jsonb_build_object('price', p_new_price, 'unit', p_pricing_unit)
  );

  RETURN v_new_id;
END;
$$;

-- 8. Atomic Intraday Availability Publishing Procedure
CREATE OR REPLACE FUNCTION public.publish_intraday_availability(
    p_product_id VARCHAR(80),
    p_new_status public.availability_status_enum,
    p_internal_notes TEXT DEFAULT NULL,
    p_reason_code VARCHAR(50) DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_role public.admin_role_enum;
  v_transition_time TIMESTAMPTZ;
  v_old_id UUID;
  v_new_id UUID;
BEGIN
  -- 1. Role verification (Fails closed on NULL or non-admin)
  v_caller_role := public.get_current_admin_role();
  IF v_caller_role IS NULL OR (v_caller_role IS DISTINCT FROM 'owner' AND v_caller_role IS DISTINCT FROM 'staff') THEN
    RAISE EXCEPTION 'Unauthorized: Active administrator status required.';
  END IF;

  PERFORM 1 FROM public.products WHERE id = p_product_id AND is_active = true FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product does not exist or is inactive.';
  END IF;

  v_transition_time := pg_catalog.clock_timestamp();

  SELECT id INTO v_old_id 
  FROM public.product_availability_logs
  WHERE product_id = p_product_id AND is_current = true
  FOR UPDATE;

  IF v_old_id IS NOT NULL THEN
    UPDATE public.product_availability_logs
    SET is_current = false, effective_to = v_transition_time
    WHERE id = v_old_id;
  END IF;

  -- Insert new availability record identifying verified admin actor
  INSERT INTO public.product_availability_logs (
    product_id, status, internal_notes, reason_code,
    effective_from, effective_to, is_current, recorded_by_type, updated_by
  ) VALUES (
    p_product_id, p_new_status, p_internal_notes, p_reason_code,
    v_transition_time, NULL, true, 'admin', auth.uid()
  ) RETURNING id INTO v_new_id;

  PERFORM public.internal_log_admin_action(
    auth.uid(), 'AVAILABILITY_UPDATE', 'PRODUCT_AVAILABILITY', p_product_id,
    pg_catalog.jsonb_build_object('status', p_new_status, 'code', p_reason_code)
  );

  RETURN v_new_id;
END;
$$;

-- 9. History Retrieval Functions (Staff and Owner Only)
CREATE OR REPLACE FUNCTION public.get_price_history(
    p_product_id VARCHAR(80),
    p_limit INT DEFAULT 50
)
RETURNS TABLE (
    price_id UUID,
    pricing_unit public.unit_type_enum,
    price_per_unit NUMERIC(8, 2),
    currency VARCHAR(3),
    reason_for_change TEXT,
    effective_from TIMESTAMPTZ,
    effective_to TIMESTAMPTZ,
    is_current BOOLEAN,
    recorded_by_type public.audit_actor_type_enum,
    updated_by UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_role public.admin_role_enum;
BEGIN
  v_caller_role := public.get_current_admin_role();
  IF v_caller_role IS NULL OR (v_caller_role IS DISTINCT FROM 'owner' AND v_caller_role IS DISTINCT FROM 'staff') THEN
    RAISE EXCEPTION 'Unauthorized.';
  END IF;

  RETURN QUERY
  SELECT h.id, h.pricing_unit, h.price_per_unit, h.currency, h.reason_for_change,
         h.effective_from, h.effective_to, h.is_current, h.recorded_by_type, h.updated_by
  FROM public.product_price_history h
  WHERE h.product_id = p_product_id
  ORDER BY h.effective_from DESC
  LIMIT p_limit;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_availability_history(
    p_product_id VARCHAR(80),
    p_limit INT DEFAULT 50
)
RETURNS TABLE (
    log_id UUID,
    status public.availability_status_enum,
    internal_notes TEXT,
    reason_code VARCHAR(50),
    effective_from TIMESTAMPTZ,
    effective_to TIMESTAMPTZ,
    is_current BOOLEAN,
    recorded_by_type public.audit_actor_type_enum,
    updated_by UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_role public.admin_role_enum;
BEGIN
  v_caller_role := public.get_current_admin_role();
  IF v_caller_role IS NULL OR (v_caller_role IS DISTINCT FROM 'owner' AND v_caller_role IS DISTINCT FROM 'staff') THEN
    RAISE EXCEPTION 'Unauthorized.';
  END IF;

  RETURN QUERY
  SELECT a.id, a.status, a.internal_notes, a.reason_code,
         a.effective_from, a.effective_to, a.is_current, a.recorded_by_type, a.updated_by
  FROM public.product_availability_logs a
  WHERE a.product_id = p_product_id
  ORDER BY a.effective_from DESC
  LIMIT p_limit;
END;
$$;

-- 10. Operational Stock Report (Accessible to Staff and Owner)
CREATE OR REPLACE FUNCTION public.get_staff_operational_report()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_role public.admin_role_enum;
BEGIN
  v_caller_role := public.get_current_admin_role();
  IF v_caller_role IS NULL OR (v_caller_role IS DISTINCT FROM 'owner' AND v_caller_role IS DISTINCT FROM 'staff') THEN
    RAISE EXCEPTION 'Unauthorized.';
  END IF;

  PERFORM public.internal_log_admin_action(auth.uid(), 'OPERATIONAL_REPORT_QUERY', 'ANALYTICS', 'STOCK');

  RETURN pg_catalog.jsonb_build_object(
    'timestamp', pg_catalog.now(),
    'active_products_count', (SELECT COUNT(*) FROM public.products WHERE is_active = true),
    'in_stock_count', (SELECT COUNT(*) FROM public.product_availability_logs WHERE is_current = true AND status = 'available'),
    'unconfirmed_stock_count', (SELECT COUNT(*) FROM public.product_availability_logs WHERE is_current = true AND status = 'unconfirmed'),
    'unavailable_count', (SELECT COUNT(*) FROM public.product_availability_logs WHERE is_current = true AND status = 'unavailable'),
    'pending_prices_count', (SELECT COUNT(*) FROM public.product_price_history WHERE is_current = true AND price_per_unit IS NULL)
  );
END;
$$;

-- 11. Financial Analytics (Strictly Restricted to Owner with Date Validation)
CREATE OR REPLACE FUNCTION public.get_owner_financial_analytics(
    p_start_date DATE,
    p_end_date DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_role public.admin_role_enum;
  v_current_business_date DATE;
  v_procurement NUMERIC(10, 2);
  v_opex NUMERIC(10, 2);
BEGIN
  v_caller_role := public.get_current_admin_role();
  IF v_caller_role IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'Access Denied: Owner role required for commercial financials.';
  END IF;

  -- 1. Explicit NULL Validation
  IF p_start_date IS NULL OR p_end_date IS NULL THEN
    RAISE EXCEPTION 'Invalid date range: start_date and end_date cannot be null.';
  END IF;

  -- 2. Business Timezone (Asia/Kolkata) Current Date Validation
  v_current_business_date := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;

  IF p_start_date > p_end_date THEN
    RAISE EXCEPTION 'Invalid date range: start_date cannot be after end_date.';
  END IF;
  IF p_end_date > v_current_business_date THEN
    RAISE EXCEPTION 'Invalid date range: end_date cannot be in the future (business date: %).', v_current_business_date;
  END IF;
  IF (p_end_date - p_start_date) > 366 THEN
    RAISE EXCEPTION 'Invalid date range: Maximum reporting window is 366 days.';
  END IF;

  PERFORM public.internal_log_admin_action(
    auth.uid(), 'FINANCIAL_ANALYTICS_QUERY', 'FINANCE', 'SUMMARY',
    pg_catalog.jsonb_build_object('start_date', p_start_date, 'end_date', p_end_date)
  );

  SELECT COALESCE(SUM(total_purchase_cost), 0.00) INTO v_procurement
  FROM public.purchase_batches
  WHERE batch_date BETWEEN p_start_date AND p_end_date;

  SELECT COALESCE(SUM(amount), 0.00) INTO v_opex
  FROM public.operating_expenses
  WHERE expense_date BETWEEN p_start_date AND p_end_date;

  RETURN pg_catalog.jsonb_build_object(
    'business_timezone', 'Asia/Kolkata',
    'reporting_window', pg_catalog.jsonb_build_object('start_date', p_start_date, 'end_date', p_end_date),
    'procurement_expenditure_inr', v_procurement,
    'operating_expenses_inr', v_opex,
    'gross_sales_revenue_inr', NULL,
    'cost_of_goods_sold_inr', NULL,
    'gross_profit_inr', NULL,
    'net_profit_inr', NULL,
    'profit_status', 'insufficient_data',
    'audit_note', 'Gross/Net profit calculations require Phase 5 verified sales orders and batch slaughter deduction records.'
  );
END;
$$;
