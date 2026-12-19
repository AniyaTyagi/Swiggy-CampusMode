insert into public.item_customizations (menu_item_id, name, additional_price, is_required)
select seed.menu_item_id, seed.name, seed.additional_price, seed.is_required
from (values
  ('50000000-0000-4000-8000-000000000001'::uuid, 'Extra paneer', 35, false),
  ('50000000-0000-4000-8000-000000000002'::uuid, 'Add extra cheese', 25, false),
  ('50000000-0000-4000-8000-000000000002'::uuid, 'Add extra vegetables', 20, false)
) as seed(menu_item_id, name, additional_price, is_required)
where exists (select 1 from public.menu_items item where item.id = seed.menu_item_id)
  and not exists (
    select 1 from public.item_customizations existing
    where existing.menu_item_id = seed.menu_item_id and existing.name = seed.name
  );

create index if not exists item_customizations_menu_item_idx
  on public.item_customizations(menu_item_id);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'item_customizations'
  ) then
    alter publication supabase_realtime add table public.item_customizations;
  end if;
end;
$$;

create or replace function public.replace_cart_items(p_items jsonb)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_cart_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if jsonb_typeof(p_items) <> 'array' then raise exception 'Cart must be a list'; end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as entry(menu_item_id uuid, quantity integer, customization_ids uuid[])
    left join public.menu_items item on item.id = entry.menu_item_id
    left join public.restaurants restaurant on restaurant.id = item.restaurant_id
    where entry.menu_item_id is null or entry.quantity is null or entry.quantity not between 1 and 50
      or item.id is null or not item.is_available or not restaurant.is_open
  ) then
    raise exception 'Cart contains an unavailable item or invalid quantity';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as entry(menu_item_id uuid, quantity integer, customization_ids uuid[])
    cross join lateral unnest(coalesce(entry.customization_ids, '{}'::uuid[])) selected(customization_id)
    left join public.item_customizations customization
      on customization.id = selected.customization_id and customization.menu_item_id = entry.menu_item_id
    where customization.id is null
  ) then
    raise exception 'Cart contains an invalid item customization';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as entry(menu_item_id uuid, quantity integer, customization_ids uuid[])
    where cardinality(coalesce(entry.customization_ids, '{}'::uuid[])) <>
      (select count(distinct selected.customization_id)
       from unnest(coalesce(entry.customization_ids, '{}'::uuid[])) selected(customization_id))
  ) then
    raise exception 'Cart contains a duplicate item customization';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as entry(menu_item_id uuid, quantity integer, customization_ids uuid[])
    join public.item_customizations customization
      on customization.menu_item_id = entry.menu_item_id and customization.is_required
    where not (customization.id = any(coalesce(entry.customization_ids, '{}'::uuid[])))
  ) then
    raise exception 'Cart is missing a required item customization';
  end if;

  insert into public.carts(user_id) values (auth.uid())
  on conflict (user_id) do update set updated_at = now()
  returning id into v_cart_id;

  delete from public.cart_items where cart_id = v_cart_id;
  insert into public.cart_items(cart_id, menu_item_id, quantity, customizations)
  select v_cart_id, entry.menu_item_id, entry.quantity, to_jsonb(coalesce(entry.customization_ids, '{}'::uuid[]))
  from jsonb_to_recordset(p_items) as entry(menu_item_id uuid, quantity integer, customization_ids uuid[]);
end;
$$;

create or replace function public.create_order(
  p_address_id uuid,
  p_items jsonb,
  p_coupon_code text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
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
    select 1
    from jsonb_to_recordset(p_items) as entry(menu_item_id uuid, quantity integer, customization_ids uuid[])
    where entry.menu_item_id is null or entry.quantity is null or entry.quantity not between 1 and 50
  ) then
    raise exception 'Invalid order item or quantity';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as entry(menu_item_id uuid, quantity integer, customization_ids uuid[])
    cross join lateral unnest(coalesce(entry.customization_ids, '{}'::uuid[])) selected(customization_id)
    left join public.item_customizations customization
      on customization.id = selected.customization_id and customization.menu_item_id = entry.menu_item_id
    where customization.id is null
  ) then
    raise exception 'Order contains an invalid item customization';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as entry(menu_item_id uuid, quantity integer, customization_ids uuid[])
    where cardinality(coalesce(entry.customization_ids, '{}'::uuid[])) <>
      (select count(distinct selected.customization_id)
       from unnest(coalesce(entry.customization_ids, '{}'::uuid[])) selected(customization_id))
  ) then
    raise exception 'Order contains a duplicate item customization';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as entry(menu_item_id uuid, quantity integer, customization_ids uuid[])
    join public.item_customizations customization
      on customization.menu_item_id = entry.menu_item_id and customization.is_required
    where not (customization.id = any(coalesce(entry.customization_ids, '{}'::uuid[])))
  ) then
    raise exception 'Order is missing a required item customization';
  end if;

  if (
    select count(distinct item.restaurant_id)
    from jsonb_to_recordset(p_items) as entry(menu_item_id uuid, quantity integer, customization_ids uuid[])
    join public.menu_items item on item.id = entry.menu_item_id
  ) > 1 then
    raise exception 'Place separate orders for each restaurant';
  end if;

  select sum((item.price + coalesce(add_ons.additional_total, 0)) * entry.quantity)
  into v_subtotal
  from jsonb_to_recordset(p_items) as entry(menu_item_id uuid, quantity integer, customization_ids uuid[])
  join public.menu_items item on item.id = entry.menu_item_id
  join public.restaurants restaurant on restaurant.id = item.restaurant_id
  left join lateral (
    select sum(customization.additional_price)::integer as additional_total
    from unnest(coalesce(entry.customization_ids, '{}'::uuid[])) selected(customization_id)
    join public.item_customizations customization
      on customization.id = selected.customization_id and customization.menu_item_id = item.id
  ) add_ons on true
  where item.is_available and restaurant.is_open and entry.quantity between 1 and 50;

  if v_subtotal is null or v_subtotal <= 0 then raise exception 'Items unavailable or invalid'; end if;

  if (
    select count(*) from jsonb_to_recordset(p_items) as entry(menu_item_id uuid, quantity integer, customization_ids uuid[])
  ) <> (
    select count(*)
    from jsonb_to_recordset(p_items) as entry(menu_item_id uuid, quantity integer, customization_ids uuid[])
    join public.menu_items item on item.id = entry.menu_item_id
    join public.restaurants restaurant on restaurant.id = item.restaurant_id
    where item.is_available and restaurant.is_open
  ) then
    raise exception 'One or more items are unavailable';
  end if;

  if p_coupon_code is not null then
    select * into v_coupon from public.coupons
    where upper(code) = upper(p_coupon_code) and is_active and (expires_at is null or expires_at > now())
    for update;
    if not found or v_subtotal < v_coupon.minimum_order then raise exception 'Coupon is invalid or does not meet minimum order'; end if;
    v_coupon_id := v_coupon.id;
    v_discount := least(v_subtotal, case when v_coupon.discount_type = 'percent' then (v_subtotal * v_coupon.discount_value / 100) else v_coupon.discount_value end);
  end if;

  v_tax := round(v_subtotal * 0.05);
  v_total := greatest(0, v_subtotal + v_delivery + v_tax - v_discount);
  insert into public.orders(id, user_id, address_id, subtotal, delivery_fee, tax, discount, total, coupon_id)
  values (v_order_id, auth.uid(), p_address_id, v_subtotal, v_delivery, v_tax, v_discount, v_total, v_coupon_id);

  for v_item in
    select item.id, item.name, entry.quantity::integer as quantity,
      item.price + coalesce(add_ons.additional_total, 0) as unit_price,
      coalesce(add_ons.customization_snapshot, '[]'::jsonb) as customizations
    from jsonb_to_recordset(p_items) as entry(menu_item_id uuid, quantity integer, customization_ids uuid[])
    join public.menu_items item on item.id = entry.menu_item_id
    left join lateral (
      select sum(customization.additional_price)::integer as additional_total,
        jsonb_agg(jsonb_build_object(
          'id', customization.id,
          'name', customization.name,
          'additional_price', customization.additional_price
        ) order by customization.name) as customization_snapshot
      from unnest(coalesce(entry.customization_ids, '{}'::uuid[])) selected(customization_id)
      join public.item_customizations customization
        on customization.id = selected.customization_id and customization.menu_item_id = item.id
    ) add_ons on true
  loop
    insert into public.order_items(order_id, menu_item_id, item_name, unit_price, quantity, customizations)
    values (v_order_id, v_item.id, v_item.name, v_item.unit_price, v_item.quantity, v_item.customizations);
  end loop;

  insert into public.order_status_history(order_id, status, changed_by)
  values (v_order_id, 'placed', auth.uid());
  insert into public.spending_transactions(user_id, order_id, amount, description)
  values (auth.uid(), v_order_id, v_total, 'Food order');
  return v_order_id;
end;
$$;
