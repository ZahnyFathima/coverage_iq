-- Row Level Security. Clients read only their own rows and write no money tables at all.
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
  -- Own-client tables
  foreach t in array array['topups','credit_notes','credit_lots','ledger_entries','holds','vouchers','placements','shortlist','invites'] loop
    execute format('create policy read_own on public.%I for select to authenticated using (client_id = (select app.my_client_id()) or (select app.is_admin()))', t);
  end loop;
  -- Staff-only tables
  foreach t in array array['rules','promo_codes','audit_log','invoice_counter','stripe_events','lot_movements'] loop
    execute format('create policy staff_read on public.%I for select to authenticated using ((select app.is_admin()))', t);
  end loop;
end $$;

create policy read_own on clients for select to authenticated using (id = (select app.my_client_id()) or (select app.is_admin()));
create policy update_own on clients for update to authenticated using (id = (select app.my_client_id())) with check (id = (select app.my_client_id()));
grant update (brand_name, brand_name_ar, sector, market, logo_url, trn, billing_address, auto_topup_enabled, auto_topup_threshold_fils, auto_topup_amount_fils) on clients to authenticated;

create policy read_team on profiles for select to authenticated using (id = (select auth.uid()) or client_id = (select app.my_client_id()) or (select app.is_admin()));
create policy update_self on profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
grant update (full_name, locale, digits) on profiles to authenticated;

create policy read_all on publications for select to authenticated using (true);
create policy read_active on offers for select to authenticated using (active or (select app.is_admin()));

create policy read_mine on notifications for select to authenticated using (user_id = (select auth.uid()) or (select app.is_admin()));
create policy mark_mine on notifications for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant update (read_at) on notifications to authenticated;

create policy prefs_mine on notification_prefs for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant insert, update, delete on notification_prefs to authenticated;

create policy remove_own on shortlist for delete to authenticated using (client_id = (select app.my_client_id()));
grant delete on shortlist to authenticated;
create policy invite_own on invites for insert to authenticated with check (client_id = (select app.my_client_id()) and invited_by = (select auth.uid()) and accepted_at is null);
create policy uninvite_own on invites for delete to authenticated using (client_id = (select app.my_client_id()));
grant insert (client_id, email, invited_by), delete on invites to authenticated;

-- Functions: nothing is callable unless listed.
revoke all on schema app from public;
grant usage on schema app to authenticated, service_role;
revoke execute on all functions in schema app from public, anon, authenticated;
grant execute on function app.my_client_id(), app.is_admin() to authenticated;
grant execute on all functions in schema app to service_role;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema app revoke execute on functions from public;
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
grant execute on function public_rules() to anon, authenticated;
grant execute on function
  wallet_summary(uuid), quote_placement(uuid,uuid,text,uuid), rate_card_prices(uuid), quote_topup(uuid,text,bigint,text), create_topup(uuid,text,bigint,text,boolean,uuid),
  request_placement(uuid,uuid,text,uuid,text,text,uuid), cancel_placement(uuid,text,boolean,uuid), request_cancellation(uuid,text), confirm_awaiting_placement(uuid,text,uuid),
  save_for_later(uuid,uuid), create_brand(text,text,text,text[],text,text,text), accept_invite(),
  -- staff functions check the caller's role themselves
  topup_refund_preview(uuid), refund_topup(uuid,text,uuid), advance_placement(uuid,text,text,text,bigint,uuid), refund_live_placement(uuid,text,uuid),
  lower_placement_cost(uuid,bigint,text,uuid), resolve_cancellation(uuid,boolean,text,uuid), log_placement(uuid,uuid,bigint,text,text,text,text,uuid),
  save_awaiting_funds(uuid,uuid,text,uuid), manual_adjustment(uuid,bigint,text,text,timestamptz,text,uuid), recompute_tier(uuid), check_balances()
to authenticated;

-- Logos and screenshots: public to view, writable only inside your own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 1048576, array['image/png','image/jpeg','image/webp']),
       ('screenshots', 'screenshots', true, 5242880, array['image/png','image/jpeg','image/webp']) on conflict (id) do nothing;
create policy logo_write on storage.objects for insert to authenticated with check (bucket_id = 'logos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy screenshot_write on storage.objects for insert to authenticated with check (bucket_id = 'screenshots' and (select app.is_admin()));
