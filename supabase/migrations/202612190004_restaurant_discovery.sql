create index if not exists restaurants_discovery_sort_idx
  on public.restaurants (rating desc, average_delivery_minutes, cuisine);

create index if not exists menu_items_available_price_idx
  on public.menu_items (restaurant_id, price)
  where is_available;

create or replace function public.discover_restaurants(
  p_search text default null,
  p_cuisine text default null,
  p_min_rating numeric default 0,
  p_max_delivery_minutes integer default null,
  p_max_price integer default null,
  p_vegetarian_only boolean default false,
  p_offers_only boolean default false,
  p_campus_deals_only boolean default false,
  p_sort_by text default 'relevance',
  p_page integer default 0,
  p_page_size integer default 8
)
returns table (
  id uuid,
  name text,
  description text,
  cuisine text,
  image_url text,
  rating numeric,
  average_delivery_minutes integer,
  distance_km numeric,
  is_open boolean,
  is_fictional boolean,
  min_price integer,
  max_price integer,
  is_pure_veg boolean,
  has_campus_deal boolean,
  has_offer boolean,
  matching_dishes jsonb,
  total_count bigint
)
language sql
stable
security invoker
set search_path = pg_catalog, public, pg_temp
as $function$
  with inventory as (
    select
      r.id,
      r.name,
      r.description,
      r.cuisine,
      r.image_url,
      r.rating,
      r.average_delivery_minutes,
      r.distance_km,
      r.is_open,
      r.is_fictional,
      min(mi.price) filter (where mi.is_available) as min_price,
      max(mi.price) filter (where mi.is_available) as max_price,
      coalesce(bool_and(mi.dietary_type in ('vegetarian', 'vegan'))
        filter (where mi.is_available), false) as is_pure_veg,
      coalesce(bool_or('campus-deal' = any(mi.tags))
        filter (where mi.is_available), false) as has_campus_deal,
      exists (
        select 1
        from public.coupons c
        where upper(c.code) = 'CAMPUS10'
          and c.is_active
          and (c.expires_at is null or c.expires_at > now())
          and exists (
            select 1
            from public.menu_items eligible_item
            where eligible_item.restaurant_id = r.id
              and eligible_item.is_available
              and eligible_item.price * 2 >= c.minimum_order
          )
      ) as has_offer
    from public.restaurants r
    left join public.menu_items mi on mi.restaurant_id = r.id
    group by r.id
  ),
  filtered as (
    select inventory.*
    from inventory
    where min_price is not null
      and (p_search is null or btrim(p_search) = ''
        or name ilike '%' || btrim(p_search) || '%'
        or cuisine ilike '%' || btrim(p_search) || '%'
        or description ilike '%' || btrim(p_search) || '%'
        or exists (
          select 1
          from public.menu_items searched_item
          left join public.menu_categories searched_category
            on searched_category.id = searched_item.category_id
          where searched_item.restaurant_id = inventory.id
            and searched_item.is_available
            and (
              searched_item.name ilike '%' || btrim(p_search) || '%'
              or coalesce(searched_category.name, '') ilike '%' || btrim(p_search) || '%'
              or array_to_string(searched_item.tags, ' ') ilike '%' || btrim(p_search) || '%'
            )
        ))
      and (p_cuisine is null or cuisine = p_cuisine)
      and rating >= coalesce(p_min_rating, 0)
      and (p_max_delivery_minutes is null or average_delivery_minutes <= p_max_delivery_minutes)
      and (p_max_price is null or min_price <= p_max_price)
      and (not coalesce(p_vegetarian_only, false) or is_pure_veg)
      and (not coalesce(p_offers_only, false) or has_offer)
      and (not coalesce(p_campus_deals_only, false) or has_campus_deal)
  ),
  counted as (
    select filtered.*, count(*) over () as total_count
    from filtered
  ),
  paged as (
    select counted.*
    from counted
    order by
      case when p_sort_by = 'rating' then rating end desc nulls last,
      case when p_sort_by = 'delivery' then average_delivery_minutes end asc nulls last,
      case when p_sort_by = 'price_low' then min_price end asc nulls last,
      case when p_sort_by = 'price_high' then min_price end desc nulls last,
      is_open desc,
      rating desc,
      name asc
    limit least(greatest(coalesce(p_page_size, 8), 1), 24)
    offset least(greatest(coalesce(p_page, 0), 0), 10000)
      * least(greatest(coalesce(p_page_size, 8), 1), 24)
  )
  select
    paged.id,
    paged.name,
    paged.description,
    paged.cuisine,
    paged.image_url,
    paged.rating,
    paged.average_delivery_minutes,
    paged.distance_km,
    paged.is_open,
    paged.is_fictional,
    paged.min_price,
    paged.max_price,
    paged.is_pure_veg,
    paged.has_campus_deal,
    paged.has_offer,
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', matched_item.id,
        'name', matched_item.name,
        'price', matched_item.price
      ) order by matched_item.name)
      from (
        select mi.id, mi.name, mi.price
        from public.menu_items mi
        left join public.menu_categories mc on mc.id = mi.category_id
        where mi.restaurant_id = paged.id
          and mi.is_available
          and p_search is not null
          and btrim(p_search) <> ''
          and (
            mi.name ilike '%' || btrim(p_search) || '%'
            or coalesce(mc.name, '') ilike '%' || btrim(p_search) || '%'
            or array_to_string(mi.tags, ' ') ilike '%' || btrim(p_search) || '%'
          )
        order by mi.name
        limit 3
      ) matched_item
    ), '[]'::jsonb) as matching_dishes,
    paged.total_count
  from paged
  order by
    case when p_sort_by = 'rating' then paged.rating end desc nulls last,
    case when p_sort_by = 'delivery' then paged.average_delivery_minutes end asc nulls last,
    case when p_sort_by = 'price_low' then paged.min_price end asc nulls last,
    case when p_sort_by = 'price_high' then paged.min_price end desc nulls last,
    paged.is_open desc,
    paged.rating desc,
    paged.name asc;
$function$;

grant execute on function public.discover_restaurants(
  text, text, numeric, integer, integer, boolean, boolean, boolean, text, integer, integer
) to anon, authenticated;
