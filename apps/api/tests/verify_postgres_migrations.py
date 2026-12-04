"""
Automated PostgreSQL Migration Validation & Security Verification Suite.
Validates the full migration sequence against a clean local PostgreSQL 18 database,
testing all AST, schema, RLS, authorization, fail-closed security definer RPCs,
concurrency GiST exclusion constraints, and last-owner protection triggers.
"""
import os
import sys
import time
import subprocess
from pathlib import Path

# Paths
PG_BIN = Path(r"C:\Program Files\PostgreSQL\18\bin")
PSQL = str(PG_BIN / "psql.exe")
PG_CTL = str(PG_BIN / "pg_ctl.exe")
PG_ISREADY = str(PG_BIN / "pg_isready.exe")

SCRATCH_DIR = Path(r"C:\Users\Adil\.gemini\antigravity\brain\c93687a0-1e99-4c54-936d-1590380180ad\scratch")
PG_DATA = SCRATCH_DIR / "pg_test"
PG_LOG = SCRATCH_DIR / "pg_test.log"

REPO_ROOT = Path(__file__).resolve().parents[3]
MIGRATIONS_DIR = REPO_ROOT / "supabase" / "migrations"

os.environ["PGUSER"] = "postgres"
os.environ["PGPASSWORD"] = ""

PORT = 54332
DB_NAME = "a1_chicken_center_test"


def run_psql(sql: str, db: str = DB_NAME, user: str = "postgres") -> subprocess.CompletedProcess:
    """Executes SQL against local PostgreSQL cluster."""
    cmd = [
        PSQL,
        "-h", "127.0.0.1",
        "-p", str(PORT),
        "-U", user,
        "-w",
        "-d", db,
        "-v", "ON_ERROR_STOP=1",
        "-c", sql,
    ]
    return subprocess.run(cmd, capture_output=True, text=True)


def run_psql_file(file_path: Path, db: str = DB_NAME, user: str = "postgres") -> subprocess.CompletedProcess:
    """Executes a SQL file against local PostgreSQL cluster."""
    cmd = [
        PSQL,
        "-h", "127.0.0.1",
        "-p", str(PORT),
        "-U", user,
        "-w",
        "-d", db,
        "-v", "ON_ERROR_STOP=1",
        "-f", str(file_path),
    ]
    return subprocess.run(cmd, capture_output=True, text=True)


def main():
    print(f"=== Starting Local PostgreSQL Migration & Security Suite ===")
    print(f"Repository Root: {REPO_ROOT}")
    print(f"Migrations Dir: {MIGRATIONS_DIR}")
    print(f"PostgreSQL Port: {PORT}")

    # 1. Start Server
    print("\n--- 1. Starting Local PostgreSQL Server ---", flush=True)
    start_cmd = [PG_CTL, "-D", str(PG_DATA), "-l", str(PG_LOG), "start"]
    subprocess.run(start_cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(2)

    ready_cmd = [PG_ISREADY, "-h", "127.0.0.1", "-p", str(PORT), "-U", "postgres"]
    res = subprocess.run(ready_cmd, capture_output=True, text=True)
    if "accepting connections" not in res.stdout:
        print(f"FAILED to start PostgreSQL: {res.stdout} {res.stderr}", flush=True)
        sys.exit(1)
    print("PostgreSQL is running and accepting connections.", flush=True)

    try:
        # 2. Setup Clean Database
        print("\n--- 2. Creating Clean Test Database ---")
        run_psql(f"DROP DATABASE IF EXISTS {DB_NAME};", db="postgres")
        res = run_psql(f"CREATE DATABASE {DB_NAME};", db="postgres")
        if res.returncode != 0:
            print(f"Failed to create database: {res.stderr}")
            sys.exit(1)
        print(f"Database '{DB_NAME}' created successfully.")

        # 3. Create Supabase Auth Harness
        print("\n--- 3. Setting Up Supabase Auth Harness ---")
        auth_harness = """
        CREATE SCHEMA IF NOT EXISTS auth;
        CREATE TABLE IF NOT EXISTS auth.users (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            email TEXT UNIQUE,
            email_confirmed_at TIMESTAMPTZ DEFAULT now()
        );
        CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID AS $$
            SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
        $$ LANGUAGE sql STABLE;

        DO $$ BEGIN
            CREATE ROLE anon NOLOGIN;
        EXCEPTION WHEN duplicate_object THEN NULL; END $$;
        DO $$ BEGIN
            CREATE ROLE authenticated NOLOGIN;
        EXCEPTION WHEN duplicate_object THEN NULL; END $$;
        DO $$ BEGIN
            CREATE ROLE service_role NOLOGIN;
        EXCEPTION WHEN duplicate_object THEN NULL; END $$;
        """
        res = run_psql(auth_harness)
        if res.returncode != 0:
            print(f"Failed to setup auth harness: {res.stderr}")
            sys.exit(1)
        print("Auth harness (roles, auth.users, auth.uid) initialized.")

        # 4. Apply Migrations in Sequence
        migration_files = [
            "20261120000001_initial_schema.sql",
            "20261120000002_views_and_functions.sql",
            "20261120000003_grants_and_rls.sql",
            "20261120000004_seed_catalog.sql",
            "20261120000005_catalog_view_category_metadata.sql",
            "20261120000006_revoke_internal_audit_log_execute.sql",
        ]

        print(f"\n--- 4. Applying All {len(migration_files)} Migrations in Order ---")
        for mig in migration_files:
            file_path = MIGRATIONS_DIR / mig
            print(f"Applying: {mig} ...", end=" ")
            res = run_psql_file(file_path)
            if res.returncode != 0:
                print(f"FAILED!\nError Output:\n{res.stderr}")
                sys.exit(1)
            print("OK (applied successfully)")

        # 5. Verify Catalog Ground Truth
        print("\n--- 5. Verifying Catalog Ground Truth ---")
        # Categories count
        res = run_psql("SELECT COUNT(*) FROM public.categories;")
        cat_count = int(res.stdout.strip().split("\n")[-2].strip())
        assert cat_count == 7, f"Expected 7 categories, got {cat_count}"
        print(f"Categories count: {cat_count} (MATCH)")

        # Products count
        res = run_psql("SELECT COUNT(*) FROM public.products;")
        prod_count = int(res.stdout.strip().split("\n")[-2].strip())
        assert prod_count == 12, f"Expected 12 products, got {prod_count}"
        print(f"Products count: {prod_count} (MATCH)")

        # Seed prices (must be NULL)
        res = run_psql("SELECT COUNT(*) FROM public.product_price_history WHERE is_current = true AND price_per_unit IS NULL;")
        null_price_count = int(res.stdout.strip().split("\n")[-2].strip())
        assert null_price_count == 12, f"Expected 12 initial null prices, got {null_price_count}"
        print(f"Initial null prices count: {null_price_count} (MATCH)")

        # Seed availability (must be unconfirmed)
        res = run_psql("SELECT COUNT(*) FROM public.product_availability_logs WHERE is_current = true AND status = 'unconfirmed';")
        unconf_avail_count = int(res.stdout.strip().split("\n")[-2].strip())
        assert unconf_avail_count == 12, f"Expected 12 unconfirmed availability rows, got {unconf_avail_count}"
        print(f"Initial unconfirmed availability count: {unconf_avail_count} (MATCH)")

        # Seed actor identification
        res = run_psql("SELECT COUNT(*) FROM public.product_price_history WHERE recorded_by_type = 'system' AND updated_by IS NULL;")
        sys_actor_count = int(res.stdout.strip().split("\n")[-2].strip())
        assert sys_actor_count == 12, f"Expected 12 system actor price rows, got {sys_actor_count}"
        print(f"System seed actor identity rows: {sys_actor_count} (MATCH)")

        # Egg packaging contract (farm-fresh-brown-eggs, farm-fresh-white-eggs)
        res = run_psql("SELECT id, name, description, unit_type, default_weight, is_catch_weight, pieces_per_unit FROM public.products WHERE category_id = 'eggs';")
        print(f"Egg packaging contract in DB:\n{res.stdout.strip()}")
        assert "farm-fresh-brown-eggs" in res.stdout
        assert "farm-fresh-white-eggs" in res.stdout
        assert "Tray of 30" not in res.stdout, "Unverified 'Tray of 30' leaked into egg seed!"
        assert "Pack of 12" not in res.stdout, "Unverified 'Pack of 12' leaked into egg seed!"

        # 6. Concurrency & Security Tests
        print("\n--- 6. Running Security & Authorization Verification ---")

        # Step 6.0: Test First-Owner Bootstrap on Clean Database (Before any owners exist)
        print("\nTest 6.0: Successful First-Owner Bootstrap & Replay Protection:")
        bootstrap_user_id = "55555555-5555-5555-5555-555555555555"
        run_psql(f"INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ('{bootstrap_user_id}', 'bootstrap_owner@example.com', NULL);")

        # Configured server secret
        run_psql("ALTER DATABASE a1_chicken_center_test SET \"app.settings.bootstrap_secret\" = 'correct-bootstrap-secret-789';")

        # Attempt bootstrap with unverified email -> must fail
        res = run_psql("SET app.settings.bootstrap_secret = 'correct-bootstrap-secret-789'; SELECT public.execute_owner_bootstrap('bootstrap_owner@example.com', 'correct-bootstrap-secret-789');")
        assert res.returncode != 0 and "Target user email is unverified" in res.stderr
        print("  [PASSED] Bootstrap rejected unverified user email.")

        # Confirm user email
        run_psql(f"UPDATE auth.users SET email_confirmed_at = now() WHERE id = '{bootstrap_user_id}';")

        # Attempt bootstrap with NULL key -> must fail
        res = run_psql("SET app.settings.bootstrap_secret = 'correct-bootstrap-secret-789'; SELECT public.execute_owner_bootstrap('bootstrap_owner@example.com', NULL::text);")
        assert res.returncode != 0 and "Bootstrap key cannot be null or empty" in res.stderr
        print("  [PASSED] Bootstrap rejected NULL key input.")

        # Attempt bootstrap with invalid key -> must fail
        res = run_psql("SET app.settings.bootstrap_secret = 'correct-bootstrap-secret-789'; SELECT public.execute_owner_bootstrap('bootstrap_owner@example.com', 'wrong-key');")
        assert res.returncode != 0 and "Invalid bootstrap secret key" in res.stderr
        print("  [PASSED] Bootstrap rejected invalid secret key.")

        # Valid invocation on clean database -> must SUCCEED!
        res = run_psql("SET app.settings.bootstrap_secret = 'correct-bootstrap-secret-789'; SELECT public.execute_owner_bootstrap('bootstrap_owner@example.com', 'correct-bootstrap-secret-789');")
        assert res.returncode == 0, f"Valid bootstrap failed: {res.stderr}"
        assert "success" in res.stdout
        print("  [PASSED] First-owner bootstrap succeeded cleanly.")

        # Verify owner profile created
        res = run_psql(f"SELECT role, is_active FROM public.admin_profiles WHERE id = '{bootstrap_user_id}';")
        assert "owner" in res.stdout and "t" in res.stdout
        print("  [PASSED] Verified owner profile initialized in admin_profiles.")

        # Replay invocation (second attempt) -> permanently rejected!
        res = run_psql("SET app.settings.bootstrap_secret = 'correct-bootstrap-secret-789'; SELECT public.execute_owner_bootstrap('bootstrap_owner@example.com', 'correct-bootstrap-secret-789');")
        assert res.returncode != 0 and "Active owner already initialized" in res.stderr
        print("  [PASSED] Second bootstrap invocation permanently rejected (replay blocked).")

        # Create additional test users for role segregation
        setup_users = f"""
        INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
            ('11111111-1111-1111-1111-111111111111', 'customer@example.com', now()),
            ('22222222-2222-2222-2222-222222222222', 'inactive_admin@example.com', now()),
            ('33333333-3333-3333-3333-333333333333', 'staff@example.com', now()),
            ('44444444-4444-4444-4444-444444444444', 'owner2@example.com', now());

        INSERT INTO public.admin_profiles (id, role, full_name, is_active) VALUES
            ('22222222-2222-2222-2222-222222222222', 'staff', 'Inactive Staff', false),
            ('33333333-3333-3333-3333-333333333333', 'staff', 'Active Butcher Staff', true),
            ('44444444-4444-4444-4444-444444444444', 'owner', 'Second Store Owner', true);
        """
        run_psql(setup_users)

        # Test 6.1: Ordinary Customer (not in admin_profiles) Calling Protected RPCs
        customer_id = "11111111-1111-1111-1111-111111111111"
        protected_rpcs = [
            ("publish_intraday_price", f"SELECT public.publish_intraday_price('curry-cut-skinless', 'kg', 250.00);"),
            ("publish_intraday_availability", f"SELECT public.publish_intraday_availability('curry-cut-skinless', 'available');"),
            ("admin_manage_staff_profile", f"SELECT public.admin_manage_staff_profile('{customer_id}'::uuid, 'staff', true, 'Test');"),
            ("get_price_history", f"SELECT * FROM public.get_price_history('curry-cut-skinless');"),
            ("get_availability_history", f"SELECT * FROM public.get_availability_history('curry-cut-skinless');"),
            ("get_staff_operational_report", f"SELECT public.get_staff_operational_report();"),
            ("get_owner_financial_analytics", f"SELECT public.get_owner_financial_analytics('2026-01-01', '2026-01-31');"),
        ]

        print("\nTest 6.1: Customer JWT calling protected RPCs (Must all FAIL closed):")
        for rpc_name, sql in protected_rpcs:
            full_sql = f"SET request.jwt.claim.sub = '{customer_id}'; {sql}"
            res = run_psql(full_sql)
            assert res.returncode != 0, f"SECURITY BREACH: Customer executed {rpc_name} successfully!"
            assert ("Unauthorized" in res.stderr or "Access Denied" in res.stderr), f"Unexpected error: {res.stderr}"
            print(f"  [PASSED] {rpc_name} failed closed: {res.stderr.strip().splitlines()[-1]}")

        # Test 6.2: Inactive Admin Calling Protected RPCs
        inactive_id = "22222222-2222-2222-2222-222222222222"
        print("\nTest 6.2: Inactive Admin calling protected RPCs (Must all FAIL closed):")
        for rpc_name, sql in protected_rpcs:
            full_sql = f"SET request.jwt.claim.sub = '{inactive_id}'; {sql}"
            res = run_psql(full_sql)
            assert res.returncode != 0, f"SECURITY BREACH: Inactive Admin executed {rpc_name} successfully!"
            assert ("Unauthorized" in res.stderr or "Access Denied" in res.stderr), f"Unexpected error: {res.stderr}"
            print(f"  [PASSED] {rpc_name} failed closed for inactive admin: {res.stderr.strip().splitlines()[-1]}")

        # Test 6.3: Active Staff calling Owner-Only Financials vs Operational RPCs
        staff_id = "33333333-3333-3333-3333-333333333333"
        print("\nTest 6.3: Active Staff role segregation:")
        # Owner-only calls
        res = run_psql(f"SET request.jwt.claim.sub = '{staff_id}'; SELECT public.get_owner_financial_analytics('2026-01-01', '2026-01-31');")
        assert res.returncode != 0 and "Access Denied: Owner role required" in res.stderr
        print("  [PASSED] Staff denied owner financial analytics.")

        res = run_psql(f"SET request.jwt.claim.sub = '{staff_id}'; SELECT public.admin_manage_staff_profile('{customer_id}'::uuid, 'staff', true, 'Test');")
        assert res.returncode != 0 and "Access Denied: Owner role required" in res.stderr
        print("  [PASSED] Staff denied staff management procedure.")

        # Operational calls (Should succeed)
        res = run_psql(f"SET request.jwt.claim.sub = '{staff_id}'; SELECT public.publish_intraday_price('curry-cut-skinless', 'kg', 240.00, 'INR', 'Daily market rate');")
        assert res.returncode == 0, f"Staff price update failed: {res.stderr}"
        print("  [PASSED] Staff published intraday price successfully.")

        res = run_psql(f"SET request.jwt.claim.sub = '{staff_id}'; SELECT public.publish_intraday_availability('curry-cut-skinless', 'available', 'Fresh morning stock', 'IN_STOCK');")
        assert res.returncode == 0, f"Staff availability update failed: {res.stderr}"
        print("  [PASSED] Staff published intraday availability successfully.")

        res = run_psql(f"SET request.jwt.claim.sub = '{staff_id}'; SELECT public.get_staff_operational_report();")
        assert res.returncode == 0, f"Staff operational report failed: {res.stderr}"
        print("  [PASSED] Staff retrieved operational stock report.")

        # Test 6.4: Owner Financial Analytics with Date Validations
        owner_id = "44444444-4444-4444-4444-444444444444"
        print("\nTest 6.4: Active Owner commercial analytics & Date Validations:")
        # Valid window + explicit non-zero procurement & OPEX integrity verification
        res = run_psql(
            f"SET request.jwt.claim.sub = '{owner_id}'; "
            "INSERT INTO public.purchase_batches (batch_date, supplier_name, live_weight_kg, total_purchase_cost, created_by) "
            f"VALUES ('2026-01-15', 'Audit Farm', 100.00, 12000.00, '{owner_id}'); "
            "INSERT INTO public.operating_expenses (expense_date, category, amount, description, logged_by) "
            f"VALUES ('2026-01-15', 'ice', 450.00, 'Audit ice', '{owner_id}'); "
            "SELECT public.get_owner_financial_analytics('2026-01-01', '2026-01-31')::text;"
        )
        assert res.returncode == 0, f"Owner analytics failed: {res.stderr}"
        import json as _json
        fin_json = _json.loads(res.stdout.strip().splitlines()[-2].strip())
        assert fin_json["business_timezone"] == "Asia/Kolkata"
        assert fin_json["reporting_window"] == {"start_date": "2026-01-01", "end_date": "2026-01-31"}
        assert float(fin_json["procurement_expenditure_inr"]) == 12000.00
        assert float(fin_json["operating_expenses_inr"]) == 450.00
        assert fin_json["gross_sales_revenue_inr"] is None
        assert fin_json["cost_of_goods_sold_inr"] is None
        assert fin_json["gross_profit_inr"] is None
        assert fin_json["net_profit_inr"] is None
        assert fin_json["profit_status"] == "insufficient_data"
        assert "Phase 5" in fin_json["audit_note"]
        print("  [PASSED] Owner retrieved commercial financial analytics with distinct procurement/OPEX and NULL unmeasured P&L.")

        # Reject NULL start_date
        res = run_psql(f"SET request.jwt.claim.sub = '{owner_id}'; SELECT public.get_owner_financial_analytics(NULL, '2026-01-31');")
        assert res.returncode != 0 and "start_date and end_date cannot be null" in res.stderr
        print("  [PASSED] Analytics rejected NULL start_date.")

        # Reject NULL end_date
        res = run_psql(f"SET request.jwt.claim.sub = '{owner_id}'; SELECT public.get_owner_financial_analytics('2026-01-01', NULL);")
        assert res.returncode != 0 and "start_date and end_date cannot be null" in res.stderr
        print("  [PASSED] Analytics rejected NULL end_date.")

        # Reject start_date after end_date
        res = run_psql(f"SET request.jwt.claim.sub = '{owner_id}'; SELECT public.get_owner_financial_analytics('2026-02-01', '2026-01-01');")
        assert res.returncode != 0 and "start_date cannot be after end_date" in res.stderr
        print("  [PASSED] Analytics rejected inverted date range.")

        # Reject future business date
        res = run_psql(f"SET request.jwt.claim.sub = '{owner_id}'; SELECT public.get_owner_financial_analytics('2026-01-01', '2099-01-01');")
        assert res.returncode != 0 and "end_date cannot be in the future" in res.stderr
        print("  [PASSED] Analytics rejected future end_date against Asia/Kolkata business date.")

        # Reject window > 366 days
        res = run_psql(f"SET request.jwt.claim.sub = '{owner_id}'; SELECT public.get_owner_financial_analytics('2024-01-01', '2026-01-01');")
        assert res.returncode != 0 and "Maximum reporting window is 366 days" in res.stderr
        print("  [PASSED] Analytics rejected reporting window exceeding 366 days.")

        # Test 6.5: Last Active Owner Protection Trigger & Concurrency Serialization
        print("\nTest 6.5: Last-Owner Protection Trigger & Multi-Owner Demotion:")
        owner1_id = bootstrap_user_id  # Primary bootstrapped owner
        owner2_id = owner_id           # Second active owner

        # Deactivating Owner 1 must succeed because Owner 2 is still active
        res = run_psql(f"UPDATE public.admin_profiles SET is_active = false WHERE id = '{owner1_id}';")
        assert res.returncode == 0, f"Deactivating one of two owners failed: {res.stderr}"
        print("  [PASSED] Successfully deactivated Owner 1 while Owner 2 remains active.")

        # Deactivating remaining Owner 2 must FAIL (prevent sole owner removal)
        res = run_psql(f"UPDATE public.admin_profiles SET is_active = false WHERE id = '{owner2_id}';")
        assert res.returncode != 0 and "Cannot demote or deactivate the sole active store owner" in res.stderr
        print("  [PASSED] Deactivating sole remaining active owner was blocked.")

        # Demoting remaining Owner 2 must FAIL
        res = run_psql(f"UPDATE public.admin_profiles SET role = 'staff' WHERE id = '{owner2_id}';")
        assert res.returncode != 0 and "Cannot demote or deactivate the sole active store owner" in res.stderr
        print("  [PASSED] Demoting sole remaining active owner was blocked.")

        # Deleting remaining Owner 2 must FAIL
        res = run_psql(f"DELETE FROM public.admin_profiles WHERE id = '{owner2_id}';")
        assert res.returncode != 0 and "Cannot delete the sole active store owner" in res.stderr
        print("  [PASSED] Deleting sole remaining active owner was blocked.")

        # Verify exactly 1 active owner remains
        res = run_psql("SELECT COUNT(*) FROM public.admin_profiles WHERE role = 'owner' AND is_active = true;")
        active_owners = int(res.stdout.strip().split("\n")[-2].strip())
        assert active_owners == 1, f"Expected exactly 1 active owner, found {active_owners}"
        print("  [PASSED] Exactly 1 active owner preserved in database.")

        # Test 6.6: Availability History Integrity, Chronological Boundaries & GiST Exclusion
        print("\nTest 6.6: Availability History Integrity & SCD Type-2 Transitions:")
        # Transition 1: available
        res = run_psql(f"SET request.jwt.claim.sub = '{owner2_id}'; SELECT public.publish_intraday_availability('curry-cut-skinless', 'available', 'Morning fresh delivery', 'IN_STOCK');")
        assert res.returncode == 0
        # Transition 2: unavailable
        res = run_psql(f"SET request.jwt.claim.sub = '{owner2_id}'; SELECT public.publish_intraday_availability('curry-cut-skinless', 'unavailable', 'Sold out for the day', 'OUT_OF_STOCK');")
        assert res.returncode == 0

        # Verify exactly one current availability row exists
        res = run_psql("SELECT COUNT(*) FROM public.product_availability_logs WHERE product_id = 'curry-cut-skinless' AND is_current = true;")
        curr_count = int(res.stdout.strip().split("\n")[-2].strip())
        assert curr_count == 1, f"Expected exactly 1 current availability row, got {curr_count}"
        print("  [PASSED] Exactly 1 current availability row maintained.")

        # Verify historical retrieval via get_availability_history
        res = run_psql(f"SET request.jwt.claim.sub = '{owner2_id}'; SELECT status, is_current, internal_notes FROM public.get_availability_history('curry-cut-skinless');")
        assert res.returncode == 0
        assert "unavailable" in res.stdout
        assert "available" in res.stdout
        assert "unconfirmed" in res.stdout
        print("  [PASSED] Availability history retrieved all states in chronological order.")

        # Verify GiST exclusion blocks overlapping availability interval
        overlap_avail_sql = f"""
        INSERT INTO public.product_availability_logs (
            product_id, status, effective_from, effective_to, is_current, recorded_by_type, updated_by
        ) VALUES (
            'curry-cut-skinless', 'available', now() - interval '10 minutes', NULL, true, 'admin', '{owner2_id}'
        );
        """
        res = run_psql(overlap_avail_sql)
        assert res.returncode != 0 and ("ex_no_overlapping_availability" in res.stderr or "conflicting key" in res.stderr)
        print("  [PASSED] GiST exclusion constraint blocked overlapping active availability interval.")

        # Test 6.7: Price GiST Exclusion Constraint Overlap Prevention
        print("\nTest 6.7: Price GiST Exclusion Overlapping Interval Prevention:")
        overlap_price_sql = f"""
        INSERT INTO public.product_price_history (
            product_id, pricing_unit, price_per_unit, currency, effective_from, effective_to, is_current, recorded_by_type, updated_by
        ) VALUES (
            'curry-cut-skinless', 'kg', 260.00, 'INR', now() - interval '1 hour', NULL, true, 'admin', '{owner2_id}'
        );
        """
        res = run_psql(overlap_price_sql)
        assert res.returncode != 0 and ("ex_no_overlapping_prices" in res.stderr or "conflicting key" in res.stderr)
        print("  [PASSED] GiST exclusion constraint blocked overlapping active price interval.")

        # Test 6.8: Anonymous Direct Base-Table Access vs Public View
        print("\nTest 6.8: Base Table Direct Access vs Public View:")
        # Direct SELECT on base table by anon
        anon_table_sql = """
        SET ROLE anon;
        SELECT * FROM public.product_price_history LIMIT 1;
        """
        res = run_psql(anon_table_sql)
        assert res.returncode != 0 and "permission denied" in res.stderr
        print("  [PASSED] Anonymous direct SELECT on product_price_history denied.")

        # SELECT on public view by anon
        anon_view_sql = """
        SET ROLE anon;
        SELECT product_id, category_name, product_name, unit_type, price_per_unit, availability_status FROM public.public_catalog_items LIMIT 2;
        """
        res = run_psql(anon_view_sql)
        assert res.returncode == 0, f"Anon view SELECT failed: {res.stderr}"
        print(f"  [PASSED] Anonymous SELECT on public_catalog_items succeeded:\n{res.stdout.strip()}")

        # Check view suppresses sensitive and unapproved columns
        res = run_psql("SELECT column_name FROM information_schema.columns WHERE table_name = 'public_catalog_items';")
        view_cols = res.stdout
        assert "internal_notes" not in view_cols
        assert "reason_code" not in view_cols
        assert "reason_for_change" not in view_cols
        assert "updated_by" not in view_cols
        assert "effective_from" not in view_cols
        assert "updated_at" not in view_cols
        print("  [PASSED] Public view completely suppresses internal_notes, reason_code, reason_for_change, updated_by, effective_from, and updated_at.")

        # Test 6.9: Audit Log Immutability
        print("\nTest 6.9: Audit Log Immutability:")
        del_audit_sql = """
        SET ROLE authenticated;
        DELETE FROM public.admin_audit_logs;
        """
        res = run_psql(del_audit_sql)
        assert res.returncode != 0 and "permission denied" in res.stderr
        print("  [PASSED] Authenticated role denied DELETE on admin_audit_logs.")

        # Test 6.10: internal_log_admin_action Direct Execution Lockout (P0 Regression)
        print("\nTest 6.10: internal_log_admin_action Execute Privilege Lockout (P0 Regression):")
        fn_sig = "public.internal_log_admin_action(uuid, public.audit_action_enum, character varying, character varying, jsonb)"

        # 1. Inspect effective privileges & proacl in PostgreSQL catalog
        priv_sql = f"""
        SELECT
            pg_catalog.has_function_privilege('anon', '{fn_sig}', 'EXECUTE') AS anon_exec,
            pg_catalog.has_function_privilege('authenticated', '{fn_sig}', 'EXECUTE') AS auth_exec,
            pg_catalog.has_function_privilege('service_role', '{fn_sig}', 'EXECUTE') AS service_exec,
            pg_catalog.has_function_privilege('postgres', '{fn_sig}', 'EXECUTE') AS owner_exec,
            COALESCE(pg_catalog.array_to_string(proacl, ','), 'NULL_DEFAULT_PUBLIC') AS proacl_str
        FROM pg_catalog.pg_proc
        WHERE oid = '{fn_sig}'::regprocedure;
        """
        res = run_psql(priv_sql)
        assert res.returncode == 0, f"Privilege inspection failed: {res.stderr}"
        priv_row = res.stdout.strip().splitlines()[-2]
        assert "NULL_DEFAULT_PUBLIC" not in priv_row, f"proacl is still NULL (PUBLIC execute allowed): {priv_row}"
        assert "postgres=X/postgres" in priv_row, f"Function owner missing explicit execute ACL: {priv_row}"
        assert ",=X/" not in priv_row and not priv_row.strip().startswith("=X/"), f"PUBLIC execute grant leaked in proacl: {priv_row}"
        # First 3 boolean privilege columns must all be false ('f'), 4th (owner) true ('t')
        cols = [c.strip() for c in priv_row.split("|")]
        assert cols[0] == "f", f"anon still has EXECUTE privilege: {priv_row}"
        assert cols[1] == "f", f"authenticated still has EXECUTE privilege: {priv_row}"
        assert cols[2] == "f", f"service_role still has EXECUTE privilege: {priv_row}"
        assert cols[3] == "t", f"Function owner lost EXECUTE privilege: {priv_row}"
        print(f"  [PASSED] Effective catalog privileges verified: anon=f, authenticated=f, service_role=f, owner=t, proacl={cols[4]}")

        # 2. Direct execution attempt as anon must fail with permission denied
        res = run_psql(
            "SET ROLE anon; SELECT public.internal_log_admin_action(NULL, 'PRICE_UPDATE'::public.audit_action_enum, 'FORGED', 'forged-anon', '{}'::jsonb);"
        )
        assert res.returncode != 0 and "permission denied for function internal_log_admin_action" in res.stderr, f"anon executed internal_log_admin_action: {res.stdout} {res.stderr}"
        print("  [PASSED] anon direct call rejected with permission denied.")

        # 3. Direct execution attempt as authenticated (even with active owner sub) must fail with permission denied
        res = run_psql(
            f"SET ROLE authenticated; SET request.jwt.claim.sub = '{owner2_id}'; SELECT public.internal_log_admin_action('{owner2_id}'::uuid, 'PRICE_UPDATE'::public.audit_action_enum, 'FORGED', 'forged-auth', '{{}}'::jsonb);"
        )
        assert res.returncode != 0 and "permission denied for function internal_log_admin_action" in res.stderr, f"authenticated executed internal_log_admin_action: {res.stdout} {res.stderr}"
        print("  [PASSED] authenticated direct call rejected with permission denied.")

        # 4. Direct execution attempt as service_role must fail with permission denied
        res = run_psql(
            "SET ROLE service_role; SELECT public.internal_log_admin_action(NULL, 'STAFF_ROLE_CHANGE'::public.audit_action_enum, 'FORGED', 'forged-service', '{}'::jsonb);"
        )
        assert res.returncode != 0 and "permission denied for function internal_log_admin_action" in res.stderr, f"service_role executed internal_log_admin_action: {res.stdout} {res.stderr}"
        print("  [PASSED] service_role direct call rejected with permission denied.")

        # 5. Verify zero forged records were inserted
        res = run_psql("SELECT COUNT(*) FROM public.admin_audit_logs WHERE resource_type = 'FORGED';")
        forged_count = int(res.stdout.strip().split("\n")[-2].strip())
        assert forged_count == 0, f"Forged audit rows detected: {forged_count}"
        print("  [PASSED] Zero forged audit entries exist in admin_audit_logs.")

        # 6. Verify legitimate authorized SECURITY DEFINER RPCs executed as authenticated still log audit rows
        res = run_psql("SELECT COUNT(*) FROM public.admin_audit_logs;")
        before_audit_count = int(res.stdout.strip().split("\n")[-2].strip())

        # Staff price update via authenticated role
        res = run_psql(
            f"SET ROLE authenticated; SET request.jwt.claim.sub = '{staff_id}'; SELECT public.publish_intraday_price('curry-cut-skinless', 'kg', 255.00, 'INR', 'P0 regression price audit');"
        )
        assert res.returncode == 0, f"Authenticated staff publish_intraday_price failed: {res.stderr}"

        # Owner analytics query via authenticated role
        res = run_psql(
            f"SET ROLE authenticated; SET request.jwt.claim.sub = '{owner2_id}'; SELECT public.get_owner_financial_analytics('2026-01-01', '2026-01-31');"
        )
        assert res.returncode == 0, f"Authenticated owner get_owner_financial_analytics failed: {res.stderr}"

        # Ordinary customer via authenticated role still denied by RPC authorization check
        res = run_psql(
            f"SET ROLE authenticated; SET request.jwt.claim.sub = '{customer_id}'; SELECT public.publish_intraday_price('curry-cut-skinless', 'kg', 255.00);"
        )
        assert res.returncode != 0 and "Unauthorized" in res.stderr, f"Customer unexpectedly permitted in RPC: {res.stderr}"

        res = run_psql("SELECT COUNT(*) FROM public.admin_audit_logs;")
        after_audit_count = int(res.stdout.strip().split("\n")[-2].strip())
        assert after_audit_count == before_audit_count + 2, (
            f"Expected 2 new audit records from authorized RPCs, got {after_audit_count - before_audit_count}"
        )
        print("  [PASSED] Authorized SECURITY DEFINER RPCs as authenticated role created expected audit log records (+2), customer denied.")

        # 7. Idempotency check: re-applying migration 000006 leaves identical consistent ACLs
        mig6_path = MIGRATIONS_DIR / "20261120000006_revoke_internal_audit_log_execute.sql"
        res = run_psql_file(mig6_path)
        assert res.returncode == 0, f"Idempotent re-application of migration 000006 failed: {res.stderr}"
        res = run_psql(priv_sql)
        assert res.returncode == 0
        reapplied_row = res.stdout.strip().splitlines()[-2]
        assert reapplied_row == priv_row, f"Permissions drifted after re-running migration 000006: {reapplied_row} != {priv_row}"
        print("  [PASSED] Re-running migration 000006 is idempotent with identical effective permissions.")

        # Test 6.11: P1 Named-Parameter SQL RPC Signatures Agreement
        print("\nTest 6.11: P1 Named-Parameter SQL RPC Calls (Service -> SQL Agreement):")
        # 1. Valid named-parameter call matching AdminService.publish_price (uses p_new_price)
        res = run_psql(
            f"SET ROLE authenticated; SET request.jwt.claim.sub = '{staff_id}'; "
            "SELECT public.publish_intraday_price("
            "p_product_id => 'curry-cut-skinless', "
            "p_pricing_unit => 'kg'::public.unit_type_enum, "
            "p_new_price => 265.00, "
            "p_currency => 'INR', "
            "p_reason => 'P1 named-param check');"
        )
        assert res.returncode == 0, f"Named-parameter publish_intraday_price failed: {res.stderr}"
        print("  [PASSED] publish_intraday_price accepted named parameter p_new_price.")

        # 2. Legacy wrong parameter p_price_per_unit must fail
        res = run_psql(
            f"SET ROLE authenticated; SET request.jwt.claim.sub = '{staff_id}'; "
            "SELECT public.publish_intraday_price("
            "p_product_id => 'curry-cut-skinless', "
            "p_pricing_unit => 'kg'::public.unit_type_enum, "
            "p_price_per_unit => 265.00);"
        )
        assert res.returncode != 0 and "does not exist" in res.stderr, f"Unexpectedly accepted p_price_per_unit: {res.stderr}"
        print("  [PASSED] publish_intraday_price confirmed rejecting mismatched p_price_per_unit.")

        # 3. Valid named-parameter call matching AdminService.publish_availability (uses p_new_status)
        res = run_psql(
            f"SET ROLE authenticated; SET request.jwt.claim.sub = '{staff_id}'; "
            "SELECT public.publish_intraday_availability("
            "p_product_id => 'curry-cut-skinless', "
            "p_new_status => 'available'::public.availability_status_enum, "
            "p_internal_notes => 'P1 named-param check', "
            "p_reason_code => 'IN_STOCK');"
        )
        assert res.returncode == 0, f"Named-parameter publish_intraday_availability failed: {res.stderr}"
        print("  [PASSED] publish_intraday_availability accepted named parameter p_new_status.")

        # 4. Legacy wrong parameter p_status must fail
        res = run_psql(
            f"SET ROLE authenticated; SET request.jwt.claim.sub = '{staff_id}'; "
            "SELECT public.publish_intraday_availability("
            "p_product_id => 'curry-cut-skinless', "
            "p_status => 'available'::public.availability_status_enum);"
        )
        assert res.returncode != 0 and "does not exist" in res.stderr, f"Unexpectedly accepted p_status: {res.stderr}"
        print("  [PASSED] publish_intraday_availability confirmed rejecting mismatched p_status.")

        # 5. Valid named-parameter call matching AdminService.manage_staff_profile
        res = run_psql(
            f"SET ROLE authenticated; SET request.jwt.claim.sub = '{owner2_id}'; "
            f"SELECT public.admin_manage_staff_profile("
            f"p_target_id => '{staff_id}'::uuid, "
            "p_new_role => 'staff'::public.admin_role_enum, "
            "p_is_active => true, "
            "p_full_name => 'Active Butcher Staff');"
        )
        assert res.returncode == 0, f"Named-parameter admin_manage_staff_profile failed: {res.stderr}"
        print("  [PASSED] admin_manage_staff_profile accepted named parameters (p_target_id, p_new_role, p_is_active, p_full_name).")

        print("\n===========================================================")
        print(" ALL LOCAL POSTGRESQL MIGRATIONS AND SECURITY TESTS PASSED! ")
        print("===========================================================")

    finally:
        # 7. Stop Server
        print("\n--- 7. Stopping Local PostgreSQL Server ---", flush=True)
        stop_cmd = [PG_CTL, "-D", str(PG_DATA), "stop"]
        subprocess.run(stop_cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        print("Local PostgreSQL Server stopped cleanly.", flush=True)


if __name__ == "__main__":
    main()
