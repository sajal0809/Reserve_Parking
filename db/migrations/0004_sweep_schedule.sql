-- Clean-up timer: the same work as sweep() in src/lib/parking.ts, run by the database every minute,
-- so expired holds, no-shows and unpaid extensions are released even when nobody has the site open.
-- Keep the two in step: hold = 10 min (RULES.paymentHoldMin), grace = 10 min (RULES.noShowGraceMin).
create or replace function rp_sweep() returns void
language plpgsql
set search_path = public
as $$
declare
  b record;
  p record;
begin
  for b in
    update bookings set status = 'expired', updated_at = now()
    where status = 'pending_payment' and hold_expires_at < now()
    returning id, mall_id, spot_id, code
  loop
    insert into events (mall_id, booking_id, spot_id, actor, action, detail)
    values (b.mall_id, b.id, b.spot_id, 'system', 'hold_expired', b.code || ': not paid within 10 min, spot released');
  end loop;

  update payments set status = 'expired' where kind = 'booking' and status = 'created' and expires_at < now();

  for b in
    update bookings set status = 'no_show', updated_at = now()
    where status = 'confirmed' and start_at + make_interval(mins => 10) < now()
    returning id, mall_id, spot_id, code
  loop
    insert into events (mall_id, booking_id, spot_id, actor, action, detail)
    values (b.mall_id, b.id, b.spot_id, 'system', 'no_show', b.code || ': didn''t arrive within 10 min of start, spot released');
  end loop;

  for p in select * from payments where kind = 'extension' and status = 'created' and expires_at < now() loop
    update bookings set end_at = p.prev_end_at, block_end_at = p.prev_block_end_at, hours = hours - p.hours, updated_at = now()
    where id = p.booking_id and end_at = p.prev_end_at + make_interval(hours => p.hours::int);
    update payments set status = 'expired' where id = p.id;
  end loop;
end;
$$;

-- Only the database itself may run it (not the public API).
revoke all on function rp_sweep() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function rp_sweep() from anon, authenticated;
  end if;
end;
$$;

-- Schedule it every minute where pg_cron exists (Supabase). Local PGlite has no pg_cron and skips this;
-- there the app's own sweep() still runs on each request.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('rp-sweep', '* * * * *', 'select public.rp_sweep()');
  end if;
end;
$$;
