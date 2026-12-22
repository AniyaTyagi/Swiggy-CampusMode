#  KuchKhaaye · Campus Mode

### Good food. Smart budgets. Better campus life.

KuchKhaaye is a student-focused food discovery and ordering prototype for **Bennett University, Greater Noida**. The sample campus and delivery location are set to **D Block**. The app brings restaurant discovery, budget-aware recommendations and campus-focused tools together in one place.

> 🎓 Built for students who love good food and want to keep their budgets in check.

Restaurant partners, menus, ratings, distances and delivery estimates in the sample catalog are fictional. KuchKhaaye is not affiliated with Swiggy and does not use its assets or APIs.

##  What makes it different

KuchKhaaye combines familiar restaurant discovery with tools for student routines:

-  **Budget-first discovery** — explore meals by price, delivery time, rating and dietary options.
-  **AI Food Budgeter** — get catalog-based meal suggestions, with deterministic fallback.
-  **Campus Mode** — student-focused features in one place.
-  **Hostel Hours** — browse food tagged for different meal periods and check restaurant availability.
-  **Campus Drops** — create, join or leave a campus group-order plan.
-  **Mess Escape** — view mess-menu information and explore alternatives.
-  **Student Spending Tracker** — review recorded or demo food spending against a budget.

## 🖥 Product features

### Food discovery and ordering

| Feature | Description |
| --- | --- |
| Restaurant discovery | Browse restaurant cards, cuisines, dishes, offers and campus deals. |
| Search | Search restaurants, dishes and cuisines, with suggestions and recent searches. |
| Filters and sorting | Combine rating, delivery-time, price, vegetarian, offer and campus-deal filters. |
| Server-side discovery | Supabase mode uses database-backed filters, sorting and paginated restaurant summaries. |
| Menus and add-ons | Search menu items, browse categories, and select available customizations. |
| Cart | Update quantities and keep items grouped by their selected add-ons. |
| Customer account | Edit profile and preferences, manage saved addresses, and choose a default address. |
| Orders | View order history, reorder available items and follow supported order-status updates. |
| Notifications | Read account notifications and receive Supabase Realtime updates when configured. |

###  Campus Mode

| Module | Current functionality |
| --- | --- |
|  AI Food Budgeter | Recommends available catalog items using budget and supported food preferences. |
|  Student Spending Tracker | Tracks food expenses and remaining budget; it is not a stored-value wallet. |
| Hostel Hours | Uses menu tags and restaurant open status, not configured hostel schedules. |
| Campus Drops | Supports create, join and leave operations in Supabase mode. |
|  Mess Escape | Reads campus mess-menu data and presents restaurant alternatives. |

## Operating modes

| Mode | Available | Simulated or not connected |
| --- | --- | --- |
| **Local demo** | Sample discovery, search, filters, menus, add-ons, browser-persisted cart and Campus Mode tools. | Checkout and tracking are demonstrations. No account, order, payment or delivery request is sent to a service. |
| **Supabase development** | Authentication, PostgreSQL catalog, customer profile and preferences, addresses, cart, server-priced order creation, order history, notifications and supported Realtime updates. | Payment collection, restaurant fulfilment, courier dispatch, GPS tracking and partner/admin dashboard interfaces are not integrated. |

The sample catalog contains **five fictional restaurants and 32 menu items** (meals, chai and coffee, shakes, lassi, soda, and desserts such as gulab jamun, halwa and brownie). Demo content is illustrative; it does not represent live restaurant inventory.

## Getting started

### Requirements

- Node.js `20.19+` or `22.12+`
- npm
- A Supabase project and Supabase CLI for connected development

### Run the local demo

```powershell
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Leave both Supabase variables unset to run the clearly labelled local demo.

### Connect a Supabase project

1. Copy the environment template:

   ```powershell
   Copy-Item .env.example .env.local
   ```

2. Set the project URL and **public anon key** in `.env.local`:

   ```dotenv
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_KEY
   ```

   Set both values to enable Supabase mode. These values are visible in the browser. **Never put a service-role key, provider key or other secret in a `VITE_` variable.**

3. Sign in, link the project and apply pending migrations:

   ```powershell
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase db push
   ```

   Migrations configure the database schema, sample catalog, Row Level Security policies, database functions and Realtime publication entries. Review and test them against a development or staging project before production.

4. Configure Supabase Auth with `https://swiggy-delta-jet.vercel.app` as the Site URL, and allow redirects for `http://localhost:5173/**` and `https://swiggy-delta-jet.vercel.app/**`.

5. To enable the optional recommendation provider, deploy the Edge Function and set its secrets in Supabase:

   ```powershell
   npx supabase functions deploy recommendations
   npx supabase secrets set OPENAI_API_KEY=YOUR_PROVIDER_KEY
   npx supabase secrets set OPENAI_MODEL=YOUR_MODEL
   ```

   Recommendations can use deterministic catalog ranking when provider credentials are absent. Keep provider credentials in Supabase Function secrets.

6. Assign manager or administrator roles only through a trusted administrative process. Do not expose service-role credentials in the browser.

## 🧠 Recommendations

The AI Food Budgeter works with the available catalog rather than inventing restaurants or menu items. For example:

> “Suggest something spicy under ₹120 for my evening break.”

Every message is parsed on its own (`src/lib/promptParser.ts`), so a budget from an earlier message never carries over:

| You type | What the Budgeter understands |
| --- | --- |
| `Hungry in 30 min` | delivery within 30 minutes; **no budget found**, so the ₹150 default is used and the reply says so |
| `₹200 in 20 minutes`, `under 150`, `Rs 100`, `1,500 rupees`, `hundred rupees` | budget (time phrases are removed first, so minutes are never read as rupees) |
| `veg`, `non veg`, `not spicy`, `mild`, `teekha` | diet and spice filters, including negations |
| `₹250 for two` | the budget is shared, so each dish must cost at most ₹125 |
| `paneer rolls`, `chicken biryani` | dishes are ranked by name, tag, cuisine and category match |
| `coffee` (not on the menu) | the reply says nothing matches and ignores the word instead of showing random dishes |

The Filters panel (Vegetarian, Spicy, Max delivery) still works; words in the message take priority over it.

### ML recommendation service (optional)

`ml-service/` is a FastAPI + scikit-learn (TF-IDF, cosine similarity) service. It is only used in **Supabase mode**, through the `recommendations` Edge Function; the local demo uses the built-in ranking above.

```powershell
cd ml-service
python -m venv venv ; .\venv\Scripts\activate
pip install -r requirements-dev.txt
python train.py            # rebuild recommender_artifacts.joblib after changing foods_features.csv or text_utils.py
pytest                     # 65 tests: model behaviour + API auth/validation
$env:ML_API_KEY = "choose-a-long-random-secret"
uvicorn app:app --port 8000
```

Behaviour: diet, spice and time words in the text act as filters (`non veg`, `not spicy`, `in 30 minutes`), plurals are stemmed (`snack` = `snacks`), Hinglish words such as `teekha` are mapped, and a query whose dish words match nothing returns an empty list. A text with no dish words (`I am very hungry`) is ranked by rating and price fit.

Connect it to Supabase (secrets, never `VITE_` variables):

```powershell
npx supabase secrets set ML_API_URL=https://swiggy-campusmode.onrender.com/recommend ML_API_KEY=YOUR_SHARED_SECRET
```

Set the same `ML_API_KEY` in the Render service's environment and in Supabase Function secrets. The API returns 503 until the key is configured.

The IDs in `foods_features.csv` must equal the `menu_items.id` values in Supabase; the Edge Function discards any id it does not know, and falls back to deterministic ranking if the service is unreachable (4 s timeout) or returns nothing. To teach the model new dishes, add them to the Supabase catalog **and** the CSV, then run `python train.py`. Existing Supabase projects need the new `202612210001_desserts_and_drinks.sql` migration (`npx supabase db push`) so the database ids match the model.

### Live Swiggy menu through Swiggy MCP (optional, read-only)

In Supabase mode the Budgeter can search the real Swiggy Food menu through [Swiggy's MCP server](https://mcp.swiggy.com/builders/docs/start/what-is-swiggy-mcp/). It is **read-only by design**: the `swiggy-mcp` Edge Function reads the connected user's saved addresses to select Swiggy's resolved default address, then calls the discovered search tool. It never touches Swiggy's cart or order tools, live dishes cannot be added to this app's cart, and every live result carries "Powered by Swiggy" and says to order in the Swiggy app.

How it works: the browser asks the Edge Function to connect → Swiggy's OAuth 2.1 + PKCE sign-in (phone number and OTP) → the function stores the tokens **encrypted (AES-256-GCM)** in `swiggy_connections`, a table only the service role can read → the Budgeter's "Use live Swiggy menu" switch sends your dish words to Swiggy and then applies your budget, delivery time, diet and spice limits to what comes back. If Swiggy is not connected, not configured or errors, the Budgeter falls back to the campus catalog and says why.

Setup (development works on `localhost` without Swiggy approval; production needs [Swiggy's approval](https://mcp.swiggy.com/builders/access/) and an allow-listed redirect URI):

```powershell
npx supabase db push                                   # adds swiggy_connections / swiggy_oauth_sessions
$key = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
npx supabase secrets set SWIGGY_TOKEN_KEY=$key SWIGGY_REDIRECT_URI=https://swiggy-delta-jet.vercel.app/budgeter
npx supabase functions deploy swiggy-mcp
```

Use `http://localhost:5173/budgeter` for local development instead. The production callback must be allow-listed by Swiggy.

Then open **AI Food Budgeter → Connect Swiggy**, sign in, and switch on "Use live Swiggy menu".

| Secret | Purpose |
| --- | --- |
| `SWIGGY_TOKEN_KEY` (required) | 32 random bytes, base64. Encrypts stored Swiggy tokens. Losing it means users must reconnect. |
| `SWIGGY_REDIRECT_URI` (required) | Exactly `<your app URL>/budgeter`. Must be allow-listed by Swiggy (`http://localhost` is allowed for development). |
| `SWIGGY_MCP_URL` | Defaults to `https://mcp.swiggy.com/food`. |
| `SWIGGY_CLIENT_ID` / `SWIGGY_CLIENT_SECRET` | Only if Swiggy gives you a fixed client; otherwise the function registers itself (Dynamic Client Registration). |
| `SWIGGY_TOOL_SEARCH` | Exact name of the search tool if automatic detection picks the wrong one. |
| `SWIGGY_EXTRA_ARGS` | Optional JSON for other required search inputs. The function looks up the connected user's resolved default Swiggy address automatically when needed. |
| `SWIGGY_PRICE_DIVISOR` | `100` if Swiggy returns prices in paise. |

**Not verified against the live service.** This was built from Swiggy's public documentation and tested against a mock MCP server (OAuth, SSE and JSON responses, token refresh, encryption, single-use state, read-only guarantee). Swiggy's real tool names, required inputs (for example a delivery address) and response format are discovered at runtime, so the first real connection may need `SWIGGY_TOOL_SEARCH`, `SWIGGY_EXTRA_ARGS` or `SWIGGY_PRICE_DIVISOR`. To see what Swiggy offers once connected, run `await supabase.functions.invoke('swiggy-mcp', { body: { action: 'tools' } })` in the browser console. If the search tool needs something the function cannot fill, the app shows a "setup required" message instead of guessing.

Swiggy's terms apply: do not hide the Swiggy brand, do not alter prices or ranking claims, and do not store or reuse Swiggy data beyond what the terms allow. At the time of writing Swiggy orders are cash-on-delivery only and cannot be cancelled, which is another reason this integration never places orders.

## Technology and structure

| Technology | Purpose |
| --- | --- |
| React, TypeScript and Vite | Frontend application and development/build tooling |
| Tailwind CSS and application styles | Responsive presentation |
| React Router | Client-side navigation |
| TanStack Query | Server-state caching and invalidation |
| React Hook Form and Zod | Form handling and validation |
| Supabase Auth and PostgreSQL | Authentication and application data |
| Row Level Security | Database access protection |
| Supabase Realtime | Supported live data updates |
| Supabase Edge Functions | Server-side recommendations |
| OpenAI API | Optional recommendation provider |

Key files:

- [`src/App.tsx`](./src/App.tsx) — application shell, navigation, discovery, account views and Campus Mode.
- [`src/lib/catalog.ts`](./src/lib/catalog.ts) — demo and Supabase catalog, cart, order and recommendation access.
- [`src/lib/cart.ts`](./src/lib/cart.ts) — cart calculations, add-on selections and item grouping.
- [`src/lib/promptParser.ts`](./src/lib/promptParser.ts) — turns a free-text craving into budget, time, diet, spice and dish keywords.
- [`src/lib/recommendation.ts`](./src/lib/recommendation.ts) — constraint filtering and keyword ranking used by the Budgeter.
- [`supabase/functions/swiggy-mcp/`](./supabase/functions/swiggy-mcp/index.ts) and [`_shared/swiggyMcp.ts`](./supabase/functions/_shared/swiggyMcp.ts) — optional read-only Swiggy MCP bridge (OAuth + PKCE, MCP client, encrypted token storage).
- [`src/lib/swiggyLive.ts`](./src/lib/swiggyLive.ts) — browser side of the Swiggy bridge; live dishes are read-only.
- [`ml-service/`](./ml-service/) — optional FastAPI TF-IDF recommender, its training script and pytest suite.
- [`src/lib/supabase.ts`](./src/lib/supabase.ts) — Supabase client setup and public environment validation.
- [`supabase/migrations/`](./supabase/migrations/) — schema, policies, sample data and database functions.
- [`supabase/functions/recommendations/`](./supabase/functions/recommendations/) — recommendation Edge Function.

### Database migrations

Apply migrations in order with `npx supabase db push`:

| Migration | Purpose |
| --- | --- |
| `202612060001_initial_schema.sql` | Core schema, database functions and RLS policies. |
| `202612060002_demo_seed.sql` | Bennett University / D Block sample campus, fictional restaurants and demo data. |
| `202612060003_discovery_catalog.sql` | Discovery catalog fields, Realtime publication entries and additional sample menu items. |
| `202612190001_customer_account.sql` | Authenticated default-address function. |
| `202612190002_menu_customizations.sql` | Menu add-ons, cart synchronization and server-priced order support. |
| `202612190003_bennett_university_campus.sql` | Updates existing seeded campus and hostel rows to Bennett University and D Block. |
| `202612190004_restaurant_discovery.sql` | RLS-respecting restaurant discovery with combined filters, sorting and pagination. |
| `202612210001_desserts_and_drinks.sql` | Ten sample desserts, sweets and drinks (ids 23–32) with their menu categories. |
| `202612220001_swiggy_connections.sql` | Encrypted Swiggy MCP token storage; RLS on with no client policies (service role only). |

## 🔐 Security and data handling

- User-owned profiles, addresses, carts, orders, budgets, spending records and notifications are protected by RLS.
- Restaurant writes require an authorized staff assignment or administrator role.
- The order function validates menu availability, selected add-ons and coupon eligibility, and calculates prices from current database values.
- Order status changes are authorization-checked. Realtime status updates do not imply courier location or GPS tracking.
- The frontend uses only the Supabase public anon key; privileged credentials belong on trusted servers or in Supabase Function secrets.
- The application does not collect payment-card details or use payment-provider credentials.

## Quality checks

Run the project checks before submitting changes:

```powershell
npm run test
npm run lint
npm run build
cd ml-service ; pytest
```

The same checks run in GitHub Actions (`.github/workflows/ci.yml`).

## ⚠️ Current limitations

KuchKhaaye is a student-focused prototype, not a live commercial food-delivery service.

| Area | Current status |
| --- | --- |
| Restaurant and menu data | Five fictional sample restaurants and 32 illustrative menu items. Desserts and drinks have no dish photo yet and show their restaurant's image. |
| Discovery | Server-side filters, sorting and pagination in Supabase mode; local demo uses sample data. |
| Images | Remote Unsplash URLs; partner image-upload tools are not implemented. |
| Checkout | Simulated locally; Supabase mode creates server-priced orders. No payment is collected. |
| Order experience | Supported database status updates and Realtime; no courier dispatch or GPS tracking. |
| Partner/admin tools | Restaurant partner and administrator dashboard interfaces are not implemented. |
| Reviews | Review interface is not implemented. |
| Campus Drops | Create, join and leave are supported; batching, contributions, calculated savings, invitations, expiry and participant Realtime are outstanding. |
| AI Budgeter | Catalog-based recommendations and deterministic fallback; group recommendations and broader structured preference support are outstanding. |
| Hostel Hours | Uses menu tags and restaurant open status, not configured schedules or geospatial delivery-radius calculations. |
| Mess Escape | Mess menus can be queried by campus and day; dedicated mess-manager tooling is not available. |
| Spending | A spending tracker, not a financial or stored-value wallet. |
| Swiggy live menu | Optional and read-only. Built from Swiggy's documentation and tested against a mock server only; needs your own Swiggy access, secrets and a first real connection to confirm tool names and inputs. |
| ML service | Optional; trained on the 32 sample dishes. A dish added later is only recommended after it is added to the catalog **and** `foods_features.csv` and `python train.py` is re-run. |
| Automated browser testing | End-to-end browser tests are not currently included. |

In Supabase mode, Home loads paginated restaurant summaries. Menu-dependent screens load catalog data as needed. Restaurant fulfilment, courier dispatch, GPS, real inventory integrations and payment processing must not be assumed.

---

**KuchKhaaye · Campus Mode**

*Good food. Smart budgets. Better campus life.* 💛
