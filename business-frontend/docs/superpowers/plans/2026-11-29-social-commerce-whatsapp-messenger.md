# GBS Social Commerce Agent (WhatsApp & Facebook Messenger) Implementation Plan

**Date:** 2026-11-29  
**Source Vision:** ChatGPT conversation *"GBS Review and Competitor analysis"* (Turn 5)  
**Target Repo:** `grameen-bussiness-solution` (`business-backend`, `business-frontend`)  
**Depends On:** `2026-11-29-agentic-ai-architecture.md` (Phase 1 AI Gateway & Orchestrator for AI replies; Phase 1 of this plan—Unified Inbox & Channel Adapters—can be built in parallel).

---

## 1. Goal & Strategic Fit

Enable every GBS merchant (multi-tenant, multi-business) to connect their **WhatsApp Business number** and **Facebook Page** to a single **GBS Unified Inbox** backed by AI agents that:
1. Answer Bangla/English product, price, stock, and store-policy questions using **live GBS inventory and catalog data**.
2. Build carts, confirm orders, and create real `sales.orders` (with stock deduction via `StockLedger.applyDelta`).
3. Track existing orders and seamlessly **hand over** complex conversations to human staff.

---

## 2. Grounding in the Current Codebase

- **Database:** PostgreSQL (`pg`), not MySQL.
- **Background Processing:** Use `business-backend/src/worker.js` (Postgres job/queue table) for async webhook processing and outbound message retries—avoiding Redis/BullMQ operational overhead for v1.
- **Real-Time Inbox Updates:** Use Server-Sent Events (`GET /api/v1/social/inbox/stream`) or 3–5s smart polling in `business-frontend`, avoiding WebSocket proxy complexity behind Vercel/Nginx in v1.
- **Order Creation:** Reuse `sales.orders` (`channel = 'whatsapp'` or `'messenger'`) with `client_uuid` idempotency keys and `StockLedger.applyDelta` for stock integrity.
- **Token Encryption & SafeQuery:** Reuse AES-256-GCM encryption (`tokenCipher` pattern) for Meta OAuth/Page tokens, and query `social.*` tables with `pool.query` / `client.query` directly (never `SafeQuery.execute`).

---

## 3. Meta Platform Compliance & Security Rules

1. **Webhook Signature Verification:** `POST /api/v1/social/webhooks/meta` must verify `X-Hub-Signature-256` against `META_APP_SECRET` using `crypto.timingSafeEqual` on the raw request body before enqueueing.
2. **Fast Ack + Async Processing:** Webhook endpoint returns `200 OK` immediately after signature verification and deduplicated insert into `social.inbound_events`, letting `src/worker.js` run the AI/orchestrator asynchronously.
3. **24-Hour Messaging Window & Policy Engine (`channelPolicyService.js`):**
   - Both WhatsApp Cloud API and Messenger enforce a **24-hour customer-service window** from `last_customer_msg_at`.
   - Outside 24 hours on WhatsApp, only approved `social.message_templates` may be sent.
   - **Do not** build on Meta's legacy Messenger recurring notifications (deprecated Feb 2026).
4. **Customer Identity Isolation:** Never auto-merge a WhatsApp phone number and a Facebook PSID into one `sales.customers` row without explicit customer confirmation (e.g., verified phone/OTP or order phone match).
5. **Public Route Allow-list:** Only `GET/POST /api/v1/social/webhooks/meta` (Meta verification challenge + webhook receiver) and OAuth callback (if redirect-based) are added to `src/routes/publicRoutes.js`; all inbox, channel, and template APIs are authenticated and scoped by `tenant_uuid` + `business_uuid`.

---

## 4. Database Design (`business-backend/schemas/migrations/041_social_commerce.sql`)

*Note: Check the highest existing migration number before creating (`040` reserved for AI Foundation).*

Additive schema `social`:
- `social.channels` — `(channel_uuid PK, tenant_uuid, business_uuid, platform ('whatsapp'|'messenger'), external_account_id, display_name, phone_number, encrypted_access_token, token_expires_at, status ('connected'|'disconnected'|'error'), webhook_subscribed, created_at, updated_at)` — unique `(platform, external_account_id)`.
- `social.contacts` — `(contact_uuid PK, tenant_uuid, business_uuid, channel_uuid FK, platform, external_sender_id, display_name, phone_number, customer_uuid NULLABLE, consent_status, created_at, updated_at)` — unique `(channel_uuid, external_sender_id)`.
- `social.conversations` — `(conversation_uuid PK, tenant_uuid, business_uuid, channel_uuid FK, contact_uuid FK, handler_mode ('ai'|'human'), assigned_user_id NULLABLE, status ('open'|'pending_human'|'closed'), last_customer_msg_at, last_msg_at, unread_count, summary_bn, created_at, updated_at)`.
- `social.messages` — `(message_uuid PK, conversation_uuid FK, tenant_uuid, business_uuid, direction ('inbound'|'outbound'), sender_type ('customer'|'ai'|'staff'), sender_user_id NULLABLE, external_message_id, message_type ('text'|'image'|'template'|'order_card'), body TEXT, media_url, policy_window_ok BOOLEAN, delivery_status ('queued'|'sent'|'delivered'|'read'|'failed'), error_message, created_at)` — unique `(channel_uuid, external_message_id)` where `external_message_id IS NOT NULL` for webhook deduplication.
- `social.message_templates` — `(template_uuid PK, tenant_uuid, business_uuid, channel_uuid FK, external_template_id, name, language, category, components JSONB, status, updated_at)`.
- `social.outbound_queue` — `(job_uuid PK, message_uuid FK, tenant_uuid, business_uuid, status ('pending'|'processing'|'sent'|'failed'), attempts, next_run_at, last_error, created_at)`.

**Entitlements & Permissions:**
- Feature key: `social_commerce` (paid add-on or `byabshayi`/`enterprise` tier).
- Permission module: `social_inbox` (`read`, `reply`, `manage_channels`).

---

## 5. Backend Module Structure (`business-backend/src/social/`)

| File | Responsibility |
|---|---|
| `src/social/config.js` | `META_APP_ID`, `META_APP_SECRET`, `META_VERIFY_TOKEN`, `SOCIAL_TOKEN_KEY`, `SOCIAL_ENABLED` |
| `src/social/channelPolicyService.js` | 24-hour window check, template-only enforcement, opt-in checks |
| `src/social/adapters/whatsappAdapter.js` | Parse WhatsApp Cloud API webhooks; send text/media/template messages |
| `src/social/adapters/messengerAdapter.js` | Parse Messenger Page webhooks; send text/media messages |
| `src/social/conversationEngine.js` | Deduplicate inbound events, upsert contact/conversation, route to AI or human queue |
| `src/social/socialTools.js` | Customer-safe AI tools: `search_catalog`, `check_stock_price`, `get_order_status`, `create_social_order`, `request_human_handover` |
| `src/social/outboundWorker.js` | Worker handler for `src/worker.js` sending queued messages & updating delivery status |
| `src/models/SocialModel.js` | SQL for `social.*` tables (`pool.query` / `client.query`) |
| `src/controllers/socialWebhookController.js` | Public Meta webhook GET (challenge) + POST (HMAC-verified) |
| `src/controllers/socialInboxController.js` | Inbox list, thread messages, send staff reply, toggle AI/human, assign staff, connect/disconnect channels |
| `src/routes/socialRoutes.js` | Mounted at `/api/v1/social` |

---

## 6. Phased Implementation Plan

### Phase 1: Unified Conversation Database, Channel Adapters & Inbox UI
- **Backend:**
  - Migration `041_social_commerce.sql` + `SocialModel.js`.
  - `whatsappAdapter.js` + `messengerAdapter.js` + `channelPolicyService.js`.
  - Webhook receiver (`GET/POST /api/v1/social/webhooks/meta`) with `X-Hub-Signature-256` verification and deduplication.
  - `outboundWorker.js` hooked into `src/worker.js`.
  - Inbox APIs: `GET /api/v1/social/conversations`, `GET /api/v1/social/conversations/:uuid/messages`, `POST .../reply`, `PATCH .../handler` (`ai` <-> `human`), `PATCH .../assign`.
- **Frontend (`business-frontend/src/social/`):**
  - **Unified Inbox Page (`/business/dashboard/inbox`):**
    - *Left pane:* Filter by All / WhatsApp / Messenger / Unread / Needs Human (`pending_human`).
    - *Middle pane:* Chat history (distinguishing customer, AI, and staff bubbles), media preview, reply composer (disabled with template picker if 24h window expired).
    - *Right pane:* Contact details, linked GBS customer (if any), recent orders, and top toggles (**AI চালু/বন্ধ**, **নিজে উত্তর দিন**, **স্টাফ অ্যাসাইন**).
- **Verification:** Jest tests for HMAC signature rejection/acceptance, duplicate webhook idempotency, 24h window policy enforcement, and inbox UI rendering.

### Phase 2: AI Support & Product Inquiry Agent
- **Backend:**
  - Connect `conversationEngine.js` (when `handler_mode = 'ai'`) to the AI Gateway & Orchestrator (`2026-11-29-agentic-ai-architecture.md`).
  - Expose read-only customer-safe tools:
    - `search_catalog(query)` — searches `catalog.products` for that `business_uuid` only.
    - `check_stock_price(product_uuid, variant_uuid)` — returns real selling price & stock availability.
    - `get_store_info()` — returns business hours, address, delivery policy from `core.tenant_settings`.
    - `get_order_status(order_number, phone)` — verifies phone before returning order status.
    - `request_human_handover(reason)` — switches `handler_mode = 'human'`, `status = 'pending_human'`, and notifies staff via `GET /api/v1/alerts`.
- **Guardrail:** Prompt + response validator ensures the AI never quotes a price or stock quantity not returned by `check_stock_price`.

### Phase 3: AI Sales Agent & Order Creation
- **Backend:**
  - Add conversational cart state in `social.conversations` (`cart_draft JSONB`).
  - Add `create_social_order(cart_items, customer_name, phone, delivery_address)` tool:
    - Re-validates live stock & prices from DB (ignores any LLM-supplied price).
    - Uses deterministic `client_uuid` (`social-<conversation_uuid>-<turn_id>`) so retries never create duplicate orders.
    - Creates `sales.orders` (`channel = 'whatsapp'` or `'messenger'`, `status = 'pending'`) and deducts stock via `StockLedger.applyDelta`.
    - Sends formatted Bangla order confirmation card back to the customer.
- **Frontend:**
  - Order card rendering inside the chat thread + link to view/process the order in Sales/Orders.

### Phase 4: Self-Service Merchant Onboarding & Metering
- **Backend & Frontend:**
  - Meta **Embedded Signup** (WhatsApp Tech Provider flow) and **Facebook Page OAuth** flow in `business-frontend` Settings (`SocialChannelsTab.js`)—no manual token pasting in production.
  - Connection health check endpoint + token expiry warnings.
  - Monthly AI conversation / message metering per plan tier (`ai_starter`, `ai_business`, `ai_advanced` or bundled in `byabshayi`/`enterprise`).

---

## 7. Pre-Development Decisions Needed from Owner
1. **Launch Channel Order:** Launch WhatsApp + Messenger together, or WhatsApp Cloud API first?
2. **Meta App & Tech Provider Setup:** Confirm whether GiLab already has a verified Meta Business Portfolio / App for Embedded Signup & App Review.
3. **Order Stock Policy:** Should an AI-confirmed social order deduct stock immediately on `pending` (like online/F-commerce orders) or only after merchant confirmation?
