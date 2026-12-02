-- Real price list from the salon (Dec 2026). Nails only; durations are estimates the salon can edit in /admin.
insert into salon.site_services (id, category, name, description, duration, price, popular, sort) values
('mani-care','Μανικιούρ','Μανικιούρ μόνο περιποίηση','Manicure, care only: shaping, cuticles and hand cream. No colour.',30,10,false,1),
('manicure','Μανικιούρ','Μανικιούρ απλή βαφή','Manicure with classic polish.',40,15,false,2),
('gel-nails','Μανικιούρ','Μανικιούρ ημιμόνιμο','Gel polish manicure that lasts 2–3 weeks.',60,17,true,3),
('gel-reinforced','Μανικιούρ','Μανικιούρ ενισχυμένο ημιμόνιμο','Gel manicure with a strengthening base for weak or short nails.',75,20,true,4),
('builder','Μανικιούρ','Φυσική ενίσχυση','Builder gel on your natural nails for strength and a perfect shape.',75,25,false,5),
('extensions-fill','Μανικιούρ','Συντήρηση τεχνητών','Fill and rebalance of your existing extensions.',90,30,false,6),
('acrylic-nails','Μανικιούρ','Τοποθέτηση τεχνητών','New set of extensions, shaped and finished in the colour you want.',120,40,true,7),
('pedi-care','Πεντικιούρ','Πεντικιούρ μόνο περιποίηση','Pedicure, care only: soak, shaping, cuticles and exfoliation.',40,17,false,8),
('pedicure','Πεντικιούρ','Πεντικιούρ απλή βαφή','Pedicure with classic polish.',50,19,false,9),
('pedi-gel','Πεντικιούρ','Πεντικιούρ ημιμόνιμο','Pedicure with gel polish that lasts for weeks.',60,22,true,10),
('french-ombre','Extra','Γαλλικό ή ombré','French tips or ombré, added to any manicure.',10,2,false,11),
('nail-art','Extra','Χτιστά σχέδια','Built-up 3D designs, added to any manicure.',15,5,false,12),
('gel-removal','Extra','Αφαίρεση ημιμόνιμου','Gentle removal of gel polish.',10,5,false,13),
('gel-removal-cut','Extra','Αφαίρεση ημιμόνιμου & κόψιμο νυχιών','Gel removal plus trimming and shaping.',15,10,false,14),
('extensions-removal','Extra','Αφαίρεση τεχνητών νυχιών','Safe removal of extensions.',20,10,false,15)
on conflict (id) do update set category = excluded.category, name = excluded.name, description = excluded.description,
  duration = excluded.duration, price = excluded.price, popular = excluded.popular, sort = excluded.sort, active = true;
update salon.site_services set active = false where id not in ('mani-care','manicure','gel-nails','gel-reinforced','builder','extensions-fill','acrylic-nails','pedi-care','pedicure','pedi-gel','french-ombre','nail-art','gel-removal','gel-removal-cut','extensions-removal');
-- Placeholder team: any technician can do any service; the hair-stylist placeholder is hidden.
update salon.site_staff set service_ids = '{}' where id in ('emily','maria','eleni');
update salon.site_staff set active = false where id = 'sofia';
