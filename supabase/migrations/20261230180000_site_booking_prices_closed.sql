-- Amounts on bookings are read only through site_booking_prices(), which knows who may see them.
-- Apply AFTER the site that reads them that way is live and open tablets have reloaded: older pages ask for every column.
do $$ begin
  execute 'revoke select on salon.site_bookings from authenticated';
  execute (select 'grant select (' || string_agg(quote_ident(column_name), ', ') || ') on salon.site_bookings to authenticated'
    from information_schema.columns where table_schema = 'salon' and table_name = 'site_bookings' and column_name not in ('price', 'discount'));
end $$;
