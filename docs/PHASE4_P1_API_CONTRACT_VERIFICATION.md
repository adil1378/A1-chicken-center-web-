# Phase 4 — P1 API Contract Remediation & Verification Report

**Branch:** `phase-4-fix-p1-api-contracts`  
**Starting Baseline (`phase-4-fix-p0`):** `c09f3e12174fd75f86cbce9651a55adbf073f782`

## 1. Contract Discrepancies Resolved

### A. Frontend camelCase Request Payloads vs. Backend Pydantic Schemas
- **Root Cause:** Frontend `apps/web/src/types/admin.ts` and `apps/web/src/services/adminApi.ts` submit camelCase JSON request bodies (e.g., `categoryId`, `culinaryUse`, `pricingUnit`, `newPrice`, `newStatus`, `liveWeightKg`, `expenseDate`), while all request models in `apps/api/app/models/schemas/admin.py` (except `StaffManageRequest`) and `catalog.py` inherited from `pydantic.BaseModel` instead of `BaseSchema` (`alias_generator=to_camel, populate_by_name=True`).
- **Fix (`apps/api/app/models/schemas/admin.py` & `catalog.py`):** Switched `PricePublishRequest`, `AvailabilityPublishRequest`, `ProductCreateRequest`, `ProductUpdateRequest`, `ProductStatusUpdateRequest`, `CategoryCreateRequest`, `CategoryUpdateRequest`, `CategoryStatusUpdateRequest`, `PurchaseBatchCreateRequest`, and `OperatingExpenseCreateRequest` to inherit from `BaseSchema`.
  - Inbound API requests now accept both camelCase (Next.js frontend) and snake_case (`populate_by_name=True`).
  - `request.model_dump()` and `request.model_dump(exclude_unset=True)` default to `by_alias=False`, emitting snake_case PostgreSQL column names for PostgREST inserts/updates.
- **Frontend Consistency (`apps/web/src/services/adminApi.ts`):** Standardized `toggleProductStatus` and `toggleCategoryStatus` request bodies from `{ is_active }` to `{ isActive }` to match all other camelCase request payloads.

### B. SQL RPC Parameter Mismatches (`apps/api/app/services/admin.py`)
- **`publish_intraday_price`:** Changed `AdminService.publish_price` RPC payload key from `p_price_per_unit` to `p_new_price` to match `public.publish_intraday_price(p_product_id, p_pricing_unit, p_new_price, p_currency, p_reason)`.
- **`publish_intraday_availability`:** Changed `AdminService.publish_availability` RPC payload key from `p_status` to `p_new_status` to match `public.publish_intraday_availability(p_product_id, p_new_status, p_internal_notes, p_reason_code)`.
- **`admin_manage_staff_profile`:** Verified `AdminService.manage_staff_profile` parameters (`p_target_id`, `p_new_role`, `p_is_active`, `p_full_name`) already match SQL definition 1:1.

## 2. Verification Summary

| Suite | Command | Result | Scope / Notes |
| :--- | :--- | :--- | :--- |
| **Backend Pytest** | `python -m pytest apps/api/tests/ -v` | Exit `0` — 69 passed in 1.78s | Covers all API schemas, camelCase -> FastAPI -> PostgREST mapping, and SQL signature parsing (`test_p1_api_contracts.py`, `test_step44_admin_api.py`, etc.). |
| **PostgreSQL 18 Live Verification** | `python apps/api/tests/verify_postgres_migrations.py` | Exit `0` — All migrations & Tests 6.0–6.11 passed | Verified named-parameter SQL RPC calls (`p_new_price`, `p_new_status`, `p_target_id`, etc.) against local PostgreSQL 18.4. |
| **Frontend Typecheck, Lint & Vitest** | `npx --prefix apps/web tsc --project apps/web/tsconfig.json --noEmit; npm --prefix apps/web run lint; npm --prefix apps/web test -- --run` | Exit `0` — 0 type/lint errors; 6 test files / 77 tests passed in 12.41s | Includes `adminApiContracts.test.ts` validating camelCase JSON serialization of `adminApi`. |

**Known Limitation:** Live browser -> FastAPI -> hosted Supabase cloud PostgREST integration was not executed in this isolated environment (local mocked transport + local PostgreSQL 18.4 RPC execution used instead).
