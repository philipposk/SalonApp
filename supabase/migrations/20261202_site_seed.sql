-- Starter content (edit later from the website's Staff area). Safe to re-run.
update public.site_settings set data = '{
  "name":"Emily Nail Bar","tagline":"Nails, done beautifully.",
  "about":"A calm, bright little studio for hands and feet. We use professional-grade products, sterilise every tool, and take the time to get the shape, colour and finish exactly right.",
  "phone":"","email":"info@emilysnailbar.gr","address":"Athens, Greece",
  "map_url":"https://www.google.com/maps/search/?api=1&query=Emily+Nail+Bar",
  "instagram":"https://www.instagram.com/emily_nail_bar/","facebook":"https://www.facebook.com/61550421523829/","tiktok":"https://www.tiktok.com/@emily_nail_bar_",
  "hours":[null,{"open":"10:00","close":"20:00"},{"open":"10:00","close":"20:00"},{"open":"10:00","close":"20:00"},{"open":"10:00","close":"20:00"},{"open":"10:00","close":"20:00"},{"open":"10:00","close":"16:00"}],
  "booking_window_days":60,"slot_step_minutes":15,"default_theme":"rose-gold"}'::jsonb
where id = 1 and data = '{}'::jsonb;

insert into public.site_services (id, category, name, description, duration, price, popular, sort) values
 ('manicure','Hands','Classic manicure','Shaping, cuticle care and polish. The perfect regular refresh.',45,15,false,1),
 ('gel-nails','Hands','Gel manicure','Long-lasting gel colour with a glossy finish that holds 2–3 weeks.',60,22,true,2),
 ('russian-manicure','Hands','Russian manicure','Precision dry cuticle work for the cleanest, longest-lasting result.',120,30,true,3),
 ('acrylic-nails','Extensions','Acrylic extensions','Strong, durable length and shape, finished in the colour of your choice.',90,40,false,4),
 ('dip-powder','Extensions','Dip powder','Vibrant, chip-resistant colour that strengthens natural nails.',75,30,false,5),
 ('pedicure','Feet','Pedicure','Exfoliation, shaping, cuticle care, polish and a relaxing foot massage.',60,25,true,6),
 ('mani-pedi','Feet','Manicure & pedicure','The full treat: complete hand and foot care in one visit.',105,38,false,7),
 ('mens-manicure','Men','Men''s manicure','Tidy shape, cuticle care and an optional matte or clear finish.',40,15,false,8),
 ('mens-pedicure','Men','Men''s pedicure','Foot care, nail shaping and massage.',55,22,false,9),
 ('haircut','Hair','Haircut & styling','Consultation, cut and finish to get the look you want.',60,25,false,10),
 ('coiffure','Hair','Event hair styling','Styling and finishing for weddings, parties and special days.',90,40,false,11),
 ('home-visit','At home','Home visit','Any of our services at your place. Travel time included.',90,50,false,12)
on conflict (id) do nothing;

insert into public.site_staff (id, slug, name, title, bio, specialties, service_ids, instagram, email, is_admin, sort) values
 ('emily','emily','Emily','Founder & nail artist','Emily opened the studio to create a place where every detail matters. She loves clean Russian manicures and soft, natural shapes.','{Russian manicure,Gel,Nail art}','{}','https://www.instagram.com/emily_nail_bar/',null,true,1),
 ('maria','maria','Maria','Senior nail technician','Maria is our extensions expert: sculpted acrylics, perfect apexes and long-lasting shape.','{Acrylic,Dip powder,French}','{manicure,gel-nails,acrylic-nails,dip-powder,mens-manicure,home-visit}',null,null,false,2),
 ('eleni','eleni','Eleni','Pedicure & care specialist','Eleni''s pedicures are the most relaxing hour of the week. Ask her about seasonal colours.','{Pedicure,Spa care,Men''s care}','{manicure,gel-nails,pedicure,mani-pedi,mens-manicure,mens-pedicure,home-visit}',null,null,false,3),
 ('sofia','sofia','Sofia','Hair stylist','Sofia handles cuts and event styling, from everyday polish to wedding-day updos.','{Cuts,Updos,Blow-dry}','{haircut,coiffure}',null,null,false,4)
on conflict (id) do nothing;

-- Owner/admin accounts are added directly in the database (not committed here):
-- insert into public.site_staff (id, slug, name, title, email, is_admin, listed) values ('owner','owner','Owner','Owner','<email>',true,false);
