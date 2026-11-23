-- ════════════════════════════════════════════════════════════════
-- Triveni Wellness · 003 · Starting data (safe to re-run)
-- ════════════════════════════════════════════════════════════════
insert into public.services (id, pillar, name, meta, duration_min, sort) values
  ('mind-stress',      'mind',      'Stress & Anxiety Management',       '6 sessions · 50 min',               50, 1),
  ('mind-sleep',       'mind',      'Sleep & Lifestyle Guidance',        '4 sessions · 45 min',               45, 2),
  ('mind-mindfulness', 'mind',      'Mindfulness Therapy',               '8 sessions · 40 min',               40, 3),
  ('mind-meditation',  'mind',      'Consciousness & Meditation',        '10 sessions · 45 min',              45, 4),
  ('mind-breathwork',  'mind',      'Breathwork & Pranayama',            '6 sessions · 30 min',               30, 5),
  ('body-nutrition',   'body',      'Nutrition Counselling',             '1:1 plan · 45 min',                 45, 1),
  ('body-weight',      'body',      'Weight Management',                 '12-week program',                   45, 2),
  ('body-metabolic',   'body',      'Metabolic Health',                  'Assessment · 60 min',               60, 3),
  ('aes-skin',         'aesthetic', 'Skin Rejuvenation',                 'Session · 60 min',                  60, 1),
  ('aes-antiageing',   'aesthetic', 'Anti-Ageing Treatments',            'Consult · 30 min',                  30, 2),
  ('aes-skincare',     'aesthetic', 'Personalised Skincare',             'Plan · 40 min',                     40, 3),
  ('free-demo-week',   'general',   'Free 7-Day Demo Week',              'Free · starts with a consultation', 45, 90),
  ('free-consult',     'general',   'Free Expert Consultation (20 min)', 'Free · 20 min call',                20, 91)
on conflict (id) do nothing;

-- Mon–Sat, six slots a day, two clients per slot (change any time in Admin → Availability)
insert into public.availability_rules (weekday, slot_time, capacity)
select wd, t::time, 2
  from generate_series(1, 6) as wd,
       unnest(array['10:00','11:30','13:00','15:00','16:30','18:00']) as t
on conflict (weekday, slot_time) do nothing;

-- After you sign up in the app with the clinic's own email, make that account admin:
--   update public.profiles set role = 'admin' where email = 'YOUR-EMAIL@example.com';
