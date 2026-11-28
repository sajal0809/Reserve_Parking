-- Demo data. Safe to run more than once.
insert into malls (id, slug, name, area, city, address, maps_query, arrival_note, section_label, lat, lng,
                   open_minute, close_minute, rate_paise_per_hour, max_hours)
values
  ('mall_gardens_galleria', 'gardens-galleria', 'Gardens Galleria', 'Sector 38A', 'Noida',
   'Gardens Galleria, Sector 38A, Noida, Uttar Pradesh 201301',
   'Gardens Galleria Mall Parking, Sector 38A, Noida',
   'Enter the basement parking from the main entry ramp. Follow the "Reserve Parking" signs to the coned section next to the pedestrian lifts. Show your pass QR to the attendant; they will move the cone for you. Take the normal mall parking ticket at the gate as usual.',
   'Basement B1, near the pedestrian lifts', 28.5670, 77.3255, 600, 1380, 1000, 8),
  ('mall_dlf_moi', 'dlf-mall-of-india', 'DLF Mall of India', 'Sector 18', 'Noida',
   'DLF Mall of India, Sector 18, Noida, Uttar Pradesh 201301',
   'DLF Mall of India Parking, Sector 18, Noida',
   'Use the Gate 2 parking entry. The Reserve Parking section is on level P1, opposite the lift lobby. Show your pass QR to the attendant.',
   'Level P1, opposite the lift lobby', 28.5672, 77.3212, 600, 1380, 1000, 8)
on conflict (id) do nothing;

-- Gardens Galleria: rows A–C, 5 car spots each, plus a bike row D with 6 spots.
insert into spots (id, mall_id, code, row_label, row_name, position, vehicle_type)
select 'mall_gardens_galleria:' || r.label || p.n, 'mall_gardens_galleria', r.label || p.n, r.label, r.name, p.n, r.vtype
from (values ('A','Arrival','car',5), ('B','Central','car',5), ('C','Garden','car',5), ('D','Two-wheeler','bike',6))
       as r(label, name, vtype, cnt)
cross join lateral generate_series(1, r.cnt) as p(n)
on conflict (id) do nothing;

-- DLF Mall of India: rows A–B, 6 car spots each, bike row C with 4 spots.
insert into spots (id, mall_id, code, row_label, row_name, position, vehicle_type)
select 'mall_dlf_moi:' || r.label || p.n, 'mall_dlf_moi', r.label || p.n, r.label, r.name, p.n, r.vtype
from (values ('A','Lift lobby','car',6), ('B','Ramp side','car',6), ('C','Two-wheeler','bike',4))
       as r(label, name, vtype, cnt)
cross join lateral generate_series(1, r.cnt) as p(n)
on conflict (id) do nothing;

-- Delhi NCR malls added 2026-11-28. Addresses from public listings; arrival notes are generic until an
-- attendant is placed at each mall (edit them on the operator site). Map pins left empty: Directions
-- searches Google Maps by maps_query.
insert into malls (id, slug, name, area, city, address, maps_query, arrival_note)
select 'mall_' || replace(v.slug, '-', '_'), v.slug, v.name, v.area, v.city, v.address,
       v.name || ' parking, ' || v.area || ', ' || v.city,
       'Enter the mall''s parking and follow the Reserve Parking signs to the coned section. Show your pass QR to the attendant; they will move the cone for you.'
from (values
  ('select-citywalk',            'Select Citywalk',               'Saket',                'Delhi',         'A-3, District Centre, Saket, New Delhi 110017'),
  ('dlf-avenue-saket',           'DLF Avenue',                    'Saket',                'Delhi',         'A-4, Press Enclave Marg, Saket District Centre, New Delhi 110017'),
  ('dlf-promenade',              'DLF Promenade',                 'Vasant Kunj',          'Delhi',         '3 Nelson Mandela Marg, Vasant Kunj, New Delhi 110070'),
  ('dlf-emporio',                'DLF Emporio',                   'Vasant Kunj',          'Delhi',         '4 Nelson Mandela Marg, Vasant Kunj, New Delhi 110070'),
  ('ambience-mall-vasant-kunj',  'Ambience Mall Vasant Kunj',     'Vasant Kunj',          'Delhi',         '2 Nelson Mandela Marg, Vasant Kunj, New Delhi 110070'),
  ('pacific-mall-tagore-garden', 'Pacific Mall Tagore Garden',    'Tagore Garden',        'Delhi',         'Najafgarh Road, Tagore Garden, New Delhi 110018'),
  ('pacific-mall-nsp',           'Pacific Mall NSP',              'Pitampura',            'Delhi',         'Netaji Subhash Place, Pitampura, New Delhi 110034'),
  ('vegas-mall-dwarka',          'Vegas Mall',                    'Sector 14, Dwarka',    'Delhi',         'Plot 6, Pocket 1, Sector 14, Dwarka, New Delhi 110075'),
  ('logix-city-centre',          'Logix City Centre',             'Sector 32',            'Noida',         'Plot BW-58, Sector 32, Noida, Uttar Pradesh 201301'),
  ('gaur-city-mall',             'Gaur City Mall',                'Greater Noida West',   'Greater Noida', 'Greater Noida West Road, Gaur City 1, Sector 4, Greater Noida, Uttar Pradesh 201009'),
  ('grand-venice-mall',          'The Grand Venice Mall',         'Pari Chowk',           'Greater Noida', 'Plot SH3, Site IV, near Pari Chowk, Greater Noida, Uttar Pradesh 201308'),
  ('ambience-mall-gurugram',     'Ambience Mall Gurugram',        'DLF Phase 3',          'Gurugram',      'NH-48, Ambience Island, DLF Phase 3, Sector 24, Gurugram, Haryana 122002'),
  ('dlf-cyberhub',               'DLF CyberHub',                  'DLF Cyber City',       'Gurugram',      'DLF Cyber City, DLF Phase 2, Sector 24, Gurugram, Haryana 122022'),
  ('airia-mall',                 'Airia Mall',                    'Sohna Road, Sector 68','Gurugram',      'Sohna Road, Sector 68, Gurugram, Haryana 122101'),
  ('mgf-metropolitan-gurugram',  'MGF Metropolitan Mall',         'MG Road',              'Gurugram',      'Mehrauli-Gurgaon Road, MG Road, Sector 25, Gurugram, Haryana 122002'),
  ('shipra-mall',                'Shipra Mall',                   'Indirapuram',          'Ghaziabad',     'Plot 9, Vaibhav Khand, Indirapuram, Ghaziabad, Uttar Pradesh 201014'),
  ('pacific-mall-kaushambi',     'Pacific Mall Kaushambi',        'Sahibabad',            'Ghaziabad',     'Site 4, Sahibabad Industrial Area, Ghaziabad, Uttar Pradesh 201010'),
  ('crown-interiorz-mall',       'Crown Interiorz Mall',          'Sector 35',            'Faridabad',     '12/7 Mathura Road, Sector 35, Faridabad, Haryana 121003')
) as v(slug, name, area, city, address)
on conflict (id) do nothing;

-- Each of those malls: rows A–C with 5 car bays each, plus a two-wheeler row D with 5 bays.
insert into spots (id, mall_id, code, row_label, row_name, position, vehicle_type)
select m.id || ':' || r.label || p.n, m.id, r.label || p.n, r.label, r.name, p.n, r.vtype
from malls m
cross join (values ('A','Near entry','car',5), ('B','Middle','car',5), ('C','Near lifts','car',5), ('D','Two-wheeler','bike',5))
       as r(label, name, vtype, cnt)
cross join lateral generate_series(1, r.cnt) as p(n)
where m.id in (
  'mall_select_citywalk','mall_dlf_avenue_saket','mall_dlf_promenade','mall_dlf_emporio','mall_ambience_mall_vasant_kunj',
  'mall_pacific_mall_tagore_garden','mall_pacific_mall_nsp','mall_vegas_mall_dwarka','mall_logix_city_centre','mall_gaur_city_mall',
  'mall_grand_venice_mall','mall_ambience_mall_gurugram','mall_dlf_cyberhub','mall_airia_mall','mall_mgf_metropolitan_gurugram',
  'mall_shipra_mall','mall_pacific_mall_kaushambi','mall_crown_interiorz_mall')
on conflict (id) do nothing;
