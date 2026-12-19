insert into public.campuses (id, name, city)
values ('10000000-0000-4000-8000-000000000001', 'Bennett University', 'Greater Noida')
on conflict (id) do nothing;

insert into public.hostels (id, campus_id, name)
values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'D Block')
on conflict (id) do nothing;

insert into public.restaurants (id, campus_id, name, description, cuisine, image_url, rating, average_delivery_minutes, is_open)
values
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'The Rolling Pin', 'Campus-favourite wraps made fresh to order.', 'North Indian', 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=700&q=85', 4.6, 24, true),
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Noodle Nest', 'Comfort bowls and quick student meals.', 'Street Food', 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=700&q=85', 4.4, 18, true),
  ('30000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'Bombay Bites', 'Mumbai-inspired favourites for hungry students.', 'Maharashtrian', 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=700&q=85', 4.7, 28, true),
  ('30000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'Daawat Daily', 'Homestyle bowls, made with care.', 'North Indian', 'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=700&q=85', 4.5, 22, true),
  ('30000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', 'Campus Grill', 'Grilled bowls and late-night fuel.', 'Continental', 'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=700&q=85', 4.8, 26, true)
on conflict (id) do nothing;

insert into public.menu_categories (id, restaurant_id, name, sort_order)
values
  ('40000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Student favourites', 1),
  ('40000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000002', 'Quick bites', 1),
  ('40000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000003', 'Mumbai classics', 1),
  ('40000000-0000-4000-8000-000000000004', '30000000-0000-4000-8000-000000000004', 'Daily bowls', 1),
  ('40000000-0000-4000-8000-000000000005', '30000000-0000-4000-8000-000000000005', 'Grill bowls', 1)
on conflict (id) do nothing;

insert into public.menu_items (id, restaurant_id, category_id, name, description, price, image_url, dietary_type, tags)
values
  ('50000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'Paneer Tikka Roll', 'Smoky paneer, mint chutney and crisp salad.', 129, 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=700&q=85', 'vegetarian', array['spicy','filling','lunch','dinner']),
  ('50000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', 'Loaded Masala Maggi', 'Street-style masala noodles with vegetables.', 89, 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=700&q=85', 'vegetarian', array['spicy','quick','snacks','midnight']),
  ('50000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000003', '40000000-0000-4000-8000-000000000003', 'Chicken Keema Pav', 'Spiced keema served with toasted pav.', 149, 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=700&q=85', 'non_vegetarian', array['spicy','protein','dinner']),
  ('50000000-0000-4000-8000-000000000004', '30000000-0000-4000-8000-000000000004', '40000000-0000-4000-8000-000000000004', 'Rajma Rice Bowl', 'Slow-cooked rajma with steamed rice.', 119, 'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=700&q=85', 'vegetarian', array['comfort','filling','lunch','dinner']),
  ('50000000-0000-4000-8000-000000000005', '30000000-0000-4000-8000-000000000005', '40000000-0000-4000-8000-000000000005', 'Peri Peri Chicken Bowl', 'Grilled chicken, grains and peri peri dressing.', 189, 'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=700&q=85', 'non_vegetarian', array['spicy','protein','dinner','midnight'])
on conflict (id) do nothing;

insert into public.coupons (id, code, discount_type, discount_value, minimum_order)
values ('60000000-0000-4000-8000-000000000001', 'CAMPUS10', 'percent', 10, 149)
on conflict (code) do nothing;

insert into public.mess_menus (campus_id, day, meal_type, dishes)
values ('10000000-0000-4000-8000-000000000001', current_date, 'dinner', array['Rajma','Steamed rice','Jeera aloo'])
on conflict (campus_id, day, meal_type) do nothing;
