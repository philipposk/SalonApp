-- Greek is the main language: name/description hold Greek, *_en hold English.
alter table salon.site_services add column if not exists name_en text;
alter table salon.site_services add column if not exists description_en text;
alter table salon.site_products add column if not exists description_en text;
alter table salon.site_products add column if not exists name_en text;

update salon.site_services s set description_en = s.description where description_en is null;
update salon.site_services s set name_en = v.name_en, description = v.d from (values
('mani-care','Manicure, care only','Περιποίηση χεριών: λίμα, πετσάκια και κρέμα, χωρίς χρώμα.'),
('manicure','Manicure with polish','Μανικιούρ με κλασική βαφή.'),
('gel-nails','Gel manicure','Ημιμόνιμο που κρατά 2 με 3 εβδομάδες.'),
('gel-reinforced','Reinforced gel manicure','Ημιμόνιμο με ενισχυμένη βάση για αδύναμα ή κοντά νύχια.'),
('builder','Natural nail strengthening','Builder gel στο φυσικό νύχι για αντοχή και τέλειο σχήμα.'),
('extensions-fill','Extensions refill','Συμπλήρωση και διόρθωση των τεχνητών νυχιών σας.'),
('acrylic-nails','New set of extensions','Νέο σετ τεχνητών νυχιών, στο σχήμα και το χρώμα που θέλετε.'),
('pedi-care','Pedicure, care only','Περιποίηση ποδιών: μπάνιο, λίμα, πετσάκια και απολέπιση.'),
('pedicure','Pedicure with polish','Πεντικιούρ με κλασική βαφή.'),
('pedi-gel','Gel pedicure','Πεντικιούρ με ημιμόνιμο που κρατά εβδομάδες.'),
('french-ombre','French or ombré','Γαλλικό ή ombré, σε οποιοδήποτε μανικιούρ.'),
('nail-art','3D nail art','Χτιστά 3D σχέδια, σε οποιοδήποτε μανικιούρ.'),
('gel-removal','Gel removal','Απαλή αφαίρεση ημιμόνιμου.'),
('gel-removal-cut','Gel removal and trim','Αφαίρεση ημιμόνιμου, κόψιμο και σχήμα.'),
('extensions-removal','Extensions removal','Ασφαλής αφαίρεση τεχνητών νυχιών.')
) as v(id, name_en, d) where s.id = v.id;

update salon.site_products p set description_en = p.description where description_en is null;
update salon.site_products p set description = v.d from (values
('opi-big-red-apple','Το κλασικό κόκκινο της OPI, με μεγάλη διάρκεια.'),
('opi-infinite-bubble-bath','Διάφανο ροζ nude με λάμψη σαν gel, χωρίς λάμπα.'),
('essie-ballet-slippers','Το διάσημο απαλό διάφανο ροζ.'),
('essie-gel-couture-wicked','Βαθύ κόκκινο του κρασιού με φινίρισμα σαν gel.'),
('cnd-solaroil','Λάδι με jojoba και βιταμίνη E για απαλά πετσάκια και πιο δυνατά νύχια.'),
('apivita-cuticle-oil','Θρεπτικό λάδι με αμύγδαλο και πρόπολη.'),
('nail-files','Οι ίδιες επαγγελματικές λίμες που χρησιμοποιούμε στο studio.'),
('apivita-honey-shampoo','Ενυδατικό σαμπουάν για ξηρά μαλλιά.'),
('apivita-propolis-mask','Μάσκα επανόρθωσης για ταλαιπωρημένα και βαμμένα μαλλιά.'),
('korres-argan-oil','Ελαφρύ λάδι για λάμψη και έλεγχο του φριζαρίσματος.'),
('gift-card-30','Δωροκάρτα για οποιαδήποτε υπηρεσία ή προϊόν στο studio.'),
('gift-card-50','Δωροκάρτα για οποιαδήποτε υπηρεσία ή προϊόν στο studio.')
) as v(id, d) where p.id = v.id;
update salon.site_products set name_en = name where id in ('gift-card-30','gift-card-50','nail-files') and name_en is null;
update salon.site_products set name = 'Δωροκάρτα 30€' where id = 'gift-card-30';
update salon.site_products set name = 'Δωροκάρτα 50€' where id = 'gift-card-50';
update salon.site_products set name = 'Λίμες 180/240, σετ των 10' where id = 'nail-files';
