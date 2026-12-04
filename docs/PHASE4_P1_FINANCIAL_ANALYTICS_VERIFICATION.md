# Phase 4 — Task Group 2: Financial Analytics Response Contract Verification

**Repository:** `adil1378/A1-chicken-center-web-`  
**Base Branch / Commit:** `phase-4-fix-p1-api-contracts` (`43ef514ac0e49b6eba241f1e9c5617dd5c59924a`)  
**Branch:** `phase-4-fix-p1-financial-analytics`

---

## 1. Root Causes Identified

Inspection across all 4 layers (`supabase/migrations/20261120000002_views_and_functions.sql`, `apps/api/app/models/schemas/admin.py`, `apps/api/app/services/admin.py`, and `apps/web/src/`) revealed that the SQL RPC `public.get_owner_financial_analytics(p_start_date, p_end_date)` already implemented strict financial separation, whereas the Pydantic response model and frontend UI consumed an incompatible, invented schema:

| SQL RPC Field (`get_owner_financial_analytics`) | Old Pydantic (`FinancialAnalyticsReport`) | Old Frontend (`types/admin.ts` & Pages) | Fixed Canonical Contract (JSON API) |
| :--- | :--- | :--- | :--- |
| `business_timezone` | *Missing* | *Missing* | `businessTimezone` |
| `reporting_window: {start_date, end_date}` | `period: {start_date, end_date, days}` | `period: {startDate, endDate, days}` | `reportingWindow: {startDate, endDate, days}` (`days` computed inclusively) |
| `procurement_expenditure_inr` | `procurement_total` | `procurementTotal` | `procurementExpenditureInr` |
| `operating_expenses_inr` | `operating_expenses_total` | `operatingExpensesTotal` | `operatingExpensesInr` |
| *Not returned by SQL* | `estimated_total_expenditure` | `estimatedTotalExpenditure` (blended Procurement + OPEX) | *Removed — procurement outlay and OPEX are never combined* |
| `gross_sales_revenue_inr` (`NULL`) | *Missing* | *Missing* | `grossSalesRevenueInr` (`number \| null`) |
| `cost_of_goods_sold_inr` (`NULL`) | *Missing* | *Missing* | `costOfGoodsSoldInr` (`number \| null`) |
| `gross_profit_inr` (`NULL`) | *Missing* | *Missing* | `grossProfitInr` (`number \| null`) |
| `net_profit_inr` (`NULL`) | *Missing* | *Missing* | `netProfitInr` (`number \| null`) |
| `profit_status` (`'insufficient_data'`) | `commercial_status` | `commercialStatus` | `profitStatus` |
| `audit_note` | `notes` | `notes` | `auditNote` |

---

## 2. Review Corrections Applied

1. **Required-but-Nullable Pydantic Fields (`apps/api/app/models/schemas/admin.py`):**
   - Changed `gross_sales_revenue_inr`, `cost_of_goods_sold_inr`, `gross_profit_inr`, and `net_profit_inr` from `Field(None, ...)` to `Field(..., ...)`.
   - Missing any of those 4 keys now fails Pydantic validation (`ValidationError`), while explicit `null` (`None`) values remain valid.
   - Added individual missing-key assertions in `apps/api/tests/test_p1_financial_analytics_contract.py`.
2. **Shop Business Timezone Date Correctness (`apps/web/src/utils/localDate.ts`, `analytics/page.tsx`, `admin/page.tsx`):**
   - Replaced browser-timezone `.getFullYear()` / `.getMonth()` / `.getDate()` and `.toISOString()` logic with `Intl.DateTimeFormat(..., { timeZone: "Asia/Kolkata" }).formatToParts(...)` so all reporting windows consistently resolve in the shop's `Asia/Kolkata` business timezone regardless of administrator browser/OS timezone.
   - Added deterministic `TZ=UTC` regression tests in `apps/web/src/app/__tests__/admin.test.tsx` proving `2026-11-30T18:30:00.000Z` resolves to `2026-12-01` (both `startDate` and `endDate`) on both `FinancialAnalyticsPage` and `AdminDashboardPage` when the host/browser process timezone is `UTC`.
3. **Unavailable-Data Badge Condition (`apps/web/src/app/admin/page.tsx`):**
   - Fixed `badgeVariant` from `financialData?.netProfitInr !== null ? "success" : "warning"` (where `undefined !== null` evaluated `true`) to `financialData != null && financialData.netProfitInr != null ? "success" : "warning"`.
   - Added regression tests in `admin.test.tsx` confirming `Pending` and `insufficient data` badges render warning (`bg-amber-50`), never success (`bg-emerald-50`).

---

## 3. Financial Data Integrity Preservation

- **SQL Formulas Unchanged (`20261120000002_views_and_functions.sql`):** Zero changes to SQL formulas or reporting-window business rules.
- **No Blended Totals / No COGS Conflation:** Procurement outlay (`procurementExpenditureInr`) and OPEX (`operatingExpensesInr`) are strictly separated.
- **No Fabricated Zeros:** Nullable revenue, COGS, gross profit, and net profit preserve `null` end-to-end and render `"Insufficient Data"` (or `"—"` when unavailable).

---

## 4. Verification Matrix

1. **Backend Pytest Suite (Mocked PostgREST + Pydantic + SQL Parity):**
   - Command: `python -m pytest apps/api/tests/ -v`
   - Result: Exit `0` — **73 passed in 2.08s** (`test_p1_financial_analytics_contract.py` covers explicit nulls, individual missing-key rejections, negative/NaN/Inf/boolean rejection, inverted windows, SQL parity, and HTTP `502`).
2. **Local PostgreSQL 18.4 Migration & RPC Verification (`verify_postgres_migrations.py`):**
   - Run on commit `f257877` (no SQL or DB harness files modified in this follow-up): Exit `0`, Duration `16s`, all migrations `000001`–`000006` and Tests `6.0`–`6.11` passed.
3. **Frontend Targeted UTC-Host Date Tests (`admin.test.tsx`):**
   - Command: `$env:TZ="UTC"; npm --prefix apps/web test -- --run src/app/__tests__/admin.test.tsx`
   - Result: Exit `0` — **1 test file passed, 30 passed** in `3.19s` (`Start at 09:23:43` UTC).
4. **Frontend Typecheck, ESLint & Full Vitest Suite (Mocked JSDOM):**
   - Commands: `npx --prefix apps/web tsc --project apps/web/tsconfig.json --noEmit; npm --prefix apps/web run lint; npm --prefix apps/web test -- --run`
   - Result: Exit `0` (Duration: `27s`) — `tsc --noEmit` 0 errors, `next lint` `✔ No ESLint warnings or errors`, Vitest **6 test files passed (6), 81 passed (81)** in `14.43s`.
5. **Untested Scope:** Hosted Supabase / PostgREST gateway integration was not run against live cloud credentials.
