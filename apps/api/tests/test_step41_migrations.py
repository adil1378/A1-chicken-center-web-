"""
Automated Security and Integrity Verification Suite for Step 4.1 SQL Migrations.
Validates all SQL DDL, RLS policies, security definer search paths, GiST exclusions,
packaging constraints, and actor identity consistency.
"""
import re
from pathlib import Path
import pytest

MIGRATIONS_DIR = Path(__file__).resolve().parent.parent.parent.parent / "supabase" / "migrations"


@pytest.fixture(scope="module")
def migration_files():
    files = {
        "initial_schema": (MIGRATIONS_DIR / "20261120000001_initial_schema.sql").read_text(encoding="utf-8"),
        "views_functions": (MIGRATIONS_DIR / "20261120000002_views_and_functions.sql").read_text(encoding="utf-8"),
        "grants_rls": (MIGRATIONS_DIR / "20261120000003_grants_and_rls.sql").read_text(encoding="utf-8"),
        "seed_catalog": (MIGRATIONS_DIR / "20261120000004_seed_catalog.sql").read_text(encoding="utf-8"),
    }
    return files


def test_migration_files_exist_and_non_empty(migration_files):
    """Verify that all four required Step 4.1 migration files exist and have substantial content."""
    for name, content in migration_files.items():
        assert len(content.strip()) > 500, f"Migration {name} is unexpectedly small or empty"


def test_btree_gist_and_search_path(migration_files):
    """Verify that btree_gist extension is installed in extensions schema with safe search_path."""
    schema = migration_files["initial_schema"]
    assert "CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;" in schema
    assert "SET search_path = public, extensions;" in schema


def test_actor_type_and_identity_constraints(migration_files):
    """Verify that audit_actor_type_enum and CHECK constraints distinguish system vs admin records."""
    schema = migration_files["initial_schema"]
    assert "CREATE TYPE public.audit_actor_type_enum AS ENUM ('system', 'admin');" in schema
    assert "chk_price_actor_identity" in schema
    assert "chk_avail_actor_identity" in schema
    assert "(recorded_by_type = 'system' AND updated_by IS NULL)" in schema
    assert "(recorded_by_type = 'admin' AND updated_by IS NOT NULL)" in schema


def test_packaging_check_constraints(migration_files):
    """Verify CHECK constraints enforce catch-weight vs packaging units, and null default_weight for non-kg."""
    schema = migration_files["initial_schema"]
    assert "chk_catch_weight_unit" in schema
    assert "is_catch_weight = true AND unit_type = 'kg'" in schema
    assert "chk_default_weight" in schema
    assert "unit_type != 'kg' AND default_weight IS NULL" in schema
    assert "chk_pieces_per_unit" in schema
    assert "chk_order_weights" in schema


def test_gist_exclusion_constraints_present(migration_files):
    """Verify GiST exclusion constraints prevent overlapping intervals on pricing and availability."""
    schema = migration_files["initial_schema"]
    assert "CONSTRAINT ex_no_overlapping_prices EXCLUDE USING gist" in schema
    assert "CONSTRAINT ex_no_overlapping_availability EXCLUDE USING gist" in schema
    assert "chk_price_is_current_consistency" in schema
    assert "chk_avail_is_current_consistency" in schema


def test_security_definer_functions_safe_search_path(migration_files):
    """Verify EVERY SECURITY DEFINER function has SET search_path = '' to prevent search-path hijacking."""
    views_functions = migration_files["views_functions"]
    sec_def_matches = list(re.finditer(r"CREATE\s+OR\s+REPLACE\s+FUNCTION\s+([a-zA-Z0-9_\.]+)\s*\(", views_functions))
    assert len(sec_def_matches) >= 9, f"Expected at least 9 functions, found {len(sec_def_matches)}"

    # Check search_path = '' in each function definition
    func_blocks = views_functions.split("CREATE OR REPLACE FUNCTION")
    for block in func_blocks[1:]:
        header = block.split("AS $$")[0]
        if "SECURITY DEFINER" in header:
            assert "SET search_path = ''" in header, f"Function missing SET search_path = '': {header[:60]}"


def test_protected_functions_fail_closed_on_missing_role(migration_files):
    """Verify that all administrative RPCs reject NULL or unauthorized caller roles."""
    views = migration_files["views_functions"]
    assert "IF v_caller_role IS NULL OR (v_caller_role IS DISTINCT FROM 'owner' AND v_caller_role IS DISTINCT FROM 'staff')" in views
    assert "IF v_caller_role IS DISTINCT FROM 'owner'" in views
    assert "Access Denied: Owner role required." in views
    assert "Unauthorized: Active administrator status required." in views


def test_last_owner_protection_trigger(migration_files):
    """Verify concurrency-safe advisory lock protects the last active owner."""
    views = migration_files["views_functions"]
    assert "protect_last_active_owner" in views
    assert "admin_last_owner_lock" in views
    assert "Cannot demote or deactivate the sole active store owner" in views


def test_owner_bootstrap_security(migration_files):
    """Verify owner bootstrap requires verified email, uses advisory lock, and is granted only to service_role."""
    views = migration_files["views_functions"]
    grants = migration_files["grants_rls"]

    assert "execute_owner_bootstrap" in views
    assert "email_confirmed_at" in views
    assert "v_email_confirmed IS NULL" in views
    assert "Target user email is unverified" in views
    assert "a1_owner_bootstrap_lock" in views
    assert "p_bootstrap_key IS DISTINCT FROM v_expected_key" in views
    assert "Bootstrap key cannot be null or empty" in views

    # Bootstrap must be granted strictly to service_role with (TEXT, TEXT) signature
    assert "GRANT EXECUTE ON FUNCTION public.execute_owner_bootstrap(TEXT, TEXT) TO service_role;" in grants
    assert "REVOKE ALL ON FUNCTION public.execute_owner_bootstrap(TEXT, TEXT) FROM PUBLIC, anon, authenticated;" in grants


def test_public_catalog_view_sanitization(migration_files):
    """Verify public_catalog_items view suppresses sensitive columns and sanitizes JSONB customizations."""
    views = migration_files["views_functions"]
    grants = migration_files["grants_rls"]

    assert "CREATE OR REPLACE VIEW public.public_catalog_items" in views
    assert "security_barrier = true" in views
    assert "ALTER VIEW public.public_catalog_items OWNER TO postgres;" in views
    assert "GRANT SELECT ON public.public_catalog_items TO anon, authenticated;" in grants

    # Suppressed columns
    assert "internal_notes" not in views.split("CREATE OR REPLACE VIEW public.public_catalog_items")[1].split("FROM public.products")[0]
    assert "reason_code" not in views.split("CREATE OR REPLACE VIEW public.public_catalog_items")[1].split("FROM public.products")[0]
    assert "reason_for_change" not in views.split("CREATE OR REPLACE VIEW public.public_catalog_items")[1].split("FROM public.products")[0]


def test_grants_and_rls_policies_consistency(migration_files):
    """Verify base tables revoke direct access from anon, grant to authenticated with active role check."""
    grants = migration_files["grants_rls"]

    # Revocations
    for table in ["categories", "products", "admin_profiles", "product_price_history", "product_availability_logs", "purchase_batches", "operating_expenses", "admin_audit_logs"]:
        assert f"REVOKE ALL ON TABLE public.{table} FROM PUBLIC, anon, authenticated;" in grants
        assert f"ALTER TABLE public.{table} ENABLE ROW LEVEL SECURITY;" in grants

    # Role checks in RLS
    assert "public.get_current_admin_role() IS NOT NULL" in grants
    assert "public.get_current_admin_role() = 'owner'" in grants


def test_seed_catalog_exact_counts_and_unconfirmed_pricing(migration_files):
    """Verify seed data contains exactly 7 categories, 12 products, null prices, and unconfirmed egg counts."""
    seed = migration_files["seed_catalog"]

    # Verify categories
    categories = ["curry-cut", "boneless", "legs-drumsticks", "lollipop-wings", "whole-chicken", "country-chicken", "eggs"]
    for cat in categories:
        assert f"('{cat}'," in seed

    # Verify products
    products = [
        "curry-cut-skinless", "curry-cut-with-skin", "boneless-breast-fillet", "boneless-cubes-tikka",
        "chicken-drumsticks", "whole-leg-quarters", "chicken-lollipop", "chicken-wings",
        "whole-dressed-chicken", "country-desi-chicken", "farm-fresh-brown-eggs", "farm-fresh-white-eggs"
    ]
    for prod in products:
        assert f"'{prod}'" in seed

    # Verify eggs have NULL pieces_per_unit and no unverified pack quantities
    assert "'farm-fresh-brown-eggs', 'eggs', 'Farm Fresh Brown Eggs'," in seed
    assert "Tray of 30" not in seed
    assert "'tray', NULL, false, NULL," in seed
    assert "'farm-fresh-white-eggs', 'eggs', 'Farm Fresh White Eggs'," in seed
    assert "Pack of 12" not in seed
    assert "'pack', NULL, false, NULL," in seed

    # Verify initial pricing has NULL price_per_unit and recorded_by_type = 'system'
    assert "'system'::public.audit_actor_type_enum, NULL" in seed
    assert "NULL, 'INR'" in seed


def test_internal_audit_log_execute_revoked_in_migration_000006():
    """Verify corrective migration 000006 explicitly revokes EXECUTE on internal_log_admin_action."""
    mig6_path = MIGRATIONS_DIR / "20261120000006_revoke_internal_audit_log_execute.sql"
    assert mig6_path.exists(), "Corrective migration 20261120000006_revoke_internal_audit_log_execute.sql is missing"
    content = mig6_path.read_text(encoding="utf-8")

    # Normalize whitespace for assertion
    normalized = " ".join(content.split())
    assert "REVOKE ALL ON FUNCTION public.internal_log_admin_action(" in normalized
    assert "FROM PUBLIC, anon, authenticated, service_role;" in normalized
    assert "GRANT EXECUTE ON FUNCTION public.internal_log_admin_action" not in normalized
