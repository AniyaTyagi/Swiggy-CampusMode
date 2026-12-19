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

The sample catalog contains **five fictional restaurants and 22 menu items**. Demo content is illustrative; it does not represent live restaurant inventory.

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

4. In the Supabase dashboard, configure email confirmation and Auth redirect URLs for `http://localhost:5173` and your deployed application.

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

The current recommendation flow supports budget-based catalog ranking, supported food preferences, a deterministic fallback and an optional server-side provider. Recommendations are not a live feed of restaurant inventory.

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
```

## ⚠️ Current limitations

KuchKhaaye is a student-focused prototype, not a live commercial food-delivery service.

| Area | Current status |
| --- | --- |
| Restaurant and menu data | Five fictional sample restaurants and 22 illustrative menu items. |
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
| Automated browser testing | End-to-end browser tests are not currently included. |

In Supabase mode, Home loads paginated restaurant summaries. Menu-dependent screens load catalog data as needed. Restaurant fulfilment, courier dispatch, GPS, real inventory integrations and payment processing must not be assumed.

---

**KuchKhaaye · Campus Mode**

*Good food. Smart budgets. Better campus life.* 💛
