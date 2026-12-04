# Phase 4 — Task Group 5: Pricing & Availability UI-Data Integration Verification

**Repository:** `adil1378/A1-chicken-center-web-`  
**Base Branch / Commit:** `phase-4-admin-auth` (`ad2d95ffd0179a0cdb5f7b437f7f0272fd06a31b`)  
**Branch:** `phase-4-pricing-availability`

---

## 1. Gaps Identified & Root Causes

1. **Pricing UI (`apps/web/src/app/admin/pricing/page.tsx`):**
   - Previously called `adminApi.getProducts(token)` (`GET /admin/products`) which returns `AdminProductResponse[]` without current SCD Type-2 price data (`price_per_unit`, `effective_from`, `reason_for_change`), and rendered `{p.unitType ? "Active" : "—"}` under the **Current Price** column.
2. **Availability UI (`apps/web/src/app/admin/availability/page.tsx`):**
   - Previously called `adminApi.getProducts(token)` without current availability logs, and hardcoded `<StatusBadge status="Available" size="sm" />` for every product row.
3. **Staff Operational Authorization Gap:**
   - `GET /admin/products` is strictly Owner-only (`require_admin_role(["owner"])`), whereas Pricing, Availability, Price History, and Availability History screens are accessible to both Operations Staff and Store Owners (`AdminSidebar.tsx`, `POST /admin/pricing`, `POST /admin/availability`, `GET /admin/products/{id}/*-history`). Calling `/admin/products` blocked Staff users with HTTP `403`.

---

## 2. Implemented Integration

### Backend (`apps/api`)
- **`apps/api/app/models/schemas/admin.py` & `__init__.py`:**
  - Added `AdminPricingItem` and `AdminAvailabilityItem` schemas (with camelCase aliases via `BaseSchema`).
- **`apps/api/app/services/admin.py`:**
  - Added `_get_rest_rows` using `create_user_scoped_client(admin_user.token)` (preserving PostgreSQL RLS for active `owner` and `staff`, never exposing `SUPABASE_SECRET_KEY`).
  - Added `get_pricing_overview` querying `/rest/v1/products?order=display_order.asc,id.asc` and `/rest/v1/product_price_history?is_current=eq.true`, joining strictly on `(product_id, pricing_unit) == (id, unit_type)`. Leaves `price_per_unit`, `currency`, and `effective_from` as `None` when missing or explicitly `NULL`.
  - Added `get_availability_overview` querying `/rest/v1/products?order=display_order.asc,id.asc` and `/rest/v1/product_availability_logs?is_current=eq.true`, joining strictly on `product_id`. Preserves `availability_status = None` and `has_current_availability_record = False` when no current availability log exists — never inferring `"available"`.
- **`apps/api/app/api/v1/admin.py`:**
  - Added `GET /pricing` (`list_pricing_overview`) and `GET /availability` (`list_availability_overview`), mounted at both `/admin/*` and `/api/v1/admin/*`, gated by `require_admin_role(["owner", "staff"])`.
  - Preserved `GET /admin/products` as strictly `require_admin_role(["owner"])`.
  - Zero SQL migration changes were needed; PostgreSQL RLS (`products_select_policy`, `price_history_select_admin`, `availability_logs_select_admin`) already grants `SELECT` to all active admins (`owner` and `staff`).

### Frontend (`apps/web`)
- **`apps/web/src/types/admin.ts` & `apps/web/src/services/adminApi.ts`:**
  - Added `AdminPricingItem`, `AdminAvailabilityItem`, `adminApi.getPricingItems(token)`, and `adminApi.getAvailabilityItems(token)`.
- **`apps/web/src/components/admin/StatusBadge.tsx`:**
  - Added emerald styling for `"confirmed"` and amber styling for `"not set"`.
- **`apps/web/src/app/admin/pricing/page.tsx`:**
  - Consumes `adminApi.getPricingItems(token)`.
  - Renders actual INR rates (`₹{pricePerUnit.toFixed(2)} / {unit}`) and `Asia/Kolkata` effective timestamps with `"Confirmed"` badge when set, `"Unconfirmed (NULL)"` with `"Unconfirmed"` badge when DB row has `pricePerUnit: null`, and `"No Price Record"` with `"Not Set"` badge when `!hasCurrentPriceRecord`. Displays `"Inactive"` badge and disables price publishing for inactive products.
- **`apps/web/src/app/admin/availability/page.tsx`:**
  - Consumes `adminApi.getAvailabilityItems(token)`.
  - Renders real `"Available"`, `"Unavailable"`, `"Unconfirmed"`, or `"Not Set"` badges (when `availabilityStatus` is `null`), along with `Asia/Kolkata` updated timestamps, `reasonCode`, `internalNotes`, and `"Inactive"` indicator.
  - Opening the publish modal initializes `newStatus` to `product.availabilityStatus ?? "unconfirmed"` (never defaulting missing/null rows to `"available"`).
- **`apps/web/src/app/admin/price-history/page.tsx` & `apps/web/src/app/admin/availability-history/page.tsx`:**
  - Switched product selector fetches from Owner-only `adminApi.getProducts(token)` to `adminApi.getPricingItems(token)` and `adminApi.getAvailabilityItems(token)` so Operations Staff can use both history screens cleanly.

---

## 3. Verification Matrix (Executed vs. Not Executed)

### Executed & Passed
1. **Backend Pytest (`python -m pytest apps/api/tests/ -v`):**
   - Result: Exit `0` — **83 passed in 2.20s** (including 3 new end-to-end ASGI + RBAC tests in `apps/api/tests/test_p1_pricing_availability_integration.py` covering confirmed rates, explicit `NULL` prices, mismatched unit ignoring, uninitialized products, all 3 availability statuses + `null` missing log, Staff vs Owner vs Customer/Inactive RBAC, `/admin/products` still `403` for Staff, and HTTP `503` network error handling).
2. **Frontend TypeScript (`npx --prefix apps/web tsc --project apps/web/tsconfig.json --noEmit`):**
   - Result: Exit `0`.
3. **Frontend ESLint (`npm --prefix apps/web run lint`):**
   - Result: Exit `0` (`No ESLint warnings or errors`).
4. **Frontend Vitest (`npm --prefix apps/web test -- --run`):**
   - Result: Exit `0` — **7 passed (7) test files, 92 passed (92) tests** (`admin.test.tsx`: 32 tests including real pricing/availability rendering, missing/null states, deferred loading spinner checks, empty DB state, API error + Retry trigger, Staff non-`getProducts` verification, and modal default `"unconfirmed"` check; `adminApiContracts.test.ts`: 4 tests verifying `GET /admin/pricing`, `GET /admin/availability`, and publish payload contracts).

### Not Executed (Boundaries)
- **Live PostgreSQL Migration Runner (`verify_postgres_migrations.py`):** Not re-run because zero SQL migration files were modified or added.
- **Hosted Supabase End-to-End Integration:** Not executed; backend tests use `httpx.MockTransport` + `HS256` test JWTs with `set_admin_profile_resolver`, and frontend tests mock `adminApi` + `@/lib/supabaseClient` in jsdom.
