update public.campuses
set name = 'Bennett University',
    city = 'Greater Noida'
where id = '10000000-0000-4000-8000-000000000001';

update public.hostels
set name = 'D Block'
where id = '20000000-0000-4000-8000-000000000001'
  and campus_id = '10000000-0000-4000-8000-000000000001';
