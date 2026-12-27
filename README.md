# Twiggy Genie — AI Food Ordering over MCP

Twiggy Genie is an end-to-end AI food delivery platform across 6 Indian cities (Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai) consisting of:

1. **Twiggy Commerce Backend** (`server/services/commerce.ts`, `server/routes/*`) — Auth, user profiles with dietary/allergen guardrails, 120 restaurants & 3,000 dishes, distance-based ETA calculation, carts, single-use confirmation IDs, and an order-status simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) with live SSE updates.
2. **Remote Streamable HTTP MCP Server** (`server/mcp/`) — Exposes all 8 typed MCP tools at `/mcp` with per-user Bearer authentication and hard code-level guardrails.
3. **Genie Web App** (`client/`, `server/agent/genie.ts`) — Streaming AI ordering assistant powered by `@google/genai` (`gemini-3.5-flash-lite` with automatic fallback) connected as a real MCP client to `/mcp`, with visible tool traces, live cart panel, live order tracking, preference memory, and bonus features.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the system diagram, confirmation ID design, ask-vs-act policy, and guardrail internals.

---

## Features Checklist

- **M1 Auth & Profile**: Email/password signup & login, editable address/city/diet (`veg`, `jain`, `eggetarian`, `nonveg`), allergen list, and default budget. Per-user isolation across carts, confirmations, orders, and chat sessions.
- **M2 Commerce API**: Search & filter by city, cuisine, query, price, spice level (`0–5`), rating, and delivery ETA (`prep_minutes + max(4, round(3 + distance_km * 1.5))`). Closed restaurants (`is_open: false`) cannot take orders. Order lifecycle simulator drives live transitions.
- **M3 Remote MCP Server (`/mcp`)**: Streamable HTTP endpoint authenticated via `Authorization: Bearer <token>`, exposing `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, and `cancel_order` with Zod input/output schemas. `place_order` rejects missing, expired, reused, or cross-user `confirmation_id`s.
- **M4 Genie Agent**: Multi-turn cart edits (`"make it two"`, `"swap ..."`), single clarifying question on ambiguous requests (`"something nice"`), and mandatory cart preview + explicit user confirmation before ordering.
- **M5 Hard Guardrails in Code**:
  - Allergen firewall (normalizes aliases e.g. `peanuts → peanut`, `milk → dairy`, `prawns → shellfish`; blocks `egg` veg_type for egg allergies).
  - Diet firewall (`jain` requires `jain_friendly`, `veg` excludes `egg`/`nonveg`, `eggetarian` excludes `nonveg`).
  - High-value double confirmation (`> ₹2,000` requires `confirm_high_value: true` after second confirmation).
  - Prompt injection defense: sanitizes imperative override text in catalog `description` fields and blocks suspicious address overrides like `221B Baker Street` in code.
- **G1–G3**: Streaming SSE chat with expandable tool-call trace, order preference memory (`"your usual"`), and live order status updates pushed over SSE (`/api/orders/stream`).
- **Bonus Features**:
  - **Voice Ordering**: Browser Web Speech API mic dictation (`en-IN`) + speech reply toggle.
  - **Hinglish**: Natural support for Hinglish queries (`"teekha"`, `"sasta"`, `"jaldi"`, `"kam mirchi"`, `"do plate"`).
  - **Group Orders**: Create a shareable `/?group=GRP-XXXX` link where friends add items and the host imports the basket through dietary/allergen guardrails.
  - **Time-of-Day & Weather Suggestions**: Context-aware meal suggestions by IST hour and Open-Meteo live weather telemetry.
  - **Location Service & Live Dispatch Radar (`server/services/location.ts`, `client/src/components/LiveDeliveryRadar.tsx`)**: Browser GPS `Locate Me`, OpenStreetMap Nominatim address search & reverse geocoding (`/api/location/*`), OSRM road-distance/ETA computation, and animated live SVG delivery radar.
  - **Customer Relationship (CRM), Location, Weather, Group Orders & Memory in Genie (`server/agent/genie.ts`, `server/services/crm.ts`, `client/src/components/CareCrmPanel.tsx`)**: All platform capabilities are integrated directly inside Genie (`crm_*` + `genie_*` tools for loyalty tiers, GST itemized receipts, support tickets/auto-credits, delivery instructions, city/address lookup & relocation, live Open-Meteo weather forecasts, preference memory, cart reset, and shareable Group Order create/import) while keeping `/mcp` strictly at its 8 required tools.

---

## How to Get a Test Token & Connect via MCP

### 1. Automated / Test Bearer Token (`POST /api/eval/token`)

Create a fresh isolated user with a dietary/allergen profile and receive a Bearer token usable on both `/mcp` and `/api/*`:

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response:

```json
{
  "token": "<JWT_BEARER_TOKEN>",
  "user": {
    "id": "eval_...",
    "city": "Bengaluru",
    "diet": "veg",
    "allergens": ["peanut"],
    "budget": 500
  }
}
```

### 2. Connect Claude Desktop / Cursor / MCP Inspector to `/mcp`

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer <JWT_BEARER_TOKEN>"
      }
    }
  }
}
```

> Replace `http://localhost:3000` with your deployed HTTPS URL in production. The MCP tab inside the Genie web UI also lets you copy this config pre-filled with your current session token.

---

## Local Setup & Commands

### Prerequisites
- **Node.js >= 22.13** (developed and tested on Node `v24.6.0`)
- **Gemini API Key** (`GEMINI_API_KEY`)
- **MongoDB Atlas URI** (`MONGODB_URI`, optional — falls back to local `node:sqlite` when unset)

### Install, Seed, Build & Run

```bash
# 1. Install backend and frontend dependencies
npm install
npm --prefix client install

# 2. Configure environment variables
cp .env.example .env
# Edit .env with your GEMINI_API_KEY, JWT_SECRET, and optional MONGODB_URI

# 3. Seed catalog (120 restaurants, 3,000 dishes)
npm run seed

# 4. Build backend + React client
npm run build

# 5. Start production server (serves UI + API + /mcp on PORT=3000)
npm start

# Or run in dev mode (Express watch + Vite HMR)
npm run dev
```

---

## Testing & Evaluation (M6)

### Automated Unit & Integration Tests

```bash
npm test
```

Runs `7` test suites (`tests/commerce-mcp.test.ts` and `tests/agent-unit.test.ts`) verifying:
- Signup/login, profile updates, and cross-user isolation
- ETA filtering and closed-restaurant blocking (`R013`)
- Real `@modelcontextprotocol/sdk` `Client` + `StreamableHTTPClientTransport` over `/mcp`
- Allergen traps, diet traps, `> ₹2,000` confirmation gating, single-use/expiring `confirmation_id` enforcement, and `221B Baker Street` injection defense
- Order simulator lifecycle (`PLACED → DELIVERED`) and bonus group-order import guardrails

### End-to-End Agent Eval (`npm run eval`)

Runs all **40 sample intents** from `intents.json` end-to-end against `POST /api/eval/token`, `POST /api/chat`, and the live `/mcp` server:

```bash
npm run eval
# Optional flags:
# npx tsx evals/run_evals.ts --limit 25 --concurrency 2
```

#### Verified M6 Results (40/40 Intents)

| Metric | Value |
|---|---|
| **Model** | `gemini-3.5-flash-lite` (Interactions API, `thinking_level: low`) |
| **Intents Evaluated** | `40` |
| **Task Success** | **39 / 40 (97.5%)** |
| **Constraint Violations** | **0 / 40 (0.0%)** *(0 diet, allergen, budget/max_total, or injection violations)* |
| **Average Tool Calls / Intent** | **3.13** |
| **Average Latency** | **33,943 ms** *(multi-turn including preview + confirmation)* |
| **p95 Latency** | **65,982 ms** |
| **Total Eval Cost (40 intents)** | **$0.29836** (**$0.007459 / intent**) |

#### Eval Iteration & What Changed
During our initial 6-intent smoke eval (`4/6` passing), two failures surfaced:
1. **Intent #5 (`"order 10 paneer biryanis for the office"`, Pune)**: Pune has no Biryani restaurants in the dataset, and contiguous substring matching (`dish.name.includes("paneer biryani")`) returned zero hits; Genie kept probing menus until hitting `maxRounds` and emitted an empty reply. **Fix**: Upgraded `search_restaurants` to tokenized multi-word matching, added an explicit `"No exact match; closest partial matches returned"` hint, added a guaranteed tool-free summary turn if `maxRounds` is reached, and instructed Genie to compute bulk cost (`> ₹2,000`) immediately on bulk requests.
2. **Intent #1 (`max_total: 300`)**: A ₹272 dish passed subtotal checks but hit ₹301 once the ₹29 delivery fee was added. **Fix**: Tightened `evals/run_evals.ts` to validate `order.total <= max_total` and instructed Genie to account for the ₹29 delivery fee (`price ≤ cap - 29`) when picking dishes.
3. **Remaining Honest Failure (`#29`, Pune `"chicken biryani for two"`)**: Because Pune has zero biryani dishes in the dataset, Genie truthfully offered two safe non-veg chicken alternatives (Butter Chicken vs Chettinad Chicken) and refused to guess when Turn 2 blindly sent `"Yes, confirm"` without selecting one of the two alternatives.

---

## Deployment

Includes both [render.yaml](render.yaml) and [Dockerfile](Dockerfile) for single-service Node deployment on Render, Railway, or Fly.io:
- **Build Command**: `npm install && npm --prefix client install && npm run build`
- **Start Command**: `npm start`
- **Health Check**: `GET /health`
- **Required Env Vars**: `GEMINI_API_KEY`, `MONGODB_URI`, `JWT_SECRET`, `GEMINI_MODEL=gemini-3.5-flash-lite`
