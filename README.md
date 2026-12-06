# KuchKhaaye · Campus Mode

KuchKhaaye is a student-focused food discovery and ordering prototype for a fictional Northstar University campus. Its customer experience uses an original visual identity and common food-delivery patterns; it is not affiliated with Swiggy and does not use Swiggy assets or APIs.

The project has two explicitly labelled operating modes:

| Mode | What works | What is simulated or unavailable |
| --- | --- | --- |
| **Local demo** | Restaurant discovery, search, filters, menus, browser-persisted cart, Campus Mode tools and a sample coupon | Catalog is sample data; checkout and order tracking do not contact restaurants, couriers or payment providers |
| **Supabase development** | Supabase Auth, PostgreSQL catalog/profile/cart, server-priced order creation, order history, authorized status updates and Realtime catalog/order updates | Payment collection, courier dispatch/GPS and several manager/admin tools are not implemented |

The sample campus contains **five fictional restaurants and 22 menu items**. Fictional status, campus distances, ratings and sample imagery are for demonstration only.

## Get started

### Requirements

- Node.js 20.19+ or 22.12+
- npm
- Optional: a Supabase project and the Supabase CLI

### Run the local demo

```powershell
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Leave the Supabase variables unset to stay in local demo mode. The interface labels simulated checkout and tracking; no order is sent to a restaurant.

### Run with Supabase

1. Copy the environment template:

   ```powershell
   Copy-Item .env.example .env.local
   ```

2. Set these values in `.env.local` using your Supabase project's API settings:

   ```dotenv
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_KEY
   ```

   Both values are needed to enable Supabase mode. They are public browser configuration; **never** put a service-role key or other secret in a `VITE_` variable.

3. Apply the database migrations:

   ```powershell
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase db push
   ```

   Migrations create the relational schema, Row Level Security policies, fictional seed catalog, Storage bucket permissions, Realtime publication entries and trusted database functions.

4. In the Supabase dashboard, configure Auth email confirmation and redirect URLs for `http://localhost:5173` and your deployed site.

5. (Optional) Deploy the authenticated recommendation function:

   ```powershell
   npx supabase functions deploy recommendations
   ```

   It uses deterministic catalog ranking by default. To enable the optional OpenAI provider, set `OPENAI_API_KEY` as a **Supabase function secret**, not a frontend variable:

   ```powershell
   npx supabase secrets set OPENAI_API_KEY=YOUR_PROVIDER_KEY
   npx supabase secrets set OPENAI_MODEL=YOUR_MODEL
   ```

   The function validates recommendations against eligible database item IDs. Without provider credentials, recommendations use the deterministic fallback.

6. To grant manager or administrator access, create the Auth user first and then assign the required profile role or `restaurant_staff` record using a trusted project-admin process. Never expose a database service-role credential to the browser.

## Product flows

- **Restaurant discovery:** search restaurants, dishes, cuisines and categories; review suggestions/history, browse food categories and curated rows, and combine rating, delivery-time, price, veg, offer and campus-deal filters. Supabase mode reads the catalog from PostgreSQL and refreshes cached availability when Realtime changes arrive.
- **Restaurant menus:** open a restaurant detail route, search its menu, filter categories or vegetarian items, and add/remove quantities in the cart.
- **Campus Mode:** AI Food Budgeter, budget/spending tracker, Hostel Hours, Campus Drops and Mess Escape are reachable from discovery and their dedicated views. Campus Drops supports authenticated create/join/leave RPCs in Supabase mode.
- **Ordering:** the local checkout is explicitly simulated. In Supabase mode, authenticated checkout sends item IDs and quantities to a database function that recalculates current prices, validates availability/coupons, and creates the order and status history transactionally.
- **Order tracking:** Supabase order status updates are authorized and delivered through Realtime. Local demo tracking is illustrative only; it does not claim GPS or courier integration.

## Architecture

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, React Router and TanStack Query.
- [`src/App.tsx`](./src/App.tsx): application shell, discovery, customer views, cart, checkout and tracking.
- [`src/lib/catalog.ts`](./src/lib/catalog.ts): sample catalog, Supabase catalog/cart/order access and recommendation integration.
- [`src/lib/supabase.ts`](./src/lib/supabase.ts): public environment validation and optional Supabase client.
- **Database:** PostgreSQL migrations in [`supabase/migrations`](./supabase/migrations) define profiles, campuses, restaurants, menus, carts, orders, budgets, drops, mess menus and related records.
- **Server-side recommendations:** [`supabase/functions/recommendations`](./supabase/functions/recommendations) reads optional provider credentials only from the Edge Function environment.

## Environment variables

| Variable | Where | Required | Purpose |
| --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | `.env.local` | For Supabase mode | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | `.env.local` | For Supabase mode | Public/anon browser key, protected by RLS |
| `OPENAI_API_KEY` | Supabase Function secret | No | Optional AI provider key; never expose to the frontend |
| `OPENAI_MODEL` | Supabase Function secret | No | Optional model override |

No payment-provider credentials are used. The application does not collect or store raw payment credentials.

## Quality checks

```powershell
npm run test
npm run lint
npm run build
```

## Security, data and known limitations

- User-accessible tables use RLS. Private profile, address, cart, order, spending and notification data is scoped to the signed-in user; restaurant writes require an authorized staff record or administrator role.
- Order totals are calculated from current database prices inside the `create_order` transaction. Order status transitions use an authorization-checked function.
- Discovery filters currently run against the cached catalog returned by Supabase; “Show more” reveals more cached results rather than requesting another server page.
- Images use remote Unsplash URLs. The Storage bucket and policies are configured, but restaurant managers do not yet have an image-upload interface.
- Per-item customizations are represented in the schema but are not connected to the customer menu/cart flow. Restaurant/admin dashboards, review UI, saved-address management, notification center and browser end-to-end tests are also outstanding.
- Campus Drops does not yet batch restaurant orders, account contributions/savings, send invitations or automatically expire records. Participant counts refresh periodically rather than through Realtime.
- The student budget view is a spending tracker, not a stored-value wallet. Payments, courier dispatch and GPS tracking are not integrated.
- Hostel Hours uses menu tags and restaurant open status; time-based schedules and geospatial delivery-radius calculations are not configured. Mess menus can be queried by campus/day, but dedicated mess-manager tooling is not available.
- Supabase credentials were not provided for this workspace. Review and test migrations against a disposable Supabase project before production; configure backups, monitoring and provider policies before launch.
