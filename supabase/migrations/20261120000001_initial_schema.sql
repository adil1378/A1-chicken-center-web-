-- ==============================================================================
-- A1 Chicken Center — Phase 4 Database Migration: Step 1 Initial Schema
-- Migration: 20261120000001_initial_schema.sql
-- Description: Core extensions, domain enums, tables, packaging constraints, 
--              and SCD Type-2 GiST exclusion constraints.
-- ==============================================================================

-- 1. Enable btree_gist extension in extensions schema
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;

SET search_path = public, extensions;

-- 2. Domain Enums
CREATE TYPE public.unit_type_enum AS ENUM ('kg', 'pack', 'tray', 'piece');
CREATE TYPE public.availability_status_enum AS ENUM ('available', 'unconfirmed', 'unavailable');
CREATE TYPE public.admin_role_enum AS ENUM ('owner', 'staff');
CREATE TYPE public.audit_actor_type_enum AS ENUM ('system', 'admin');
CREATE TYPE public.expense_category_enum AS ENUM (
    'ice', 'electricity', 'labor', 'packaging', 'transport', 'rent', 'equipment_maintenance', 'miscellaneous'
);
CREATE TYPE public.audit_action_enum AS ENUM (
    'PRICE_UPDATE', 'AVAILABILITY_UPDATE', 'PRODUCT_UPDATE', 'CATEGORY_UPDATE',
    'STAFF_PROFILE_UPDATE', 'STAFF_ROLE_CHANGE', 'FINANCIAL_ANALYTICS_QUERY', 'OPERATIONAL_REPORT_QUERY'
);

-- 3. Controlled updated_at Trigger Function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = pg_catalog.now();
  RETURN NEW;
END;
$$;

-- 4. Categories Table
CREATE TABLE public.categories (
    id VARCHAR(50) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    tagline TEXT NOT NULL,
    icon_name VARCHAR(50) NOT NULL DEFAULT 'Grid',
    display_order INT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX idx_categories_active_order ON public.categories (is_active, display_order);

CREATE TRIGGER trg_categories_updated_at
BEFORE UPDATE ON public.categories
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Products Table (Packaging & Physical Constraints Enforced)
CREATE TABLE public.products (
    id VARCHAR(80) PRIMARY KEY,
    category_id VARCHAR(50) NOT NULL REFERENCES public.categories(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    name VARCHAR(150) NOT NULL,
    description TEXT NOT NULL,
    culinary_use TEXT NOT NULL,
    image_src TEXT,
    unit_type public.unit_type_enum NOT NULL DEFAULT 'kg',
    default_weight NUMERIC(6, 2),
    is_catch_weight BOOLEAN NOT NULL DEFAULT true,
    pieces_per_unit INT,
    min_order_weight NUMERIC(6, 2),
    max_order_weight NUMERIC(6, 2),
    customizations JSONB NOT NULL DEFAULT '{}'::jsonb,
    display_order INT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),

    -- Packaging Constraint: Catch-weight cuts must be kg; fixed packages must be pack/tray/piece
    CONSTRAINT chk_catch_weight_unit CHECK (
        (is_catch_weight = true AND unit_type = 'kg') OR 
        (is_catch_weight = false AND unit_type IN ('pack', 'tray', 'piece'))
    ),
    -- Packaging Constraint: default_weight required only for kg
    CONSTRAINT chk_default_weight CHECK (
        (unit_type = 'kg' AND default_weight IS NOT NULL AND default_weight > 0) OR 
        (unit_type != 'kg' AND default_weight IS NULL)
    ),
    -- Packaging Constraint: pieces_per_unit must be positive if supplied
    CONSTRAINT chk_pieces_per_unit CHECK (
        pieces_per_unit IS NULL OR pieces_per_unit > 0
    ),
    -- Packaging Constraint: order weight boundaries
    CONSTRAINT chk_order_weights CHECK (
        (min_order_weight IS NULL OR min_order_weight > 0) AND 
        (max_order_weight IS NULL OR (min_order_weight IS NOT NULL AND max_order_weight >= min_order_weight))
    )
);

CREATE INDEX idx_products_category ON public.products (category_id, is_active, display_order);

CREATE TRIGGER trg_products_updated_at
BEFORE UPDATE ON public.products
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. Admin Profiles Table (Linked to auth.users)
CREATE TABLE public.admin_profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
    role public.admin_role_enum NOT NULL DEFAULT 'staff',
    full_name VARCHAR(100) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE TRIGGER trg_admin_profiles_updated_at
BEFORE UPDATE ON public.admin_profiles
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. Product Price History (SCD Type-2 with GiST No-Overlap Exclusion Constraint)
CREATE TABLE public.product_price_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id VARCHAR(80) NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
    pricing_unit public.unit_type_enum NOT NULL,
    price_per_unit NUMERIC(8, 2) CHECK (price_per_unit IS NULL OR price_per_unit >= 0),
    currency VARCHAR(3) NOT NULL DEFAULT 'INR',
    reason_for_change TEXT,
    effective_from TIMESTAMPTZ NOT NULL,
    effective_to TIMESTAMPTZ,
    is_current BOOLEAN NOT NULL DEFAULT true,
    recorded_by_type public.audit_actor_type_enum NOT NULL DEFAULT 'admin',
    updated_by UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),

    -- Interval validity check
    CONSTRAINT chk_price_interval CHECK (effective_to IS NULL OR effective_to > effective_from),
    -- Consistency between current marker and effective_to
    CONSTRAINT chk_price_is_current_consistency CHECK (
        (is_current = true AND effective_to IS NULL) OR 
        (is_current = false AND effective_to IS NOT NULL)
    ),
    -- Actor identity consistency: System-seeded records have NULL updated_by; Admin updates require non-null updated_by
    CONSTRAINT chk_price_actor_identity CHECK (
        (recorded_by_type = 'system' AND updated_by IS NULL) OR
        (recorded_by_type = 'admin' AND updated_by IS NOT NULL)
    ),
    -- GiST Exclusion: Mathematically prevents overlapping active/historical intervals
    CONSTRAINT ex_no_overlapping_prices EXCLUDE USING gist (
        product_id WITH =,
        pricing_unit WITH =,
        pg_catalog.tstzrange(effective_from, COALESCE(effective_to, 'infinity'::timestamptz)) WITH &&
    )
);

CREATE UNIQUE INDEX uq_current_product_price 
ON public.product_price_history (product_id, pricing_unit) 
WHERE (is_current = true);

CREATE INDEX idx_price_history_chronological 
ON public.product_price_history (product_id, pricing_unit, effective_from DESC);

-- 8. Product Availability Logs (SCD Type-2 with GiST No-Overlap Exclusion Constraint)
CREATE TABLE public.product_availability_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id VARCHAR(80) NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
    status public.availability_status_enum NOT NULL DEFAULT 'unconfirmed',
    internal_notes TEXT,
    reason_code VARCHAR(50),
    effective_from TIMESTAMPTZ NOT NULL,
    effective_to TIMESTAMPTZ,
    is_current BOOLEAN NOT NULL DEFAULT true,
    recorded_by_type public.audit_actor_type_enum NOT NULL DEFAULT 'admin',
    updated_by UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),

    CONSTRAINT chk_avail_interval CHECK (effective_to IS NULL OR effective_to > effective_from),
    CONSTRAINT chk_avail_is_current_consistency CHECK (
        (is_current = true AND effective_to IS NULL) OR 
        (is_current = false AND effective_to IS NOT NULL)
    ),
    -- Actor identity consistency: System-seeded records have NULL updated_by; Admin updates require non-null updated_by
    CONSTRAINT chk_avail_actor_identity CHECK (
        (recorded_by_type = 'system' AND updated_by IS NULL) OR
        (recorded_by_type = 'admin' AND updated_by IS NOT NULL)
    ),
    CONSTRAINT ex_no_overlapping_availability EXCLUDE USING gist (
        product_id WITH =,
        pg_catalog.tstzrange(effective_from, COALESCE(effective_to, 'infinity'::timestamptz)) WITH &&
    )
);

CREATE UNIQUE INDEX uq_current_product_availability 
ON public.product_availability_logs (product_id) 
WHERE (is_current = true);

-- 9. Wholesale Procurement Batches (Profit Analysis Foundation)
CREATE TABLE public.purchase_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_date DATE NOT NULL DEFAULT CURRENT_DATE,
    supplier_name VARCHAR(150) NOT NULL,
    supplier_invoice_ref VARCHAR(100),
    bird_count INT CHECK (bird_count IS NULL OR bird_count > 0),
    live_weight_kg NUMERIC(8, 2) NOT NULL CHECK (live_weight_kg > 0),
    total_purchase_cost NUMERIC(10, 2) NOT NULL CHECK (total_purchase_cost > 0),
    effective_cost_per_kg NUMERIC(8, 2) GENERATED ALWAYS AS (ROUND(total_purchase_cost / live_weight_kg, 2)) STORED,
    actual_dressed_weight_kg NUMERIC(8, 2) CHECK (actual_dressed_weight_kg IS NULL OR actual_dressed_weight_kg > 0),
    recorded_waste_kg NUMERIC(8, 2) CHECK (recorded_waste_kg IS NULL OR recorded_waste_kg >= 0),
    notes TEXT,
    created_by UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX idx_purchase_batches_date ON public.purchase_batches (batch_date DESC);

-- 10. Operating Expenses (Overhead & OPEX Foundation)
CREATE TABLE public.operating_expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
    category public.expense_category_enum NOT NULL,
    amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
    description TEXT NOT NULL,
    receipt_reference VARCHAR(100),
    logged_by UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX idx_operating_expenses_date ON public.operating_expenses (expense_date DESC, category);

-- 11. Tamper-Proof Admin Audit Logs
CREATE TABLE public.admin_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
    action public.audit_action_enum NOT NULL,
    resource_type VARCHAR(50) NOT NULL,
    resource_id VARCHAR(100),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip_address INET,
    executed_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX idx_audit_logs_admin_date ON public.admin_audit_logs (admin_id, executed_at DESC);
