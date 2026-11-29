# GBS Agentic AI Architecture Implementation Plan

**Date:** 2026-11-29  
**Source Vision:** ChatGPT conversation *"GBS Review and Competitor analysis"* (Turn 4)  
**Target Repo:** `grameen-bussiness-solution` (`business-backend`, `business-frontend`)  
**Status:** Proposed — ready for owner review and phase-by-phase execution.

---

## 1. Goal & Alignment with Existing Repo

Transform Grameen Business Solution (GBS) from a traditional ERP into an **Agentic Business Operating System** tailored for Bangladeshi SMEs, where business owners can ask questions and delegate multi-step operational work in **Bangla or English** without navigating dozens of ERP screens.

### Grounding in the Current Codebase
- **Database:** PostgreSQL (`pg`), not MySQL. All new tables live in a dedicated `ai` schema and follow multi-business isolation (`tenant_uuid` + `business_uuid`, ADR-011).
- **Backend:** Express (`business-backend/src/`), with `src/worker.js` already established (from Daraz Phase 1) as the background Postgres job runner—no separate Redis/BullMQ infrastructure is required for v1.
- **Auth & Permissions:** GiLab SSO + local `core.tenant_members` roles (`owner`, `manager`, `accountant`, `cashier`, `staff`), `requireFeature()`, and `requirePermission()`.
- **Approvals & Audit:** Integrates with existing `ApprovalModel` (`src/approvals/`) and `core.audit_log` (`AuditLogModel`).
- **Frontend:** React (CRA) + MUI in `business-frontend/src/` with `ErpApiService.js`, `bn`/`en` i18n (`src/locales/`), and lazy-loaded feature modules.

---

## 2. Core Architectural Principles (Non-Negotiable)

1. **Tool-Calling Only (No Raw SQL / Direct DB Mutation):** Agents never generate SQL or write directly to ERP tables. They invoke strictly typed, tenant-and-business-scoped **Business Tools** that wrap existing models/services (`ReportModel`, `InventoryModel`, `PurchasingModel`, `AccountingModel`, `CustomerDuesModel`, `StockLedger`).
2. **Deterministic Financial & Stock Math:** LLMs interpret, summarize, and plan; deterministic backend rules (`purchaseRules.js`, `ledgerReports.js`, `Bookkeeper`, `StockLedger.applyDelta`) compute all totals, margins, stock balances, and journal entries.
3. **Model-Independent AI Gateway:** A unified `src/ai/gateway.js` using Node 18+ `fetch` supporting Gemini, OpenAI, Anthropic, or self-hosted models. Routine tasks (intent classification, entity extraction) route to fast/low-cost models; complex BI/planning routes to stronger reasoning models.
4. **4-Level Autonomy & Human-in-the-Loop:**
   - **Level 1 — Observe:** Read & analyze (auto).
   - **Level 2 — Recommend:** Suggest actions & explain causes (auto).
   - **Level 3 — Prepare:** Create pending drafts/proposals in `ai.action_proposals` (auto draft, human confirms).
   - **Level 4 — Execute:** Submit POs, send reminders, post adjustments (strictly gated by `requirePermission` + explicit user/owner approval + `core.audit_log`).
5. **SafeQuery Rule:** AI models and prompt/response queries use `pool.query` / `client.query` directly (never `SafeQuery.execute`), because user messages and JSON tool payloads naturally contain words like `create`, `update`, `delete`, or `#`.

---

## 3. Database Design (`business-backend/schemas/migrations/040_ai_foundation.sql`)

*Note: Check the highest existing migration number before creating; `039_daraz_foundation.sql` is the latest as of 2026-11-29.*

Additive schema `ai`:
- `ai.agent_configs` — `(config_uuid PK, tenant_uuid, business_uuid, enabled_agents JSONB, autonomy_overrides JSONB, preferred_language, daily_briefing_enabled, daily_briefing_time, updated_at)` — unique `(tenant_uuid, business_uuid)`.
- `ai.conversations` — `(conversation_uuid PK, tenant_uuid, business_uuid, user_id, title, module_context, created_at, updated_at)`.
- `ai.messages` — `(message_uuid PK, conversation_uuid FK, role ('user'|'assistant'|'tool'), content TEXT, tool_calls JSONB, metadata JSONB, created_at)`.
- `ai.agent_runs` — `(run_uuid PK, tenant_uuid, business_uuid, conversation_uuid, agent_name, model_provider, model_name, prompt_tokens, completion_tokens, estimated_cost_usd, status, latency_ms, error_message, created_at)`.
- `ai.tool_executions` — `(execution_uuid PK, run_uuid FK, tenant_uuid, business_uuid, tool_name, input_args JSONB, output_summary JSONB, status, duration_ms, created_at)`.
- `ai.action_proposals` — `(proposal_uuid PK, tenant_uuid, business_uuid, run_uuid FK, agent_name, action_type, title_bn, summary_bn, payload JSONB, status ('pending'|'approved'|'rejected'|'executed'|'failed'), proposed_by_user_id, decided_by_user_id, decided_at, execution_result JSONB, created_at)`.
- `ai.daily_briefings` — `(briefing_uuid PK, tenant_uuid, business_uuid, briefing_date DATE, summary_bn TEXT, metrics JSONB, proposed_actions JSONB, read_at, created_at)` — unique `(tenant_uuid, business_uuid, briefing_date)`.

**Entitlements & Permissions:**
- Feature key: `ai_assistant` (included in `byabshayi` and `enterprise` tiers, or as an add-on; legacy `NULL` plan tenants retain access per ADR-013).
- Permission module: `ai` (`read`, `use`, `approve`).

---

## 4. Backend Module Structure (`business-backend/src/ai/`)

| File | Responsibility |
|---|---|
| `src/ai/config.js` | Env config (`AI_ENABLED`, provider API keys, default models, per-tenant token caps) |
| `src/ai/gateway.js` | Provider-agnostic LLM client (Gemini / OpenAI / Anthropic) with retry, timeout, token/cost tracking |
| `src/ai/toolRegistry.js` | Declarative registry of safe ERP tools with JSON schemas, permission checks, and `tenant_uuid`/`business_uuid` injection |
| `src/ai/orchestrator.js` | Intent classification, context loading, agent selection, multi-step tool loop (max-step guard), and proposal creation |
| `src/ai/agents/biAgent.js` | Business Intelligence Agent (sales, profit, expenses, dues, branch comparison) |
| `src/ai/agents/inventoryAgent.js` | Inventory Agent (stock velocity, low-stock forecast, dead stock, reorder calculation) |
| `src/ai/agents/procurementAgent.js` | Procurement Agent (supplier price comparison, PO draft preparation) |
| `src/ai/agents/financeAgent.js` | Finance Agent (cash flow, receivables/halkhata ageing, anomaly detection) |
| `src/ai/agents/salesAgent.js` | Sales & CRM Agent (top products, inactive customers, campaign drafts) |
| `src/ai/agents/opsAgent.js` | Operations Agent (daily exceptions, pending orders, morning briefing builder) |
| `src/models/AiModel.js` | SQL persistence for `ai.*` tables (`pool.query` / `client.query`) |
| `src/controllers/aiController.js` | HTTP handlers for chat, proposals (approve/reject), config, and briefings |
| `src/routes/aiRoutes.js` | Mounted at `/api/v1/ai` with `requireFeature('ai_assistant')` |

---

## 5. Phased Implementation Plan

### Phase 1: AI Foundation & Business Intelligence Agent (Start Here)
- **Backend:**
  - Migration `040_ai_foundation.sql` + `AiModel.js`.
  - `gateway.js` + `toolRegistry.js` with read-only BI tools:
    - `get_sales_summary(date_range)`
    - `get_profit_and_loss(date_range)`
    - `get_expense_breakdown(date_range)`
    - `get_customer_dues_summary()`
    - `get_branch_comparison(date_range)`
  - `orchestrator.js` + `biAgent.js` supporting Bangla & English queries, distinguishing gross profit, net profit, and cash flow.
  - Endpoints: `POST /api/v1/ai/chat`, `GET /api/v1/ai/conversations`, `GET /api/v1/ai/conversations/:id`, `GET /api/v1/ai/usage`.
- **Frontend (`business-frontend/src/ai/`):**
  - **AI Command Center:** Persistent slide-over drawer accessible from the top bar + full-page `/business/dashboard/ai` view.
  - Quick Bangla prompt chips (e.g., *"গত মাসের লাভ কম কেন?"*, *"আজকের ব্যবসার সারসংক্ষেপ দাও"*), markdown/table rendering, and `bn`/`en` UI labels.
- **Verification:** Jest mocked-DB tests (`tests/ai-gateway.test.js`, `tests/ai-bi-agent.test.js`, `tests/ai-isolation.test.js` proving business A cannot see business B data), rolled-back real-schema SQL check, ESLint, and browser QA.

### Phase 2: Operational Agents (Inventory, Procurement, Sales) & L3 Proposals
- **Backend:**
  - `inventoryAgent.js` + `procurementAgent.js` + `salesAgent.js`.
  - New tools: `get_low_stock_velocity()`, `get_dead_stock()`, `compare_supplier_prices(product_uuid)`, `propose_purchase_order(supplier_uuid, items[])`, `get_inactive_customers(days)`.
  - **Proposal workflow:** `propose_purchase_order` inserts an `ai.action_proposals` row (Level 3). `POST /api/v1/ai/proposals/:uuid/approve` executes `PurchasingModel.createPurchaseOrder` inside a transaction and logs to `core.audit_log`.
- **Frontend:**
  - **Action Proposals Panel:** Review card showing proposed PO items, supplier, estimated cost, and "অনুমোদন করুন" / "বাতিল করুন" buttons.
  - Contextual AI button inside Stock, Purchasing, and Sales pages (passes `module_context` automatically).

### Phase 3: Finance Agent & Proactive Morning Briefings
- **Backend:**
  - `financeAgent.js` with tools for cash-book summary, halkhata overdue customers, cheque/PDC alerts, and unusual expense detection.
  - Scheduled job in `src/worker.js` generating `ai.daily_briefings` for opted-in businesses (sales yesterday, total dues, low-stock count, overdue invoices, and 1-click "প্রস্তুতি নাও" proposals).
  - Surface unread briefing count in existing `GET /api/v1/alerts`.
- **Frontend:**
  - **Morning Briefing Card** on Dashboard Home (`সূপ্রভাত! আপনার ব্যবসার আজকের অবস্থা`) with 1-click proposal generation.

### Phase 4: Multi-Agent Workflows, Voice & Competitor Intelligence
- **Multi-agent collaboration:** Orchestrator runs a DAG/plan across Inventory -> BI -> Procurement -> Finance for compound goals (e.g., *"আগামী ৭ দিনের জন্য প্রয়োজনীয় পণ্যের অর্ডার প্রস্তুত করো"*).
- **Bangla Voice Input:** Browser Web Speech API / audio upload transcription endpoint feeding `POST /api/v1/ai/chat`.
- **Competitor Intelligence Agent:** Sub-service comparing merchant pricing against publicly available local/Bazaar benchmarks.

---

## 6. Key Risks & Guardrails
- **Cost & Rate Limiting:** Enforce per-tenant daily token/run budgets in `ai.agent_configs` so a runaway loop cannot exhaust API credits.
- **Prompt Injection:** Tool arguments are validated against strict JSON schemas and `tenant_uuid`/`business_uuid` are always injected server-side from `req.tenant` / `X-Business-Id`, never from LLM output.
- **No Unreviewed Financial Writes:** Finance and Inventory mutations always require Level 3/4 proposal approval.
