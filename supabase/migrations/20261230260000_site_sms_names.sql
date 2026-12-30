-- The SMS calls clients by name the Greek way: Φίλιππος becomes Φίλιππε, Γιώργος Γιώργο, Γιάννης Γιάννη, Μαρία stays.
-- A well-known Greek name typed in Latin letters is written in Greek. "Παπαδοπούλου Μαρία" is called Μαρία.
-- When unsure, the name stays as the client typed it. Nothing saved on the booking changes.
-- Only the SMS greets by name: the emails and the WhatsApp texts don't use it.
create or replace function salon_private.site_sms_name(p_name text) returns text
language plpgsql immutable set search_path = pg_catalog as $$
declare
  -- names in -ος that are called with -ο, and those with -ε (names in -ης and -ας just lose the ς)
  k_o text := ' Γιώργος Νίκος Χρήστος Σπύρος Πέτρος Παύλος Μάρκος Στέλιος Τάσος Σταύρος Αλέκος Ντίνος Θάνος Πάνος Κυριάκος Μάνος Λάμπρος Στράτος Φοίβος Μίλτος Τίτος Ρένος Σίμος Θέμος Ζήνος ';
  k_e text := ' Φίλιππος Αλέξανδρος Νικόλαος Γεώργιος Κωνσταντίνος Δημήτριος Στέφανος Χριστόφορος Θεόδωρος Αντώνιος Άγγελος Βασίλειος Αθανάσιος Στυλιανός Χαράλαμπος Ευάγγελος Ευστάθιος Ελευθέριος Σταμάτιος Απόστολος Θεόφιλος Ιάκωβος Αιμίλιος Λάζαρος Ισίδωρος Φώτιος Γρηγόριος Νικηφόρος Τιμόθεος Αλέξιος Διονύσιος Ευθύμιος Μάριος Αργύριος Λέανδρος Πολύκαρπος Σωτήριος Τηλέμαχος Χρύσανθος Δαμιανός Μενέλαος Όμηρος Νεκτάριος Ευστράτιος Σπυρίδωνος Αρσένιος Λύσανδρος Ρωμανός Αναστάσιος ';
  -- other well-known names: needed only to find the first name after a surname
  k_other text := ' Μαρία Ελένη Κατερίνα Αικατερίνη Γεωργία Χριστίνα Άννα Μαίρη Χρύσα Δήμητρα Κωνσταντίνα Αφροδίτη Χριστιάννα Ειρήνη Φωτεινή Θεοδώρα Αλεξάνδρα Ελευθερία Λαμπρινή Αναστασία Εύα Εβελίνα Έφη Σταυρούλα Μαργαρίτα Ανδριάνα Έλλη Αργυρώ Σοφία Δέσποινα Νικολέτα Όλγα Ηρώ Βασιλική Ιωάννα Μυρτώ Δανάη Αρετή Αθηνά Ευγενία Παναγιώτα Αγγελική Ευαγγελία Παρασκευή Ζωή Στέλλα Βάσω Κική Ράνια Τζένη Ντίνα Νίκη Καλλιόπη Κυριακή Ιφιγένεια Χαρά Βαρβάρα Μαρίνα Γιάννης Ιωάννης Κώστας Δημήτρης Βασίλης Παναγιώτης Θανάσης Αντώνης Μιχάλης Μανώλης Βαγγέλης Ηλίας Ανδρέας Θωμάς Σωτήρης Λευτέρης Γρηγόρης Άρης Αλέξης Έλενα Λεωνίδας ';
  -- typed in Latin letters, only where one Greek spelling is clear
  k_latin jsonb := '{"maria":"Μαρία","eleni":"Ελένη","elena":"Έλενα","katerina":"Κατερίνα","aikaterini":"Αικατερίνη","georgia":"Γεωργία","christina":"Χριστίνα","xristina":"Χριστίνα","dimitra":"Δήμητρα","dhmhtra":"Δήμητρα","konstantina":"Κωνσταντίνα","kwnstantina":"Κωνσταντίνα","afroditi":"Αφροδίτη","eirini":"Ειρήνη","irini":"Ειρήνη","eirhnh":"Ειρήνη","foteini":"Φωτεινή","fotini":"Φωτεινή","theodora":"Θεοδώρα","alexandra":"Αλεξάνδρα","eleftheria":"Ελευθερία","anastasia":"Αναστασία","evelina":"Εβελίνα","stavroula":"Σταυρούλα","margarita":"Μαργαρίτα","elli":"Έλλη","argyro":"Αργυρώ","sofia":"Σοφία","sophia":"Σοφία","despoina":"Δέσποινα","olga":"Όλγα","vasiliki":"Βασιλική","basiliki":"Βασιλική","ioanna":"Ιωάννα","iwanna":"Ιωάννα","myrto":"Μυρτώ","danai":"Δανάη","areti":"Αρετή","athina":"Αθηνά","evgenia":"Ευγενία","eugenia":"Ευγενία","panagiota":"Παναγιώτα","aggeliki":"Αγγελική","angeliki":"Αγγελική","evangelia":"Ευαγγελία","evaggelia":"Ευαγγελία","paraskevi":"Παρασκευή","zoi":"Ζωή","zoe":"Ζωή","kalliopi":"Καλλιόπη","kyriaki":"Κυριακή","varvara":"Βαρβάρα",
    "filippos":"Φίλιππος","philippos":"Φίλιππος","giorgos":"Γιώργος","georgios":"Γεώργιος","nikos":"Νίκος","nikolaos":"Νικόλαος","giannis":"Γιάννης","yannis":"Γιάννης","ioannis":"Ιωάννης","kostas":"Κώστας","konstantinos":"Κωνσταντίνος","dimitris":"Δημήτρης","dimitrios":"Δημήτριος","christos":"Χρήστος","xristos":"Χρήστος","vasilis":"Βασίλης","vassilis":"Βασίλης","panagiotis":"Παναγιώτης","thanasis":"Θανάσης","athanasios":"Αθανάσιος","antonis":"Αντώνης","michalis":"Μιχάλης","mixalis":"Μιχάλης","manolis":"Μανώλης","vangelis":"Βαγγέλης","vaggelis":"Βαγγέλης","aggelos":"Άγγελος","angelos":"Άγγελος","alexandros":"Αλέξανδρος","stefanos":"Στέφανος","spyros":"Σπύρος","spiros":"Σπύρος","petros":"Πέτρος","pavlos":"Παύλος","stelios":"Στέλιος","tasos":"Τάσος","stavros":"Σταύρος","kyriakos":"Κυριάκος","ilias":"Ηλίας","sotiris":"Σωτήρης","lefteris":"Λευτέρης","grigoris":"Γρηγόρης","theodoros":"Θεόδωρος","apostolos":"Απόστολος","marios":"Μάριος","charalampos":"Χαράλαμπος","xaralampos":"Χαράλαμπος","leonidas":"Λεωνίδας"}';
  v_words text[] := regexp_split_to_array(btrim(normalize(coalesce(p_name, ''), NFC)), '\s+'); w text; k text; v_known boolean; v_1 text;
begin
  k_o := upper(salon_private.site_sms_plain(k_o)); k_e := upper(salon_private.site_sms_plain(k_e)); k_other := upper(salon_private.site_sms_plain(k_other));
  for i in 1..least(2, cardinality(v_words)) loop
    w := split_part(v_words[i], '-', 1); w := coalesce(k_latin ->> lower(w), w); k := upper(salon_private.site_sms_plain(w));
    if k !~ '^[A-ZΓΔΘΛΞΠΣΦΨΩ.]+$' or length(k) <> length(w) then k := ''; end if; -- letters an SMS can't show: better no name than half of one
    v_known := k <> '' and strpos(k_o || k_e || k_other, ' ' || k || ' ') > 0;
    if strpos(k_e, ' ' || k || ' ') > 0 then k := regexp_replace(k, 'OΣ$', 'E');
    elsif strpos(k_o, ' ' || k || ' ') > 0 or k ~ '..[AH]Σ$' then k := left(k, -1); end if;
    if i = 1 then v_1 := k; exit when v_known or k !~ '(OΠOYΛOΣ|OY|AKH|IΔH|AΔH)$'; -- go on only after what looks like a surname
    elsif v_known then return k; end if;
  end loop;
  return v_1;
end $$;
revoke all on function salon_private.site_sms_name(text) from public, anon, authenticated;

create or replace function salon_private.site_sms_text(b salon.site_bookings, p_kind text) returns text
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare v_first text := salon_private.site_sms_name(b.customer_name);
  v_when text := salon_private.site_sms_plain(salon_private.site_when(b.starts_at, true)); v_site text := salon_private.site_mail_cfg() ->> 'site'; t text;
begin
  t := case p_kind when 'confirm' then 'το ραντεβού σου στο EMILY NAIL BAR έκλεισε: ' when 'moved' then 'το ραντεβού σου στο EMILY NAIL BAR άλλαξε: '
    when 'r24' then 'σε περιμένουμε στο EMILY NAIL BAR: ' when 'cancelled' then 'ακυρώθηκε το ραντεβού σου στο EMILY NAIL BAR: ' end;
  if t is null then return null; end if;
  return case when length(v_first) between 2 and 19 then v_first || ', ' else '' end || salon_private.site_sms_plain(t) || v_when || '. '
    || case when p_kind = 'cancelled' then salon_private.site_sms_plain('Νέα ώρα: ') || v_site || '/book'
       else salon_private.site_sms_plain('Αλλαγή ή ακύρωση: ') || v_site || '/m/' || salon_private.site_short_code(b.id) end;
end $$;
