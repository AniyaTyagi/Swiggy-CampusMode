alter table public.restaurants
  add column if not exists distance_km numeric(4,1) not null default 1.0
  check (distance_km between 0.1 and 20);

update public.restaurants
set distance_km = case id
  when '30000000-0000-4000-8000-000000000001' then 0.8
  when '30000000-0000-4000-8000-000000000002' then 0.5
  when '30000000-0000-4000-8000-000000000003' then 1.1
  when '30000000-0000-4000-8000-000000000004' then 1.4
  when '30000000-0000-4000-8000-000000000005' then 1.7
  else distance_km
end;

alter publication supabase_realtime add table public.restaurants;
alter publication supabase_realtime add table public.menu_items;

insert into public.menu_items (id, restaurant_id, category_id, name, description, price, image_url, dietary_type, tags)
values
  ('50000000-0000-4000-8000-000000000006', '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'Aloo Tikki Wrap', 'Crisp potato tikki, mint yoghurt and crunchy slaw in a toasted wrap.', 99, 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=700&q=85', 'vegetarian', array['quick','snacks','campus-deal']),
  ('50000000-0000-4000-8000-000000000007', '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'Achari Paneer Kathi Roll', 'Tandoor-seared paneer with pickled onion and a punchy achari sauce.', 159, 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=700&q=85', 'vegetarian', array['spicy','filling','lunch']),
  ('50000000-0000-4000-8000-000000000008', '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'Chole Kulcha Combo', 'Amritsari chole with soft kulcha, onions and house pickle.', 139, 'https://images.unsplash.com/photo-1626132647523-66f5bf380027?auto=format&fit=crop&w=700&q=85', 'vegetarian', array['filling','lunch']),
  ('50000000-0000-4000-8000-000000000009', '30000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', 'Chilli Garlic Hakka Noodles', 'Wok-tossed noodles with vegetables, garlic and a little heat.', 129, 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=700&q=85', 'vegetarian', array['spicy','quick','lunch']),
  ('50000000-0000-4000-8000-000000000010', '30000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', 'Veg Manchurian Rice Bowl', 'Crispy vegetable Manchurian tossed in sauce over steamed rice.', 159, 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=700&q=85', 'vegetarian', array['filling','dinner']),
  ('50000000-0000-4000-8000-000000000011', '30000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', 'Schezwan Paneer Maggi', 'Masala noodles loaded with paneer, peppers and schezwan chutney.', 119, 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=700&q=85', 'vegetarian', array['spicy','quick','midnight']),
  ('50000000-0000-4000-8000-000000000012', '30000000-0000-4000-8000-000000000003', '40000000-0000-4000-8000-000000000003', 'Mumbai Vada Pav', 'Golden potato vada, dry garlic chutney and green chilli in a soft pav.', 59, 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=700&q=85', 'vegetarian', array['quick','snacks','campus-deal']),
  ('50000000-0000-4000-8000-000000000013', '30000000-0000-4000-8000-000000000003', '40000000-0000-4000-8000-000000000003', 'Kolhapuri Misal Pav', 'Sprouted matki usal with farsan, onions and toasted pav.', 119, 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=700&q=85', 'vegetarian', array['spicy','filling','breakfast']),
  ('50000000-0000-4000-8000-000000000014', '30000000-0000-4000-8000-000000000003', '40000000-0000-4000-8000-000000000003', 'Pav Bhaji', 'Butter-toasted pav with slow-cooked vegetable bhaji and lemon.', 149, 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=700&q=85', 'vegetarian', array['filling','dinner']),
  ('50000000-0000-4000-8000-000000000015', '30000000-0000-4000-8000-000000000004', '40000000-0000-4000-8000-000000000004', 'Chole Chawal', 'Punjabi chickpea curry served with steamed basmati rice.', 129, 'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=700&q=85', 'vegetarian', array['comfort','filling','campus-deal']),
  ('50000000-0000-4000-8000-000000000016', '30000000-0000-4000-8000-000000000004', '40000000-0000-4000-8000-000000000004', 'Dal Makhani Rice Bowl', 'Slow-simmered black lentils, basmati rice and a touch of cream.', 169, 'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=700&q=85', 'vegetarian', array['comfort','dinner']),
  ('50000000-0000-4000-8000-000000000017', '30000000-0000-4000-8000-000000000004', '40000000-0000-4000-8000-000000000004', 'Paneer Butter Masala Bowl', 'Soft paneer in a buttery tomato gravy with jeera rice.', 189, 'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=700&q=85', 'vegetarian', array['filling','dinner']),
  ('50000000-0000-4000-8000-000000000018', '30000000-0000-4000-8000-000000000005', '40000000-0000-4000-8000-000000000005', 'Tandoori Veg Grain Bowl', 'Smoky seasonal vegetables, grains and mint yoghurt dressing.', 169, 'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=700&q=85', 'vegetarian', array['healthy','lunch','campus-deal']),
  ('50000000-0000-4000-8000-000000000019', '30000000-0000-4000-8000-000000000005', '40000000-0000-4000-8000-000000000005', 'Butter Chicken Rice Bowl', 'Tandoori chicken in a creamy tomato gravy over steamed rice.', 229, 'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=700&q=85', 'non_vegetarian', array['protein','dinner']),
  ('50000000-0000-4000-8000-000000000020', '30000000-0000-4000-8000-000000000005', '40000000-0000-4000-8000-000000000005', 'Masala Fries', 'Crispy fries tossed with house masala and served with dip.', 89, 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=700&q=85', 'vegetarian', array['quick','snacks','midnight']),
  ('50000000-0000-4000-8000-000000000021', '30000000-0000-4000-8000-000000000004', '40000000-0000-4000-8000-000000000004', 'Veg Dum Biryani', 'Fragrant basmati rice layered with vegetables, mint and warm spices.', 159, 'https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=700&q=85', 'vegetarian', array['filling','lunch','dinner']),
  ('50000000-0000-4000-8000-000000000022', '30000000-0000-4000-8000-000000000004', '40000000-0000-4000-8000-000000000004', 'Chicken Dum Biryani', 'Slow-cooked basmati biryani with marinated chicken and whole spices.', 209, 'https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=700&q=85', 'non_vegetarian', array['protein','filling','dinner'])
on conflict (id) do nothing;
