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

Additionally:
- `AdminService.get_financial_analytics` lacked structured `ValidationError` / non-dict guarding (now returns HTTP `502` on malformed DB payloads).
- `apps/web/src/app/admin/page.tsx` substituted `"₹0"` when `financialData` was `null` and blended procurement + OPEX into `"Total Expenditure"`; `apps/web/src/app/admin/analytics/page.tsx` blended them into `"Total Outflow"` and omitted revenue, COGS, gross profit, and net profit states.

---

## 2. Financial Data Integrity Preservation

- **SQL Formulas Unchanged (`20261120000002_views_and_functions.sql`):** No SQL migration modification was needed. `procurement_expenditure_inr` (`purchase_batches.total_purchase_cost`) and `operating_expenses_inr` (`operating_expenses.amount`) remain strictly separated.
- **No Blended Totals / No COGS Conflation:** Removed `estimated_total_expenditure` / `"Total Outflow"` / `"Total Expenditure"`. Procurement outlay is explicitly labeled as farm lot purchases (not COGS).
- **No Fabricated Zeros:** `grossSalesRevenueInr`, `costOfGoodsSoldInr`, `grossProfitInr`, and `netProfitInr` preserve `null` end-to-end and render `"Insufficient Data"` in UI (or `"—"` when `financialData` is unavailable on `/admin`).

---

## 3. Verification Matrix

### Executed Checks

1. **Backend Pytest Suite (Mocked PostgREST + Schema/Contract Tests):**
   - Command: `python -m pytest apps/api/tests/ -v`
   - Result: Exit `0` — **73 passed in 2.05s** (includes 4 new contract & validation tests in `apps/api/tests/test_p1_financial_analytics_contract.py` covering valid SQL JSON fixtures, computed inclusive `days`, NULL preservation, missing keys, negative/NaN/Inf/boolean rejection, inverted windows, SQL migration key parity, and HTTP `502` on malformed DB responses).
2. **Local PostgreSQL 18.4 Migration & RPC Verification:**
   - Command: `python apps/api/tests/verify_postgres_migrations.py`
   - Result: Exit `0` (Duration: `16s`) — Applied all 6 migrations on fresh DB `a1_chicken_center_test`; `Test 6.4` verified live `public.get_owner_financial_analytics` JSON output with real inserted `purchase_batches` (`12000.00`) and `operating_expenses` (`450.00`) keeping procurement & OPEX distinct and `gross_sales_revenue_inr`, `cost_of_goods_sold_inr`, `gross_profit_inr`, and `net_profit_inr` strictly `null`.
3. **Frontend TypeScript, ESLint & Vitest (Mocked JSDOM):**
   - Command: `npx --prefix apps/web tsc --project apps/web/tsconfig.json --noEmit; npm --prefix apps/web run lint; npm --prefix apps/web test -- --run`
   - Result: Exit `0` (Duration: `32s`) — `tsc --noEmit` 0 errors, `next lint` `✔ No ESLint warnings or errors`, Vitest **6 test files passed (6), 78 tests passed (78)** in `14.05s` (updated `admin.test.tsx` financial analytics & overview tests + new non-zero fallback test).

### Not Executed / Limitations
- **Hosted Supabase / PostgREST Gateway Integration:** Not executed against live hosted Supabase cloud endpoints (no production credentials used). End-to-end HTTP checks in pytest use `httpx.MockTransport` paired with local PostgreSQL 18.4 RPC verification in `verify_postgres_migrations.py`.
