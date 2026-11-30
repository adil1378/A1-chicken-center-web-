-- ==============================================================================
-- A1 Chicken Center — Phase 4 Database Migration: Step 3 Permissions & RLS
-- Migration: 20261120000003_grants_and_rls.sql
-- Description: Explicit PostgreSQL grants, revokes, execution privileges, 
--              and non-recursive row-level security policies.
-- ==============================================================================

-- 1. Schema Usage Grants
GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- 2. Base Table Privilege Revocations (Zero default direct access)
REVOKE ALL ON TABLE public.categories FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.products FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.admin_profiles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.product_price_history FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.product_availability_logs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.purchase_batches FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.operating_expenses FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.admin_audit_logs FROM PUBLIC, anon, authenticated;

-- 3. Public Catalog View Grants (Public & Customer access strictly via this view)
GRANT SELECT ON public.public_catalog_items TO anon, authenticated;

-- 4. Base Table Grants for authenticated Role (RLS filters normal customers vs. admins)
GRANT SELECT ON TABLE public.categories TO authenticated;
GRANT INSERT, UPDATE ON TABLE public.categories TO authenticated;

GRANT SELECT ON TABLE public.products TO authenticated;
GRANT INSERT, UPDATE ON TABLE public.products TO authenticated;

GRANT SELECT ON TABLE public.admin_profiles TO authenticated;
-- Column-level grant: Staff can update only full_name; role/is_active cannot be modified directly
GRANT UPDATE (full_name) ON TABLE public.admin_profiles TO authenticated;

GRANT SELECT ON TABLE public.purchase_batches TO authenticated;
GRANT INSERT, UPDATE ON TABLE public.purchase_batches TO authenticated;

GRANT SELECT ON TABLE public.operating_expenses TO authenticated;
GRANT INSERT, UPDATE ON TABLE public.operating_expenses TO authenticated;

GRANT SELECT ON TABLE public.admin_audit_logs TO authenticated;

GRANT SELECT ON TABLE public.product_price_history TO authenticated;
GRANT SELECT ON TABLE public.product_availability_logs TO authenticated;

-- Direct DELETE is completely REVOKED on all tables for all network roles
-- Direct mutations on product_price_history and product_availability_logs are REVOKED (RPC only)

-- 5. Stored Function Execution Privileges
REVOKE ALL ON FUNCTION public.get_current_admin_role FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_current_admin_role TO authenticated;

REVOKE ALL ON FUNCTION public.admin_manage_staff_profile FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_manage_staff_profile TO authenticated;

REVOKE ALL ON FUNCTION public.publish_intraday_price FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.publish_intraday_price TO authenticated;

REVOKE ALL ON FUNCTION public.publish_intraday_availability FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.publish_intraday_availability TO authenticated;

REVOKE ALL ON FUNCTION public.get_price_history FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_price_history TO authenticated;

REVOKE ALL ON FUNCTION public.get_availability_history FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_availability_history TO authenticated;

REVOKE ALL ON FUNCTION public.get_staff_operational_report FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_staff_operational_report TO authenticated;

REVOKE ALL ON FUNCTION public.get_owner_financial_analytics FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_owner_financial_analytics TO authenticated;

-- Owner bootstrap is restricted strictly to service_role (invoked via Secret API Key)
REVOKE ALL ON FUNCTION public.execute_owner_bootstrap(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.execute_owner_bootstrap(TEXT, TEXT) TO service_role;

-- 6. Row-Level Security Policies

-- Categories
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "categories_select_policy" ON public.categories
    FOR SELECT TO authenticated
    USING (public.get_current_admin_role() IS NOT NULL);

CREATE POLICY "categories_insert_owner" ON public.categories
    FOR INSERT TO authenticated
    WITH CHECK (public.get_current_admin_role() = 'owner');

CREATE POLICY "categories_update_owner" ON public.categories
    FOR UPDATE TO authenticated
    USING (public.get_current_admin_role() = 'owner')
    WITH CHECK (public.get_current_admin_role() = 'owner');

-- Products
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

CREATE POLICY "products_select_policy" ON public.products
    FOR SELECT TO authenticated
    USING (public.get_current_admin_role() IS NOT NULL);

CREATE POLICY "products_insert_owner" ON public.products
    FOR INSERT TO authenticated
    WITH CHECK (public.get_current_admin_role() = 'owner');

CREATE POLICY "products_update_owner" ON public.products
    FOR UPDATE TO authenticated
    USING (public.get_current_admin_role() = 'owner')
    WITH CHECK (public.get_current_admin_role() = 'owner');

-- Admin Profiles (Non-recursive)
ALTER TABLE public.admin_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin_profiles_select" ON public.admin_profiles
    FOR SELECT TO authenticated
    USING (
        id = auth.uid() OR public.get_current_admin_role() = 'owner'
    );

CREATE POLICY "admin_profiles_staff_update_own_name" ON public.admin_profiles
    FOR UPDATE TO authenticated
    USING (id = auth.uid() AND public.get_current_admin_role() = 'staff')
    WITH CHECK (id = auth.uid());

CREATE POLICY "admin_profiles_owner_update" ON public.admin_profiles
    FOR UPDATE TO authenticated
    USING (public.get_current_admin_role() = 'owner')
    WITH CHECK (public.get_current_admin_role() = 'owner');

-- Purchase Batches (Owner Only)
ALTER TABLE public.purchase_batches ENABLE ROW LEVEL SECURITY;

CREATE POLICY "purchase_batches_select_owner" ON public.purchase_batches
    FOR SELECT TO authenticated
    USING (public.get_current_admin_role() = 'owner');

CREATE POLICY "purchase_batches_insert_owner" ON public.purchase_batches
    FOR INSERT TO authenticated
    WITH CHECK (public.get_current_admin_role() = 'owner');

CREATE POLICY "purchase_batches_update_owner" ON public.purchase_batches
    FOR UPDATE TO authenticated
    USING (public.get_current_admin_role() = 'owner')
    WITH CHECK (public.get_current_admin_role() = 'owner');

-- Operating Expenses (Owner Only)
ALTER TABLE public.operating_expenses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "operating_expenses_select_owner" ON public.operating_expenses
    FOR SELECT TO authenticated
    USING (public.get_current_admin_role() = 'owner');

CREATE POLICY "operating_expenses_insert_owner" ON public.operating_expenses
    FOR INSERT TO authenticated
    WITH CHECK (public.get_current_admin_role() = 'owner');

CREATE POLICY "operating_expenses_update_owner" ON public.operating_expenses
    FOR UPDATE TO authenticated
    USING (public.get_current_admin_role() = 'owner')
    WITH CHECK (public.get_current_admin_role() = 'owner');

-- Admin Audit Logs (Owner View Only; Direct Insert Denied)
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "audit_logs_select_owner" ON public.admin_audit_logs
    FOR SELECT TO authenticated
    USING (public.get_current_admin_role() = 'owner');

-- Product Price History & Product Availability Logs (Admin Read-Only)
ALTER TABLE public.product_price_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_availability_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "price_history_select_admin" ON public.product_price_history
    FOR SELECT TO authenticated
    USING (public.get_current_admin_role() IS NOT NULL);

CREATE POLICY "availability_logs_select_admin" ON public.product_availability_logs
    FOR SELECT TO authenticated
    USING (public.get_current_admin_role() IS NOT NULL);
