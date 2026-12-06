create extension if not exists pgcrypto;

create table public.campuses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  city text not null,
  created_at timestamptz not null default now()
);

create table public.hostels (
  id uuid primary key default gen_random_uuid(),
  campus_id uuid not null references public.campuses(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (campus_id, name)
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role text not null default 'customer' check (role in ('customer', 'restaurant_manager', 'admin')),
  campus_id uuid references public.campuses(id) on delete set null,
  hostel_id uuid references public.hostels(id) on delete set null,
  room text,
  dietary_preferences text[] not null default '{}',
  monthly_food_budget integer not null default 3000 check (monthly_food_budget >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  label text not null,
  line text not null,
  campus_id uuid references public.campuses(id) on delete set null,
  hostel_id uuid references public.hostels(id) on delete set null,
  room text,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.restaurants (
  id uuid primary key default gen_random_uuid(),
  campus_id uuid references public.campuses(id) on delete set null,
  name text not null,
  description text not null default '',
  cuisine text not null,
  image_url text,
  rating numeric(2,1) not null default 0 check (rating between 0 and 5),
  average_delivery_minutes integer not null default 30 check (average_delivery_minutes > 0),
  is_open boolean not null default true,
  is_fictional boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.restaurant_staff (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (restaurant_id, user_id)
);

create table public.menu_categories (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  unique (restaurant_id, name)
);

create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  category_id uuid references public.menu_categories(id) on delete set null,
  name text not null,
  description text not null default '',
  price integer not null check (price >= 0),
  image_url text,
  dietary_type text not null default 'vegetarian' check (dietary_type in ('vegetarian', 'vegan', 'non_vegetarian', 'egg')),
  tags text[] not null default '{}',
  is_available boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.item_customizations (
  id uuid primary key default gen_random_uuid(),
  menu_item_id uuid not null references public.menu_items(id) on delete cascade,
  name text not null,
  additional_price integer not null default 0 check (additional_price >= 0),
  is_required boolean not null default false
);

create table public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  updated_at timestamptz not null default now()
);

create table public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts(id) on delete cascade,
  menu_item_id uuid not null references public.menu_items(id),
  quantity integer not null check (quantity between 1 and 50),
  customizations jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (cart_id, menu_item_id, customizations)
);

create table public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  discount_type text not null check (discount_type in ('fixed', 'percent')),
  discount_value integer not null check (discount_value > 0),
  minimum_order integer not null default 0 check (minimum_order >= 0),
  is_active boolean not null default true,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  address_id uuid references public.addresses(id) on delete set null,
  status text not null default 'placed' check (status in ('placed','confirmed','preparing','ready_for_pickup','out_for_delivery','delivered','cancelled')),
  subtotal integer not null check (subtotal >= 0),
  delivery_fee integer not null default 0 check (delivery_fee >= 0),
  tax integer not null default 0 check (tax >= 0),
  discount integer not null default 0 check (discount >= 0),
  total integer not null check (total >= 0),
  coupon_id uuid references public.coupons(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  menu_item_id uuid references public.menu_items(id) on delete set null,
  item_name text not null,
  unit_price integer not null check (unit_price >= 0),
  quantity integer not null check (quantity between 1 and 50),
  customizations jsonb not null default '[]'::jsonb
);

create table public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  status text not null,
  changed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  provider text not null,
  provider_reference text,
  status text not null default 'pending' check (status in ('pending','authorized','captured','failed','refunded')),
  amount integer not null check (amount >= 0),
  created_at timestamptz not null default now()
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  rating integer not null check (rating between 1 and 5),
  comment text not null default '',
  created_at timestamptz not null default now(),
  unique (user_id, order_id)
);

create table public.student_budgets (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  monthly_limit integer not null check (monthly_limit >= 0),
  weekly_limit integer check (weekly_limit is null or weekly_limit >= 0),
  updated_at timestamptz not null default now()
);

create table public.spending_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  amount integer not null check (amount <> 0),
  category text not null default 'food',
  description text not null,
  created_at timestamptz not null default now()
);

create table public.campus_drops (
  id uuid primary key default gen_random_uuid(),
  campus_id uuid not null references public.campuses(id) on delete cascade,
  hostel_id uuid references public.hostels(id) on delete set null,
  host_user_id uuid not null references public.profiles(id),
  title text not null,
  destination text not null,
  cutoff_at timestamptz not null,
  delivery_window timestamptz not null,
  target_participants integer not null default 5 check (target_participants > 0),
  status text not null default 'open' check (status in ('open','completed','expired','cancelled')),
  created_at timestamptz not null default now()
);

create table public.campus_drop_participants (
  drop_id uuid not null references public.campus_drops(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  contribution integer not null default 0 check (contribution >= 0),
  joined_at timestamptz not null default now(),
  primary key (drop_id, user_id)
);

create table public.mess_menus (
  id uuid primary key default gen_random_uuid(),
  campus_id uuid not null references public.campuses(id) on delete cascade,
  day date not null,
  meal_type text not null check (meal_type in ('breakfast','lunch','snacks','dinner')),
  dishes text[] not null default '{}',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (campus_id, day, meal_type)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.recommendation_rate_limits (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0 check (request_count >= 0)
);

create index restaurants_campus_open_idx on public.restaurants(campus_id, is_open);
create index menu_items_restaurant_available_idx on public.menu_items(restaurant_id, is_available);
create index orders_user_created_idx on public.orders(user_id, created_at desc);
create index orders_status_idx on public.orders(status);
create index spending_user_created_idx on public.spending_transactions(user_id, created_at desc);
create index drops_status_cutoff_idx on public.campus_drops(status, cutoff_at);
create index notifications_user_created_idx on public.notifications(user_id, created_at desc);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = pg_catalog, public
as $$ select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;

create or replace function public.manages_restaurant(target_restaurant uuid)
returns boolean language sql stable security definer set search_path = pg_catalog, public
as $$ select exists (select 1 from public.restaurant_staff where restaurant_id = target_restaurant and user_id = auth.uid()) $$;

create or replace function public.manages_order(target_order uuid)
returns boolean language sql stable security definer set search_path = pg_catalog, public
as $$
  select exists (
    select 1 from public.order_items oi
    join public.menu_items mi on mi.id = oi.menu_item_id
    where oi.order_id = target_order and public.manages_restaurant(mi.restaurant_id)
  )
$$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  return new;
end;
$$;

create or replace function public.prevent_profile_role_escalation()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is not null and new.role is distinct from old.role and not public.is_admin() then
    raise exception 'Only an administrator can change account roles';
  end if;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create trigger protect_profile_role
  before update on public.profiles
  for each row execute procedure public.prevent_profile_role_escalation();

alter table public.campuses enable row level security;
alter table public.hostels enable row level security;
alter table public.profiles enable row level security;
alter table public.addresses enable row level security;
alter table public.restaurants enable row level security;
alter table public.restaurant_staff enable row level security;
alter table public.menu_categories enable row level security;
alter table public.menu_items enable row level security;
alter table public.item_customizations enable row level security;
alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.coupons enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;
alter table public.payments enable row level security;
alter table public.reviews enable row level security;
alter table public.student_budgets enable row level security;
alter table public.spending_transactions enable row level security;
alter table public.campus_drops enable row level security;
alter table public.campus_drop_participants enable row level security;
alter table public.mess_menus enable row level security;
alter table public.notifications enable row level security;
alter table public.recommendation_rate_limits enable row level security;

create policy "campuses are discoverable" on public.campuses for select using (true);
create policy "admins manage campuses" on public.campuses for all using (public.is_admin()) with check (public.is_admin());
create policy "hostels are discoverable" on public.hostels for select using (true);
create policy "admins manage hostels" on public.hostels for all using (public.is_admin()) with check (public.is_admin());
create policy "profiles visible to self or admin" on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy "users update own profile" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
create policy "admins manage profiles" on public.profiles for all using (public.is_admin()) with check (public.is_admin());
create policy "users manage own addresses" on public.addresses for all using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
create policy "restaurants discoverable" on public.restaurants for select using (true);
create policy "restaurant managers update assigned restaurants" on public.restaurants for update using (public.manages_restaurant(id) or public.is_admin()) with check (public.manages_restaurant(id) or public.is_admin());
create policy "admins insert restaurants" on public.restaurants for insert with check (public.is_admin());
create policy "admins delete restaurants" on public.restaurants for delete using (public.is_admin());
create policy "staff view own assignments" on public.restaurant_staff for select using (user_id = auth.uid() or public.is_admin());
create policy "admins manage restaurant staff" on public.restaurant_staff for all using (public.is_admin()) with check (public.is_admin());
create policy "categories are discoverable" on public.menu_categories for select using (true);
create policy "managers manage categories" on public.menu_categories for all using (public.manages_restaurant(restaurant_id) or public.is_admin()) with check (public.manages_restaurant(restaurant_id) or public.is_admin());
create policy "available menu items are discoverable" on public.menu_items for select using (is_available or public.manages_restaurant(restaurant_id) or public.is_admin());
create policy "managers manage menu items" on public.menu_items for all using (public.manages_restaurant(restaurant_id) or public.is_admin()) with check (public.manages_restaurant(restaurant_id) or public.is_admin());
create policy "customizations are discoverable" on public.item_customizations for select using (true);
create policy "managers manage item customizations" on public.item_customizations for all using (exists (select 1 from public.menu_items m where m.id = menu_item_id and public.manages_restaurant(m.restaurant_id)) or public.is_admin()) with check (exists (select 1 from public.menu_items m where m.id = menu_item_id and public.manages_restaurant(m.restaurant_id)) or public.is_admin());
create policy "users manage own carts" on public.carts for all using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
create policy "users manage items in own carts" on public.cart_items for all using (exists (select 1 from public.carts c where c.id = cart_id and c.user_id = auth.uid()) or public.is_admin()) with check (exists (select 1 from public.carts c where c.id = cart_id and c.user_id = auth.uid()) or public.is_admin());
create policy "active coupons are discoverable" on public.coupons for select using (is_active and (expires_at is null or expires_at > now()) or public.is_admin());
create policy "admins manage coupons" on public.coupons for all using (public.is_admin()) with check (public.is_admin());
create policy "customers and assigned restaurants view orders" on public.orders for select using (user_id = auth.uid() or public.manages_order(public.orders.id) or public.is_admin());
create policy "order creation only via trusted function" on public.orders for insert with check (false);
create policy "customers and assigned restaurants view order items" on public.order_items for select using (exists (select 1 from public.orders o where o.id = order_id and (o.user_id = auth.uid() or public.is_admin())) or exists (select 1 from public.menu_items mi where mi.id = menu_item_id and public.manages_restaurant(mi.restaurant_id)));
create policy "order items only via trusted function" on public.order_items for insert with check (false);
create policy "participants and managers view order history" on public.order_status_history for select using (exists (select 1 from public.orders o where o.id = public.order_status_history.order_id and o.user_id = auth.uid()) or public.is_admin() or public.manages_order(public.order_status_history.order_id));
create policy "history only via trusted function" on public.order_status_history for insert with check (false);
create policy "order owners see payment status" on public.payments for select using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()) or public.is_admin());
create policy "payments only via trusted server" on public.payments for all using (public.is_admin()) with check (public.is_admin());
create policy "review owners and admins can read reviews" on public.reviews for select using (user_id = auth.uid() or public.is_admin());
create policy "users create own reviews" on public.reviews for insert with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.orders o
    where o.id = public.reviews.order_id and o.user_id = auth.uid() and o.status = 'delivered'
      and exists (
        select 1 from public.order_items oi join public.menu_items mi on mi.id = oi.menu_item_id
        where oi.order_id = o.id and mi.restaurant_id = public.reviews.restaurant_id
      )
  )
);
create policy "users update own reviews" on public.reviews for update using (user_id = auth.uid()) with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.orders o
    where o.id = public.reviews.order_id and o.user_id = auth.uid() and o.status = 'delivered'
      and exists (
        select 1 from public.order_items oi join public.menu_items mi on mi.id = oi.menu_item_id
        where oi.order_id = o.id and mi.restaurant_id = public.reviews.restaurant_id
      )
  )
);
create policy "users manage own budget" on public.student_budgets for all using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
create policy "users view own spending" on public.spending_transactions for select using (user_id = auth.uid() or public.is_admin());
create policy "spending written via trusted function" on public.spending_transactions for insert with check (false);
create policy "campus members discover their drops" on public.campus_drops for select using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.campus_id = public.campus_drops.campus_id) or public.is_admin());
create policy "drop creation only via trusted function" on public.campus_drops for insert with check (false);
create policy "admins manage drop records" on public.campus_drops for update using (public.is_admin()) with check (public.is_admin());
create policy "participants and admins view own participation" on public.campus_drop_participants for select using (user_id = auth.uid() or public.is_admin());
create policy "participants only through join function" on public.campus_drop_participants for insert with check (false);
create policy "users leave own drop before cutoff" on public.campus_drop_participants for delete using (user_id = auth.uid() and exists (select 1 from public.campus_drops d where d.id = drop_id and d.status = 'open' and d.cutoff_at > now()));
create policy "mess menus discoverable" on public.mess_menus for select using (true);
create policy "campus members add mess menus" on public.mess_menus for insert with check (created_by = auth.uid() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.campus_id = public.mess_menus.campus_id));
create policy "authors or admins update mess menus" on public.mess_menus for update using (created_by = auth.uid() or public.is_admin()) with check ((created_by = auth.uid() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.campus_id = public.mess_menus.campus_id)) or public.is_admin());
create policy "users see own notifications" on public.notifications for select using (user_id = auth.uid() or public.is_admin());
create policy "users mark own notifications read" on public.notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "notifications created by trusted functions" on public.notifications for insert with check (false);

create or replace function public.consume_recommendation_request()
returns boolean language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  v_count integer;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  insert into public.recommendation_rate_limits(user_id, window_started_at, request_count)
  values (auth.uid(), now(), 1)
  on conflict (user_id) do update set
    request_count = case
      when recommendation_rate_limits.window_started_at < now() - interval '1 minute' then 1
      else recommendation_rate_limits.request_count + 1
    end,
    window_started_at = case
      when recommendation_rate_limits.window_started_at < now() - interval '1 minute' then now()
      else recommendation_rate_limits.window_started_at
    end
  returning request_count into v_count;
  return v_count <= 20;
end;
$$;

create or replace function public.create_order(
  p_address_id uuid,
  p_items jsonb,
  p_coupon_code text default null
)
returns uuid language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  v_order_id uuid := gen_random_uuid();
  v_subtotal integer;
  v_delivery integer := 20;
  v_tax integer;
  v_discount integer := 0;
  v_total integer;
  v_coupon_id uuid;
  v_coupon public.coupons%rowtype;
  v_item record;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Order must include items'; end if;
  if not exists (select 1 from public.addresses where id = p_address_id and user_id = auth.uid()) then raise exception 'Invalid delivery address'; end if;
  if exists (
    select 1 from jsonb_to_recordset(p_items) as entry(menu_item_id uuid, quantity integer)
    where entry.menu_item_id is null or entry.quantity is null or entry.quantity not between 1 and 50
  ) then raise exception 'Invalid order item or quantity'; end if;
  if (
    select count(distinct mi.restaurant_id)
    from jsonb_to_recordset(p_items) as entry(menu_item_id uuid, quantity integer)
    join public.menu_items mi on mi.id = entry.menu_item_id
  ) > 1 then raise exception 'Place separate orders for each restaurant'; end if;

  select sum(mi.price * (entry.quantity)::integer) into v_subtotal
  from jsonb_to_recordset(p_items) as entry(menu_item_id uuid, quantity integer)
  join public.menu_items mi on mi.id = entry.menu_item_id
  join public.restaurants r on r.id = mi.restaurant_id
  where mi.is_available and r.is_open and entry.quantity between 1 and 50;
  if v_subtotal is null or v_subtotal <= 0 then raise exception 'Items unavailable or invalid'; end if;

  if (select count(*) from jsonb_to_recordset(p_items) as entry(menu_item_id uuid, quantity integer)) <>
     (select count(*) from jsonb_to_recordset(p_items) as entry(menu_item_id uuid, quantity integer)
      join public.menu_items mi on mi.id = entry.menu_item_id
      join public.restaurants r on r.id = mi.restaurant_id
      where mi.is_available and r.is_open) then
    raise exception 'One or more items are unavailable';
  end if;

  if p_coupon_code is not null then
    select * into v_coupon from public.coupons where upper(code) = upper(p_coupon_code) and is_active and (expires_at is null or expires_at > now()) for update;
    if not found or v_subtotal < v_coupon.minimum_order then raise exception 'Coupon is invalid or does not meet minimum order'; end if;
    v_coupon_id := v_coupon.id;
    v_discount := least(v_subtotal, case when v_coupon.discount_type = 'percent' then (v_subtotal * v_coupon.discount_value / 100) else v_coupon.discount_value end);
  end if;

  v_tax := round(v_subtotal * 0.05);
  v_total := greatest(0, v_subtotal + v_delivery + v_tax - v_discount);
  insert into public.orders(id, user_id, address_id, subtotal, delivery_fee, tax, discount, total, coupon_id)
  values (v_order_id, auth.uid(), p_address_id, v_subtotal, v_delivery, v_tax, v_discount, v_total, v_coupon_id);

  for v_item in
    select mi.id, mi.name, mi.price, entry.quantity::integer as quantity
    from jsonb_to_recordset(p_items) as entry(menu_item_id uuid, quantity integer)
    join public.menu_items mi on mi.id = entry.menu_item_id
  loop
    insert into public.order_items(order_id, menu_item_id, item_name, unit_price, quantity)
    values (v_order_id, v_item.id, v_item.name, v_item.price, v_item.quantity);
  end loop;

  insert into public.order_status_history(order_id, status, changed_by) values (v_order_id, 'placed', auth.uid());
  insert into public.spending_transactions(user_id, order_id, amount, description) values (auth.uid(), v_order_id, v_total, 'Food order');
  return v_order_id;
end;
$$;

create or replace function public.join_campus_drop(p_drop_id uuid)
returns void language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not exists (
    select 1 from public.campus_drops d
    join public.profiles profile on profile.id = auth.uid() and profile.campus_id = d.campus_id
    where d.id = p_drop_id and d.status = 'open' and d.cutoff_at > now()
  ) then
    raise exception 'This campus drop is no longer open';
  end if;
  insert into public.campus_drop_participants(drop_id, user_id) values (p_drop_id, auth.uid())
  on conflict (drop_id, user_id) do nothing;
end;
$$;

create or replace function public.list_campus_drops()
returns table (
  id uuid,
  title text,
  destination text,
  cutoff_at timestamptz,
  delivery_window timestamptz,
  target_participants integer,
  status text,
  participant_count bigint,
  joined boolean
)
language plpgsql stable security definer set search_path = pg_catalog, public
as $$
declare
  v_campus_id uuid;
begin
  select campus_id into v_campus_id from public.profiles where profiles.id = auth.uid();
  if auth.uid() is null or v_campus_id is null then raise exception 'Choose a campus before browsing drops'; end if;
  return query
    select d.id, d.title, d.destination, d.cutoff_at, d.delivery_window, d.target_participants, d.status,
      count(p.user_id), coalesce(bool_or(p.user_id = auth.uid()), false)
    from public.campus_drops d
    left join public.campus_drop_participants p on p.drop_id = d.id
    where d.campus_id = v_campus_id and d.status = 'open' and d.cutoff_at > now()
    group by d.id
    order by d.cutoff_at;
end;
$$;

create or replace function public.create_campus_drop(
  p_title text,
  p_destination text,
  p_cutoff_at timestamptz,
  p_delivery_window timestamptz,
  p_target_participants integer default 5,
  p_hostel_id uuid default null
)
returns uuid language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  v_campus_id uuid;
  v_drop_id uuid := gen_random_uuid();
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select campus_id into v_campus_id from public.profiles where profiles.id = auth.uid();
  if v_campus_id is null then raise exception 'Choose a campus in your profile first'; end if;
  if length(trim(p_title)) not between 4 and 80 or length(trim(p_destination)) not between 3 and 160 then
    raise exception 'Drop title or destination is invalid';
  end if;
  if p_cutoff_at <= now() or p_delivery_window <= p_cutoff_at or p_target_participants not between 2 and 200 then
    raise exception 'Drop schedule or minimum participation is invalid';
  end if;
  if p_hostel_id is not null and not exists (select 1 from public.hostels h where h.id = p_hostel_id and h.campus_id = v_campus_id) then
    raise exception 'Hostel does not belong to your campus';
  end if;
  insert into public.campus_drops(id, campus_id, hostel_id, host_user_id, title, destination, cutoff_at, delivery_window, target_participants)
  values (v_drop_id, v_campus_id, p_hostel_id, auth.uid(), trim(p_title), trim(p_destination), p_cutoff_at, p_delivery_window, p_target_participants);
  insert into public.campus_drop_participants(drop_id, user_id) values (v_drop_id, auth.uid());
  return v_drop_id;
end;
$$;

create or replace function public.leave_campus_drop(p_drop_id uuid)
returns void language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  delete from public.campus_drop_participants p
  using public.campus_drops d
  where p.drop_id = d.id and p.drop_id = p_drop_id and p.user_id = auth.uid()
    and d.status = 'open' and d.cutoff_at > now();
  if not found then raise exception 'Cannot leave this campus drop'; end if;
end;
$$;

create or replace function public.replace_cart_items(p_items jsonb)
returns void language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  v_cart_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if jsonb_typeof(p_items) <> 'array' then raise exception 'Cart must be a list'; end if;
  if exists (
    select 1 from jsonb_to_recordset(p_items) as entry(menu_item_id uuid, quantity integer)
    left join public.menu_items mi on mi.id = entry.menu_item_id
    left join public.restaurants r on r.id = mi.restaurant_id
    where entry.menu_item_id is null or entry.quantity is null or entry.quantity not between 1 and 50
      or mi.id is null or not mi.is_available or not r.is_open
  ) then raise exception 'Cart contains an unavailable item or invalid quantity'; end if;

  insert into public.carts(user_id) values (auth.uid())
  on conflict (user_id) do update set updated_at = now()
  returning id into v_cart_id;
  delete from public.cart_items where cart_id = v_cart_id;
  insert into public.cart_items(cart_id, menu_item_id, quantity)
  select v_cart_id, entry.menu_item_id, entry.quantity
  from jsonb_to_recordset(p_items) as entry(menu_item_id uuid, quantity integer);
end;
$$;

create or replace function public.update_order_status(p_order_id uuid, p_status text)
returns void language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  v_order public.orders%rowtype;
  v_authorized_manager boolean;
  v_allowed boolean := false;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;

  select exists (
    select 1 from public.order_items oi
    join public.menu_items mi on mi.id = oi.menu_item_id
    where oi.order_id = p_order_id and public.manages_restaurant(mi.restaurant_id)
  ) or public.is_admin() into v_authorized_manager;

  if p_status = 'cancelled' then
    v_allowed := (v_order.user_id = auth.uid() and v_order.status in ('placed','confirmed'))
      or (v_authorized_manager and v_order.status in ('placed','confirmed'));
  elsif v_authorized_manager then
    v_allowed := (v_order.status = 'placed' and p_status = 'confirmed')
      or (v_order.status = 'confirmed' and p_status = 'preparing')
      or (v_order.status = 'preparing' and p_status = 'ready_for_pickup')
      or (v_order.status = 'ready_for_pickup' and p_status = 'out_for_delivery')
      or (v_order.status = 'out_for_delivery' and p_status = 'delivered');
  end if;

  if not v_allowed then raise exception 'You are not allowed to make this order status change'; end if;
  update public.orders set status = p_status, updated_at = now() where id = p_order_id;
  insert into public.order_status_history(order_id, status, changed_by) values (p_order_id, p_status, auth.uid());
  if p_status = 'cancelled' then
    insert into public.spending_transactions(user_id, order_id, amount, category, description)
    values (v_order.user_id, p_order_id, -v_order.total, 'refund', 'Cancelled order reversal');
  end if;
  insert into public.notifications(user_id, title, body)
  values (v_order.user_id, 'Order update', 'Your order status is now ' || replace(p_status, '_', ' ') || '.');
end;
$$;

grant execute on function public.create_order(uuid, jsonb, text) to authenticated;
grant execute on function public.manages_order(uuid) to authenticated;
grant execute on function public.consume_recommendation_request() to authenticated;
grant execute on function public.join_campus_drop(uuid) to authenticated;
grant execute on function public.list_campus_drops() to authenticated;
grant execute on function public.create_campus_drop(text, text, timestamptz, timestamptz, integer, uuid) to authenticated;
grant execute on function public.leave_campus_drop(uuid) to authenticated;
grant execute on function public.replace_cart_items(jsonb) to authenticated;
grant execute on function public.update_order_status(uuid, text) to authenticated;

insert into storage.buckets (id, name, public)
values ('restaurant-media', 'restaurant-media', true)
on conflict (id) do nothing;

create policy "restaurant media is publicly readable"
on storage.objects for select
using (bucket_id = 'restaurant-media');

create policy "restaurant managers upload their own media"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'restaurant-media'
  and (public.is_admin() or exists (
    select 1 from public.restaurant_staff staff
    where staff.user_id = auth.uid()
      and staff.restaurant_id::text = (storage.foldername(name))[1]
  ))
);

create policy "restaurant managers update their own media"
on storage.objects for update to authenticated
using (
  bucket_id = 'restaurant-media'
  and (public.is_admin() or exists (
    select 1 from public.restaurant_staff staff
    where staff.user_id = auth.uid()
      and staff.restaurant_id::text = (storage.foldername(name))[1]
  ))
)
with check (
  bucket_id = 'restaurant-media'
  and (public.is_admin() or exists (
    select 1 from public.restaurant_staff staff
    where staff.user_id = auth.uid()
      and staff.restaurant_id::text = (storage.foldername(name))[1]
  ))
);

create policy "restaurant managers delete their own media"
on storage.objects for delete to authenticated
using (
  bucket_id = 'restaurant-media'
  and (public.is_admin() or exists (
    select 1 from public.restaurant_staff staff
    where staff.user_id = auth.uid()
      and staff.restaurant_id::text = (storage.foldername(name))[1]
  ))
);

alter publication supabase_realtime add table public.orders;
alter publication supabase_realtime add table public.order_status_history;
alter publication supabase_realtime add table public.campus_drop_participants;
alter publication supabase_realtime add table public.notifications;
