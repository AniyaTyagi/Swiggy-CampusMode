-- Adds desserts, sweets and drinks so the Budgeter and the ML model can recommend them.
-- image_url is null on purpose: the app falls back to the restaurant image.

insert into public.menu_categories (id, restaurant_id, name, sort_order)
values
  ('40000000-0000-4000-8000-000000000006', '30000000-0000-4000-8000-000000000003', 'Stall favourites', 2),
  ('40000000-0000-4000-8000-000000000007', '30000000-0000-4000-8000-000000000004', 'Desserts', 2),
  ('40000000-0000-4000-8000-000000000008', '30000000-0000-4000-8000-000000000005', 'Cafe corner', 2),
  ('40000000-0000-4000-8000-000000000009', '30000000-0000-4000-8000-000000000001', 'Cool drinks', 2),
  ('40000000-0000-4000-8000-000000000010', '30000000-0000-4000-8000-000000000002', 'Hot drinks', 2)
on conflict (id) do nothing;

insert into public.menu_items (id, restaurant_id, category_id, name, description, price, image_url, dietary_type, tags)
values
  ('50000000-0000-4000-8000-000000000023', '30000000-0000-4000-8000-000000000003', '40000000-0000-4000-8000-000000000006', 'Cutting Chai', 'Strong Mumbai-style adrak chai served in a small glass.', 29, null, 'vegetarian', array['beverage','chai','hot','quick','snacks','evening','campus-deal']),
  ('50000000-0000-4000-8000-000000000024', '30000000-0000-4000-8000-000000000003', '40000000-0000-4000-8000-000000000006', 'Jalebi with Rabri', 'Crisp hot jalebi with thick sweet rabri.', 79, null, 'vegetarian', array['sweet','dessert','hot','filling','evening']),
  ('50000000-0000-4000-8000-000000000025', '30000000-0000-4000-8000-000000000004', '40000000-0000-4000-8000-000000000007', 'Gulab Jamun (2 pcs)', 'Soft khoya dumplings soaked in warm cardamom syrup.', 59, null, 'vegetarian', array['sweet','dessert','comfort','campus-deal']),
  ('50000000-0000-4000-8000-000000000026', '30000000-0000-4000-8000-000000000004', '40000000-0000-4000-8000-000000000007', 'Gajar Halwa', 'Slow-cooked carrot halwa with ghee and nuts.', 89, null, 'vegetarian', array['sweet','dessert','comfort','filling']),
  ('50000000-0000-4000-8000-000000000027', '30000000-0000-4000-8000-000000000005', '40000000-0000-4000-8000-000000000008', 'Cold Coffee', 'Thick chilled coffee blended with milk and ice.', 99, null, 'vegetarian', array['beverage','coffee','cold','midnight','quick']),
  ('50000000-0000-4000-8000-000000000028', '30000000-0000-4000-8000-000000000005', '40000000-0000-4000-8000-000000000008', 'Chocolate Brownie with Ice Cream', 'Warm eggless brownie with vanilla ice cream and chocolate sauce.', 129, null, 'vegetarian', array['sweet','dessert','chocolate','ice-cream','midnight']),
  ('50000000-0000-4000-8000-000000000029', '30000000-0000-4000-8000-000000000005', '40000000-0000-4000-8000-000000000008', 'Oreo Shake', 'Creamy milkshake blended with Oreo cookies.', 119, null, 'vegetarian', array['beverage','shake','sweet','chocolate','cold']),
  ('50000000-0000-4000-8000-000000000030', '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000009', 'Mango Lassi', 'Thick chilled yoghurt lassi with sweet mango.', 69, null, 'vegetarian', array['beverage','lassi','sweet','cold','campus-deal']),
  ('50000000-0000-4000-8000-000000000031', '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000009', 'Fresh Lime Soda', 'Tangy fresh lime soda over ice with plain or salted options.', 49, null, 'vegetarian', array['beverage','soda','cold','quick','snacks']),
  ('50000000-0000-4000-8000-000000000032', '30000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000010', 'Kulhad Masala Chai', 'Masala chai served in a clay kulhad.', 39, null, 'vegetarian', array['beverage','chai','hot','snacks','evening','midnight'])
on conflict (id) do nothing;
