-- Coverage IQ Media Wallet: money functions.
-- Every function that moves credit locks the client row first, so two requests can never spend the same dirham.
-- Errors are raised as stable codes (message) with JSON detail; the app maps them to human wording.

---------------------------------------------------------------- helpers
create or replace function app.is_service() returns boolean language sql stable set search_path = '' as $$
  select coalesce(auth.role(), '') = 'service_role' or session_user in ('postgres','supabase_admin') $$;
create or replace function app.my_client_id() returns uuid language sql stable security definer set search_path = '' as $$
  select client_id from public.profiles where id = auth.uid() $$;
create or replace function app.my_role() returns text language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid() $$;
create or replace function app.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(app.my_role() in ('admin','owner'), false) $$;

create or replace function app.fail(p_code text, p_detail jsonb default '{}') returns void language plpgsql set search_path = '' as $$
begin raise exception '%', p_code using errcode = 'P0001', detail = p_detail::text; end $$;

-- Only trusted server code may act on someone else's behalf.
create or replace function app.actor(p_actor uuid) returns uuid language sql stable set search_path = '' as $$
  select case when app.is_service() then p_actor else auth.uid() end $$;
create or replace function app.need_admin() returns void language plpgsql stable set search_path = '' as $$
begin if not (app.is_service() or app.is_admin()) then perform app.fail('forbidden'); end if; end $$;
create or replace function app.need_client(p_client uuid) returns void language plpgsql stable set search_path = '' as $$
begin
  if app.is_service() or app.is_admin() or (p_client is not null and p_client = app.my_client_id()) then return; end if;
  perform app.fail('forbidden');
end $$;
create or replace function app.need_reason(p_reason text) returns void language plpgsql immutable set search_path = '' as $$
begin if length(trim(coalesce(p_reason,''))) < 10 then perform app.fail('reason_required'); end if; end $$;

create or replace function app.lock_client(p_client uuid) returns public.clients language plpgsql set search_path = '' as $$
declare c public.clients;
begin
  select * into c from public.clients where id = p_client for update;
  if not found then perform app.fail('not_found'); end if;
  return c;
end $$;

create or replace function app.rules() returns jsonb language sql stable security definer set search_path = '' as $$
  select data || jsonb_build_object('version', version) from public.rules where is_current $$;
create or replace function app.rank(p_tier text) returns int language sql immutable set search_path = '' as $$
  select case p_tier when 'silver' then 1 when 'gold' then 2 when 'platinum' then 3 else 0 end $$;
create or replace function app.tier_rule(p_tier text) returns jsonb language sql stable set search_path = '' as $$
  select t from jsonb_array_elements(app.rules()->'tiers') t where t->>'key' = p_tier $$;

-- Display helpers for notification text. Always integer arithmetic.
create or replace function app.aed(p_fils bigint) returns text language sql immutable set search_path = '' as $$
  select case when p_fils < 0 then '-' else '' end || to_char(abs(p_fils) / 100, 'FM999,999,999,990') || '.' || lpad((abs(p_fils) % 100)::text, 2, '0') $$;
create or replace function app.aed_short(p_fils bigint) returns text language sql immutable set search_path = '' as $$
  select case when p_fils % 100 = 0 then to_char(p_fils / 100, 'FM999,999,999,990') else app.aed(p_fils) end $$;
create or replace function app.tier_name(p_tier text, p_ar boolean default false) returns text language sql immutable set search_path = '' as $$
  select case p_tier when 'silver' then case when p_ar then 'الفضية' else 'Silver' end
                     when 'gold' then case when p_ar then 'الذهبية' else 'Gold' end
                     when 'platinum' then case when p_ar then 'البلاتينية' else 'Platinum' end
                     else case when p_ar then 'عضو' else 'Member' end end $$;
create or replace function app.end_of_day(p_at timestamptz) returns timestamptz language sql immutable set search_path = '' as $$
  select ((p_at at time zone 'Asia/Dubai')::date + time '23:59:59') at time zone 'Asia/Dubai' $$;
create or replace function app.credit_expiry(p_from timestamptz) returns timestamptz language sql stable set search_path = '' as $$
  select app.end_of_day(((p_from at time zone 'Asia/Dubai') + make_interval(months => (app.rules()->'expiry'->>'months')::int)) at time zone 'Asia/Dubai') $$;
create or replace function app.grace_expiry() returns timestamptz language sql stable set search_path = '' as $$
  select app.end_of_day(((app.now() at time zone 'Asia/Dubai') + make_interval(days => (app.rules()->'expiry'->>'grace_days')::int)) at time zone 'Asia/Dubai') $$;

create or replace function app.audit(p_actor uuid, p_action text, p_entity text, p_entity_id text, p_client uuid, p_before jsonb, p_after jsonb, p_reason text default null)
returns void language sql set search_path = '' as $$
  insert into public.audit_log (actor_id, action, entity, entity_id, client_id, before, after, reason)
  values (p_actor, p_action, p_entity, p_entity_id, p_client, p_before, p_after, p_reason) $$;

create or replace function app.next_number(p_series text) returns text language plpgsql set search_path = '' as $$
declare y int := extract(year from app.now() at time zone 'Asia/Dubai'); n int;
begin
  insert into public.invoice_counter (series, year, next) values (p_series, y, 2)
  on conflict (series, year) do update set next = public.invoice_counter.next + 1
  returning next - 1 into n;
  return p_series || '-' || y || '-' || lpad(n::text, 6, '0');
end $$;

---------------------------------------------------------------- notifications
create or replace function app.render(p_template text, p_vars jsonb, p_ar boolean) returns text language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb; r text := p_template;
begin
  for k, v in select * from jsonb_each(coalesce(p_vars,'{}')) loop
    r := replace(r, '{' || k || '}', coalesce(case when jsonb_typeof(v) = 'object' then v->>(case when p_ar then 'ar' else 'en' end) else v #>> '{}' end, ''));
  end loop;
  return trim(r);
end $$;

create or replace function app.next_digest(p_frequency text) returns timestamptz language sql stable set search_path = '' as $$
  -- 09:00 Dubai: tomorrow for daily, next Monday for weekly.
  select case p_frequency
    when 'daily' then (((app.now() at time zone 'Asia/Dubai')::date + 1) + time '09:00') at time zone 'Asia/Dubai'
    when 'weekly' then (date_trunc('week', app.now() at time zone 'Asia/Dubai') + interval '7 days 9 hours') at time zone 'Asia/Dubai'
    else app.now() end $$;

create or replace function app.notify(p_client uuid, p_kind text, p_vars jsonb, p_dedupe text, p_data jsonb default '{}')
returns void language plpgsql set search_path = '' as $$
declare t jsonb := app.rules()->'nudges'->p_kind; u record; ch text; critical boolean := p_kind in ('placement_live','topup_success','refund_issued','topup_refunded');
begin
  if t is null or not coalesce((t->>'enabled')::boolean, true) then return; end if;
  for u in select p.id, coalesce(np.in_app, true) in_app, coalesce(np.email, true) email, coalesce(np.frequency, 'instant') frequency
           from public.profiles p left join public.notification_prefs np on np.user_id = p.id and np.kind = p_kind
           where p.client_id = p_client loop
    foreach ch in array array['in_app','email'] loop
      if not critical and ((ch = 'in_app' and not u.in_app) or (ch = 'email' and not u.email)) then continue; end if;
      insert into public.notifications (client_id, user_id, kind, title, body, title_ar, body_ar, data, channel, send_after, dedupe_key)
      values (p_client, u.id, p_kind,
        app.render(t->>'title', p_vars, false), app.render(t->>'body', p_vars, false),
        app.render(t->>'title_ar', p_vars, true), app.render(t->>'body_ar', p_vars, true),
        coalesce(p_data,'{}'), ch,
        case when ch = 'email' then case when critical then app.now() else app.next_digest(u.frequency) end end,
        p_dedupe || ':' || u.id || ':' || ch)
      on conflict (dedupe_key) do nothing;
    end loop;
  end loop;
end $$;

-- A nudge whose condition has passed leaves the feed, and its unsent email is dropped.
create or replace function app.supersede(p_client uuid, p_kind text, p_except text default null) returns void language sql set search_path = '' as $$
  update public.notifications set superseded_at = app.now()
  where client_id = p_client and kind = p_kind and superseded_at is null
    and (p_except is null or not starts_with(dedupe_key, p_except || ':')) $$;

---------------------------------------------------------------- balances
-- Holds are backed by lots in exactly the order they would be spent (oldest top-up first, bonus before paid).
-- "free" is what is left of each lot after that; only free credit can expire.
create or replace function app.lot_state(p_client uuid, p_as_of timestamptz)
returns table (lot_id uuid, remaining bigint, protected bigint, free bigint, lapsed boolean, ord bigint) language sql stable set search_path = '' as $$
  with h as (select coalesce(sum(amount_fils),0)::bigint held from public.holds where client_id = p_client and status = 'active'),
  l as (
    select id, remaining_fils, expires_at < p_as_of as lapsed,
      row_number() over w as ord,
      (sum(remaining_fils) over w - remaining_fils)::bigint as before
    from public.credit_lots where client_id = p_client and remaining_fils > 0
    window w as (order by source_at, (source_kind <> 'bonus'), seq)
  )
  select l.id, l.remaining_fils, least(l.remaining_fils, greatest(0, h.held - l.before))::bigint,
    (l.remaining_fils - least(l.remaining_fils, greatest(0, h.held - l.before)))::bigint, l.lapsed, l.ord
  from l, h $$;

create or replace function app.balances(p_client uuid, out total bigint, out reserved bigint, out available bigint) language sql stable set search_path = '' as $$
  select t, r, t - r from
    (select coalesce(sum(remaining) - coalesce(sum(free) filter (where lapsed),0), 0)::bigint t from app.lot_state(p_client, app.now())) a,
    (select coalesce(sum(amount_fils),0)::bigint r from public.holds where client_id = p_client and status = 'active') b $$;

create or replace function app.entry(p_client uuid, p_type text, p_amount bigint, p_actor uuid, p_lot uuid default null, p_placement uuid default null,
  p_topup uuid default null, p_breakdown jsonb default '{}', p_reason text default null, p_reverses uuid default null, p_key text default null)
returns uuid language sql set search_path = '' as $$
  insert into public.ledger_entries (client_id, type, amount_fils, actor_id, lot_id, placement_id, topup_id, breakdown, reason, reverses_entry_id, idempotency_key)
  values (p_client, p_type, p_amount, p_actor, p_lot, p_placement, p_topup, coalesce(p_breakdown,'{}'), p_reason, p_reverses, p_key) returning id $$;

create or replace function app.move(p_entry uuid, p_lot uuid, p_amount bigint) returns void language plpgsql set search_path = '' as $$
begin
  if p_amount = 0 then return; end if;
  update public.credit_lots set remaining_fils = remaining_fils + p_amount where id = p_lot;
  insert into public.lot_movements (entry_id, lot_id, amount_fils) values (p_entry, p_lot, p_amount);
end $$;

create or replace function app.new_lot(p_entry uuid, p_client uuid, p_topup uuid, p_kind text, p_source_kind text, p_source_at timestamptz, p_amount bigint, p_expires timestamptz)
returns uuid language plpgsql set search_path = '' as $$
declare v uuid;
begin
  insert into public.credit_lots (client_id, topup_id, kind, source_kind, source_at, original_fils, remaining_fils, expires_at)
  values (p_client, p_topup, p_kind, p_source_kind, p_source_at, p_amount, p_amount, p_expires) returning id into v;
  insert into public.lot_movements (entry_id, lot_id, amount_fils) values (p_entry, v, p_amount);
  return v;
end $$;

-- Take credit out of the wallet in spending order.
create or replace function app.consume(p_client uuid, p_entry uuid, p_amount bigint) returns void language plpgsql set search_path = '' as $$
declare l record; need bigint := p_amount; take bigint;
begin
  for l in select lot_id, remaining from app.lot_state(p_client, app.now()) order by ord loop
    exit when need = 0;
    take := least(need, l.remaining);
    perform app.move(p_entry, l.lot_id, -take);
    need := need - take;
  end loop;
  if need > 0 then perform app.fail('insufficient_funds', jsonb_build_object('shortfall', need)); end if;
end $$;

create or replace function app.expire_client(p_client uuid) returns bigint language plpgsql set search_path = '' as $$
declare l record; e uuid; total bigint := 0;
begin
  for l in select s.*, c.topup_id, c.expires_at from app.lot_state(p_client, app.now()) s join public.credit_lots c on c.id = s.lot_id where s.lapsed and s.free > 0 order by s.ord loop
    e := app.entry(p_client, 'expiry', -l.free, null, l.lot_id, null, l.topup_id, jsonb_build_object('expired_at', l.expires_at));
    perform app.move(e, l.lot_id, -l.free);
    total := total + l.free;
  end loop;
  return total;
end $$;

-- Credit released from a hold after its lot lapsed comes back with a fresh grace period.
-- Callers run expire_client first, so anything lapsed and free here was just released.
create or replace function app.grant_grace(p_client uuid, p_entry uuid) returns void language plpgsql set search_path = '' as $$
declare l record;
begin
  for l in select s.*, c.topup_id, c.source_kind, c.source_at from app.lot_state(p_client, app.now()) s join public.credit_lots c on c.id = s.lot_id where s.lapsed and s.free > 0 order by s.ord loop
    perform app.move(p_entry, l.lot_id, -l.free);
    perform app.new_lot(p_entry, p_client, l.topup_id, 'grace', l.source_kind, l.source_at, l.free, app.grace_expiry());
  end loop;
end $$;

---------------------------------------------------------------- tiers and vouchers
create or replace function app.recompute_tier(p_client uuid) returns text language plpgsql set search_path = '' as $$
declare r jsonb := app.rules(); c public.clients; spend bigint; new_tier text := 'member'; t jsonb; k text; q text; now_dxb timestamp := app.now() at time zone 'Asia/Dubai';
begin
  select * into c from public.clients where id = p_client;
  select coalesce(-sum(amount_fils),0) into spend from public.ledger_entries where client_id = p_client and type in ('deduction','refund');
  for t in select value from jsonb_array_elements(r->'tiers') order by (value->>'threshold_fils')::bigint loop
    if spend >= (t->>'threshold_fils')::bigint then new_tier := t->>'key'; end if;
  end loop;
  update public.clients set tier = new_tier, tier_progress_fils = spend where id = p_client and (tier, tier_progress_fils) is distinct from (new_tier, spend);

  -- Unused vouchers from a lost tier are revoked; used ones stay used.
  update public.vouchers set status = 'revoked' where client_id = p_client and status = 'available'
    and (app.rank(granted_by_tier) > app.rank(new_tier) or expires_at < app.now());

  for t in select value from jsonb_array_elements(r->'tiers') where app.rank(value->>'key') <= app.rank(new_tier) loop
    k := t->>'key';
    for i in 1..coalesce((t->>'digital_vouchers')::int,0) loop
      insert into public.vouchers (client_id, kind, max_list_fils, granted_by_tier, grant_key)
      values (p_client, 'digital_feature', (t->>'digital_voucher_max_fils')::bigint, k, k || ':digital:' || i)
      on conflict (client_id, grant_key) do update set status = 'available' where public.vouchers.status = 'revoked';
    end loop;
    q := to_char(now_dxb, 'YYYY"Q"Q');
    for i in 1..coalesce((t->>'tier1_quarterly')::int,0) loop
      insert into public.vouchers (client_id, kind, max_list_fils, granted_by_tier, grant_key, expires_at)
      values (p_client, 'tier1_placement', null, k, k || ':tier1:' || q || ':' || i,
              (date_trunc('quarter', now_dxb) + interval '3 months' - interval '1 second') at time zone 'Asia/Dubai')
      on conflict (client_id, grant_key) do update set status = 'available' where public.vouchers.status = 'revoked';
    end loop;
  end loop;

  if new_tier <> c.tier then
    t := app.tier_rule(new_tier);
    if app.rank(new_tier) > app.rank(c.tier) then
      perform app.notify(p_client, 'tier_reached', jsonb_build_object(
        'tier', jsonb_build_object('en', app.tier_name(new_tier), 'ar', app.tier_name(new_tier, true)),
        'perk_summary', jsonb_build_object('en', t->>'summary', 'ar', t->>'summary_ar')), 'tier_reached:' || gen_random_uuid(), jsonb_build_object('tier', new_tier));
    else
      perform app.notify(p_client, 'tier_lost', jsonb_build_object('tier', jsonb_build_object('en', app.tier_name(new_tier), 'ar', app.tier_name(new_tier, true))),
        'tier_lost:' || gen_random_uuid(), jsonb_build_object('tier', new_tier));
    end if;
  end if;
  return new_tier;
end $$;

-- Cancelling a voucher placement gives the voucher back only while the client still holds the tier behind it.
create or replace function app.return_voucher(p_voucher uuid) returns void language sql set search_path = '' as $$
  update public.vouchers v set used_on_placement_id = null,
    status = case when app.rank(v.granted_by_tier) <= app.rank(c.tier) and (v.expires_at is null or v.expires_at >= app.now()) then 'available' else 'revoked' end
  from public.clients c where v.id = p_voucher and c.id = v.client_id $$;

---------------------------------------------------------------- pricing (the only place a placement price is worked out)
create or replace function app.promo_error(p_code text, p_kind text, p_tier text, p_pub_tier text, p_package text) returns text language plpgsql stable set search_path = '' as $$
declare p public.promo_codes;
begin
  select * into p from public.promo_codes where code = upper(trim(p_code));
  if not found or not p.active or p.starts_at > app.now() then return 'promo_not_found'; end if;
  if p.kind <> p_kind then return case when p_kind = 'placement_pct' then 'promo_topup_only' else 'promo_placement_only' end; end if;
  if p.ends_at <= app.now() then return 'promo_expired'; end if;
  if p.max_uses is not null and p.uses >= p.max_uses then return 'promo_used_up'; end if;
  if cardinality(p.allowed_tiers) > 0 and not p_tier = any(p.allowed_tiers) then return 'promo_tier'; end if;
  if p_pub_tier is not null and cardinality(p.allowed_pub_tiers) > 0 and not p_pub_tier = any(p.allowed_pub_tiers) then return 'promo_publication'; end if;
  if p_package is not null and cardinality(p.allowed_packages) > 0 and not p_package = any(p.allowed_packages) then return 'promo_package'; end if;
  return null;
end $$;

create or replace function app.price(p_client uuid, p_pub public.publications, p_promo text, p_voucher uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare r jsonb := app.rules(); c public.clients; o public.offers; v public.vouchers; code public.promo_codes; err text;
  tier_bp int; vol_bp int := 0; promo_bp int := 0; offer_bp int := 0; raw_bp int; bp int; n int; charged bigint; month_start timestamptz;
begin
  select * into c from public.clients where id = p_client;
  if p_voucher is not null then
    select * into v from public.vouchers where id = p_voucher and client_id = p_client;
    if not found or v.status <> 'available' or v.expires_at < app.now() then perform app.fail('voucher_unavailable'); end if;
    if (v.kind = 'digital_feature' and p_pub.tier <> 'digital') or (v.kind = 'tier1_placement' and p_pub.tier <> 'tier1') then perform app.fail('voucher_wrong_tier'); end if;
    if v.max_list_fils is not null and p_pub.list_price_fils > v.max_list_fils then perform app.fail('voucher_too_small', jsonb_build_object('max', v.max_list_fils)); end if;
    return jsonb_build_object('list', p_pub.list_price_fils, 'charged', 0, 'discount', 0, 'raw_bp', 0, 'applied_bp', 0, 'cap_bp', (r->>'deduction_cap_bp')::int,
      'capped', false, 'items', '[]'::jsonb, 'voucher', true, 'rules_version', r->'version');
  end if;

  tier_bp := coalesce((app.tier_rule(c.tier)->>'discount_bp')::int, 0);
  month_start := date_trunc('month', app.now() at time zone 'Asia/Dubai') at time zone 'Asia/Dubai';
  select count(*) into n from public.placements where client_id = p_client and requested_at >= month_start and status in ('requested','pitching','secured','live');
  if n + 1 >= (r->'volume'->>'trigger_count')::int then vol_bp := (r->'volume'->>'bp')::int; end if;
  if nullif(trim(p_promo),'') is not null then
    err := app.promo_error(p_promo, 'placement_pct', c.tier, p_pub.tier, null);
    if err is null then select * into code from public.promo_codes where promo_codes.code = upper(trim(p_promo)); promo_bp := code.value_bp; end if;
  end if;
  select * into o from public.offers where active and starts_at <= app.now() and ends_at > app.now()
    and (pub_tier is null or pub_tier = p_pub.tier) and (language is null or language = any(p_pub.languages)) order by value_bp desc, ends_at limit 1;
  if found then offer_bp := o.value_bp; end if;

  raw_bp := tier_bp + vol_bp + promo_bp + offer_bp;
  bp := least(raw_bp, (r->>'deduction_cap_bp')::int);
  charged := (p_pub.list_price_fils * (10000 - bp)) / 10000;  -- integer division floors, in the client's favour
  return jsonb_build_object('list', p_pub.list_price_fils, 'charged', charged, 'discount', p_pub.list_price_fils - charged,
    'raw_bp', raw_bp, 'applied_bp', bp, 'cap_bp', (r->>'deduction_cap_bp')::int, 'capped', raw_bp > bp, 'voucher', false,
    'promo_error', err, 'promo_code_id', code.id, 'rules_version', r->'version',
    'items', (select coalesce(jsonb_agg(i), '[]') from (values
        ('tier', tier_bp, app.tier_name(c.tier), app.tier_name(c.tier, true)), ('volume', vol_bp, null, null),
        ('promo', promo_bp, code.code, code.code), ('offer', offer_bp, o.title, o.title_ar)) x(k, b, l, la)
      cross join lateral (select jsonb_build_object('kind', k, 'bp', b, 'label', l, 'label_ar', la, 'amount', p_pub.list_price_fils - (p_pub.list_price_fils * (10000 - b)) / 10000) i) y where b > 0));
end $$;

create or replace function app.alternatives(p_client uuid, p_pub uuid) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(x order by (x->>'charged')::bigint desc), '[]') from (
    select jsonb_build_object('id', p.id, 'name', p.name, 'name_ar', p.name_ar, 'tier', p.tier, 'charged', (app.price(p_client, p, null, null)->>'charged')::bigint) x
    from public.publications p, public.publications o
    where o.id = p_pub and p.id <> o.id and p.active and p.sectors && o.sectors and p.markets && o.markets
      and (app.price(p_client, p, null, null)->>'charged')::bigint <= (select available from app.balances(p_client))
    order by (p.tier = o.tier) desc, p.list_price_fils desc limit 3) s $$;

---------------------------------------------------------------- nudges
create or replace function app.evaluate_nudges(p_client uuid) returns void language plpgsql set search_path = '' as $$
declare r jsonb := app.rules(); c public.clients; b record; t jsonb; go bigint; threshold bigint; key text; low bigint; s record; g record; d int; secs bigint;
begin
  select * into c from public.clients where id = p_client;
  select * into b from app.balances(p_client);

  -- Almost at the next tier. The amount is always worked out live.
  select value into t from jsonb_array_elements(r->'tiers') where (value->>'threshold_fils')::bigint > c.tier_progress_fils order by (value->>'threshold_fils')::bigint limit 1;
  if t is not null then
    threshold := (t->>'threshold_fils')::bigint; go := threshold - c.tier_progress_fils;
  end if;
  if t is not null and go <= greatest((r->'tier_almost'->>'within_fils')::bigint, threshold * (r->'tier_almost'->>'within_bp')::bigint / 10000) then
    key := 'tier_almost:' || p_client || ':' || (t->>'key') || ':' || go || ':' || (select count(*) from public.ledger_entries where client_id = p_client and type in ('deduction','refund'));
    perform app.supersede(p_client, 'tier_almost', key);
    perform app.notify(p_client, 'tier_almost', jsonb_build_object('to_go', app.aed_short(go),
      'tier', jsonb_build_object('en', app.tier_name(t->>'key'), 'ar', app.tier_name(t->>'key', true)),
      'perk', jsonb_build_object('en', t->>'unlock', 'ar', t->>'unlock_ar')), key, jsonb_build_object('to_go_fils', go, 'tier', t->>'key'));
  else
    perform app.supersede(p_client, 'tier_almost');
  end if;

  -- Low balance: once each time the balance drops below the line. New, never-funded wallets are left alone.
  low := app.low_balance_line();
  if b.available < low and exists (select 1 from public.ledger_entries where client_id = p_client) then
    if not exists (select 1 from public.notifications where client_id = p_client and kind = 'low_balance' and superseded_at is null) then
      perform app.notify(p_client, 'low_balance', jsonb_build_object('available', app.aed(b.available)), 'low_balance:' || gen_random_uuid());
    end if;
  else
    perform app.supersede(p_client, 'low_balance');
  end if;

  -- Saved or awaiting placements that the balance now covers.
  for s in select p.*, sl.client_id is not null as saved from public.shortlist sl join public.publications p on p.id = sl.publication_id where sl.client_id = p_client and sl.notified_at is null and p.active loop
    if (app.price(p_client, (select x from public.publications x where x.id = s.id), null, null)->>'charged')::bigint <= b.available then
      perform app.notify(p_client, 'funds_now_cover', jsonb_build_object('publication', jsonb_build_object('en', s.name, 'ar', s.name_ar)), 'funds_now_cover:' || gen_random_uuid(), jsonb_build_object('publication_id', s.id));
      update public.shortlist set notified_at = app.now() where client_id = p_client and publication_id = s.id;
    end if;
  end loop;
  for s in select pl.id, pl.publication_id, p.name, p.name_ar, (app.price(p_client, p, null, null)->>'charged')::bigint price
           from public.placements pl join public.publications p on p.id = pl.publication_id
           where pl.client_id = p_client and pl.status = 'awaiting_funds' and pl.funds_notified_at is null loop
    if s.price <= b.available then
      perform app.notify(p_client, 'funds_now_cover', jsonb_build_object('publication', jsonb_build_object('en', s.name, 'ar', s.name_ar)), 'funds_now_cover:' || s.id, jsonb_build_object('placement_id', s.id));
      update public.placements set funds_notified_at = app.now() where id = s.id;
    end if;
  end loop;

  -- Credit about to expire. Each lot date warns once per bracket (60 / 30 / 7 days).
  for g in select c2.expires_at, sum(ls.free)::bigint amount from app.lot_state(p_client, app.now()) ls join public.credit_lots c2 on c2.id = ls.lot_id
           where not ls.lapsed and ls.free > 0 group by c2.expires_at loop
    select min(x::int) into d from jsonb_array_elements_text(r->'expiry'->'warning_days') x
      where (g.expires_at at time zone 'Asia/Dubai')::date - (app.now() at time zone 'Asia/Dubai')::date <= x::int;
    if d is not null then
      perform app.notify(p_client, 'credit_expiring', jsonb_build_object('amount', app.aed(g.amount), 'date', to_char(g.expires_at at time zone 'Asia/Dubai', 'FMDD/MM/YYYY')),
        'credit_expiring:' || p_client || ':' || extract(epoch from g.expires_at)::bigint || ':' || d);
    end if;
  end loop;

  -- Offers and codes this client can use that end soon.
  for s in
    select 'offer:' || id k, title en, title_ar ar, ends_at from public.offers where active and starts_at <= app.now()
    union all
    select 'code:' || id, 'Promo code ' || code, 'رمز العرض ' || code, ends_at from public.promo_codes
      where active and starts_at <= app.now() and ends_at is not null and (max_uses is null or uses < max_uses)
        and (cardinality(allowed_tiers) = 0 or c.tier = any(allowed_tiers))
  loop
    secs := extract(epoch from s.ends_at - app.now());
    if secs > 0 and secs <= (r->>'promo_expiring_hours')::int * 3600 then
      d := greatest(1, secs / 3600);
      perform app.notify(p_client, 'promo_expiring', jsonb_build_object('offer', jsonb_build_object('en', s.en, 'ar', s.ar),
        'time_left', jsonb_build_object('en', d || case when d = 1 then ' hour' else ' hours' end, 'ar', d || ' ساعة')), 'promo_expiring:' || s.k || ':' || p_client);
    end if;
  end loop;
end $$;

-- AED 3,000 or the cheapest tier-1 price, whichever is higher.
create or replace function app.low_balance_line() returns bigint language sql stable set search_path = '' as $$
  select greatest((app.rules()->>'low_balance_fils')::bigint, coalesce((select min(list_price_fils) from public.publications where active and tier = 'tier1'), 0)) $$;

create or replace function app.after_money(p_client uuid) returns void language plpgsql set search_path = '' as $$
begin
  perform app.recompute_tier(p_client);
  perform app.evaluate_nudges(p_client);
end $$;

---------------------------------------------------------------- public: read
create or replace function public.wallet_summary(p_client_id uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.clients; b record; r jsonb := app.rules(); t jsonb; nx bigint;
begin
  perform app.need_client(p_client_id);
  select * into c from public.clients where id = p_client_id;
  if not found then perform app.fail('not_found'); end if;
  select * into b from app.balances(p_client_id);
  select value into t from jsonb_array_elements(r->'tiers') where (value->>'threshold_fils')::bigint > c.tier_progress_fils order by (value->>'threshold_fils')::bigint limit 1;
  nx := (t->>'threshold_fils')::bigint;
  return jsonb_build_object('total', b.total, 'reserved', b.reserved, 'available', b.available,
    'tier', c.tier, 'progress', c.tier_progress_fils, 'next_tier', t->>'key', 'next_threshold', nx, 'to_go', nx - c.tier_progress_fils,
    'unlock', t->>'unlock', 'unlock_ar', t->>'unlock_ar',
    'near', coalesce(nx - c.tier_progress_fils <= greatest((r->'tier_almost'->>'within_fils')::bigint, nx * (r->'tier_almost'->>'within_bp')::bigint / 10000), false),
    'low_balance_line', app.low_balance_line(), 'low_balance', b.available < app.low_balance_line(),
    'expiring', (select coalesce(jsonb_agg(jsonb_build_object('expires_at', e, 'amount', a) order by e), '[]') from
      (select l.expires_at e, sum(s.free)::bigint a from app.lot_state(p_client_id, app.now()) s join public.credit_lots l on l.id = s.lot_id
       where not s.lapsed and s.free > 0 and l.expires_at < app.now() + make_interval(days => (select max(x::int) from jsonb_array_elements_text(r->'expiry'->'warning_days') x)) group by 1) q),
    'funded', exists (select 1 from public.ledger_entries where client_id = p_client_id));
end $$;

-- The part of the rulebook clients may see. The margin ceiling and nudge triggers stay internal.
create or replace function public.public_rules() returns jsonb language sql stable security definer set search_path = '' as $$
  select app.rules() - 'margin_ceiling_bp' - 'nudges' - 'low_balance_fils' - 'tier_almost' - 'promo_expiring_hours' $$;

create or replace function public.quote_placement(p_client_id uuid, p_publication_id uuid, p_promo_code text default null, p_voucher_id uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p public.publications; q jsonb; b record;
begin
  perform app.need_client(p_client_id);
  select * into p from public.publications where id = p_publication_id and active;
  if not found then perform app.fail('publication_unavailable'); end if;
  q := app.price(p_client_id, p, p_promo_code, p_voucher_id);
  select * into b from app.balances(p_client_id);
  return q || jsonb_build_object('available', b.available, 'after', b.available - (q->>'charged')::bigint, 'shortfall', greatest(0, (q->>'charged')::bigint - b.available),
    'alternatives', case when (q->>'charged')::bigint > b.available then app.alternatives(p_client_id, p_publication_id) else '[]'::jsonb end);
end $$;

-- "Your price" for the whole rate card in one call.
create or replace function public.rate_card_prices(p_client_id uuid) returns table (publication_id uuid, quote jsonb) language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.need_client(p_client_id);
  return query select p.id, app.price(p_client_id, p, null, null) from public.publications p where p.active;
end $$;

---------------------------------------------------------------- public: top-ups
create or replace function app.topup_terms(p_client uuid, p_package text, p_amount bigint, p_promo text) returns jsonb language plpgsql stable set search_path = '' as $$
declare r jsonb := app.rules(); pk jsonb; amt bigint; bp int; err text; code public.promo_codes; t text; bonus bigint; vat bigint;
begin
  if p_package = 'custom' then
    amt := p_amount;
    if amt is null or amt < (r->>'custom_min_fils')::bigint then perform app.fail('below_minimum', jsonb_build_object('min', r->'custom_min_fils')); end if;
    if amt > 100000000 then perform app.fail('above_maximum', '{"max":100000000}'); end if;
    select coalesce(max((x->>'bonus_bp')::int),0) into bp from jsonb_array_elements(r->'custom_bands') x where amt >= (x->>'min_fils')::bigint;
  else
    select value into pk from jsonb_array_elements(r->'packages') where value->>'key' = p_package;
    if pk is null then perform app.fail('unknown_package'); end if;
    amt := (pk->>'amount_fils')::bigint; bp := (pk->>'bonus_bp')::int;
  end if;
  if nullif(trim(p_promo),'') is not null then
    select tier into t from public.clients where id = p_client;
    err := app.promo_error(p_promo, 'topup_bonus_pct', t, null, p_package);
    if err is null then select * into code from public.promo_codes where promo_codes.code = upper(trim(p_promo)); bp := bp + code.value_bp; end if;
  end if;
  bonus := amt * bp / 10000;
  vat := (amt * (r->>'vat_bp')::int + 5000) / 10000;   -- half-up
  return jsonb_build_object('package', p_package, 'amount', amt, 'bonus', bonus, 'bonus_bp', bp, 'credit', amt + bonus, 'vat', vat, 'pay', amt + vat,
    'promo_error', err, 'promo_code_id', code.id, 'rules_version', r->'version');
end $$;

create or replace function public.quote_topup(p_client_id uuid, p_package text, p_amount_fils bigint default null, p_promo_code text default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin perform app.need_client(p_client_id); return app.topup_terms(p_client_id, p_package, p_amount_fils, p_promo_code); end $$;

create or replace function public.create_topup(p_client_id uuid, p_package text, p_amount_fils bigint default null, p_promo_code text default null, p_is_auto boolean default false, p_actor uuid default null) returns public.topups language plpgsql security definer set search_path = '' as $$
declare q jsonb; t public.topups;
begin
  perform app.need_client(p_client_id);
  q := app.topup_terms(p_client_id, p_package, p_amount_fils, p_promo_code);
  if q->>'promo_error' is not null then perform app.fail(q->>'promo_error'); end if;
  insert into public.topups (client_id, package, amount_fils, vat_fils, bonus_fils, bonus_rate_bp, promo_code_id, rules_version, created_by, is_auto)
  values (p_client_id, p_package, (q->>'amount')::bigint, (q->>'vat')::bigint, (q->>'bonus')::bigint, (q->>'bonus_bp')::int, (q->>'promo_code_id')::uuid, (q->>'rules_version')::int, app.actor(p_actor), p_is_auto and app.is_service())
  returning * into t;
  return t;
end $$;

-- Called only by the verified Stripe webhook (service role). Replays return the same result and credit nothing.
create or replace function public.credit_topup(p_topup_id uuid, p_payment_intent text default null) returns public.topups language plpgsql security definer set search_path = '' as $$
declare t public.topups; e uuid;
begin
  if not app.is_service() then perform app.fail('forbidden'); end if;
  select * into t from public.topups where id = p_topup_id;
  if not found then perform app.fail('not_found'); end if;
  perform app.lock_client(t.client_id);
  select * into t from public.topups where id = p_topup_id for update;
  if t.status in ('paid','refunded') then return t; end if;
  perform app.expire_client(t.client_id);
  update public.topups set status = 'paid', paid_at = app.now(), stripe_payment_intent = coalesce(p_payment_intent, stripe_payment_intent), invoice_number = app.next_number('CIQ')
    where id = t.id returning * into t;
  e := app.entry(t.client_id, 'topup_paid', t.amount_fils, t.created_by, null, null, t.id, jsonb_build_object('package', t.package, 'vat', t.vat_fils), null, null, 'topup:' || t.id || ':paid');
  perform app.new_lot(e, t.client_id, t.id, 'paid', 'paid', t.paid_at, t.amount_fils, app.credit_expiry(t.paid_at));
  if t.bonus_fils > 0 then
    e := app.entry(t.client_id, 'topup_bonus', t.bonus_fils, t.created_by, null, null, t.id, jsonb_build_object('package', t.package, 'bonus_bp', t.bonus_rate_bp), null, null, 'topup:' || t.id || ':bonus');
    perform app.new_lot(e, t.client_id, t.id, 'bonus', 'bonus', t.paid_at, t.bonus_fils, app.credit_expiry(t.paid_at));
  end if;
  if t.promo_code_id is not null then update public.promo_codes set uses = uses + 1 where id = t.promo_code_id; end if;
  perform app.notify(t.client_id, 'topup_success', jsonb_build_object('credit', app.aed(t.amount_fils + t.bonus_fils), 'bonus', app.aed(t.bonus_fils)), 'topup_success:' || t.id, jsonb_build_object('topup_id', t.id));
  perform app.after_money(t.client_id);
  return t;
end $$;

create or replace function public.fail_topup(p_topup_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_service() then perform app.fail('forbidden'); end if;
  update public.topups set status = 'failed' where id = p_topup_id and status = 'pending';
end $$;

create or replace function app.topup_refund_terms(p_topup uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare t public.topups; r jsonb := app.rules(); spent bigint; paid_left bigint; bonus_left bigint; used bigint; cash bigint; avail bigint; why text;
begin
  select * into t from public.topups where id = p_topup;
  if not found then perform app.fail('not_found'); end if;
  select coalesce(-sum(m.amount_fils),0) into spent from public.lot_movements m join public.credit_lots l on l.id = m.lot_id join public.ledger_entries e on e.id = m.entry_id
    where l.topup_id = t.id and e.type in ('deduction','refund');
  select coalesce(sum(remaining_fils) filter (where source_kind = 'paid'),0), coalesce(sum(remaining_fils) filter (where source_kind = 'bonus'),0) into paid_left, bonus_left
    from public.credit_lots where topup_id = t.id;
  used := t.bonus_fils - bonus_left;
  cash := greatest(0, paid_left - used);
  select available into avail from app.balances(t.client_id);
  why := case when t.status <> 'paid' then 'topup_not_refundable'
    when t.paid_at < app.now() - make_interval(days => (r->>'topup_refund_days')::int) then 'topup_refund_window'
    when spent > 0 then 'topup_already_spent'
    when paid_left + bonus_left > avail then 'credit_on_hold'
    when cash = 0 then 'nothing_to_refund' end;
  return jsonb_build_object('allowed', why is null, 'why', why, 'days', r->'topup_refund_days', 'paid_credit', paid_left, 'clawback', bonus_left, 'bonus_used', used, 'spent', spent,
    'cash', cash, 'vat', case when t.amount_fils = 0 then 0 else (cash * t.vat_fils + t.amount_fils / 2) / t.amount_fils end);
end $$;
create or replace function public.topup_refund_preview(p_topup_id uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin perform app.need_admin(); return app.topup_refund_terms(p_topup_id); end $$;

create or replace function public.refund_topup(p_topup_id uuid, p_reason text, p_actor uuid default null) returns public.credit_notes language plpgsql security definer set search_path = '' as $$
declare t public.topups; q jsonb; n public.credit_notes; e uuid; l record; cash bigint; vat bigint; actor uuid := app.actor(p_actor);
begin
  perform app.need_admin(); perform app.need_reason(p_reason);
  select * into t from public.topups where id = p_topup_id;
  if not found then perform app.fail('not_found'); end if;
  perform app.lock_client(t.client_id);
  perform app.expire_client(t.client_id);
  q := app.topup_refund_terms(p_topup_id);
  if not (q->>'allowed')::boolean then perform app.fail(q->>'why', q); end if;
  cash := (q->>'cash')::bigint; vat := (q->>'vat')::bigint;
  if (q->>'clawback')::bigint > 0 then
    e := app.entry(t.client_id, 'bonus_clawback', -(q->>'clawback')::bigint, actor, null, null, t.id, '{}', p_reason);
    for l in select id, remaining_fils from public.credit_lots where topup_id = t.id and source_kind = 'bonus' and remaining_fils > 0 loop perform app.move(e, l.id, -l.remaining_fils); end loop;
  end if;
  e := app.entry(t.client_id, 'topup_refund', -(q->>'paid_credit')::bigint, actor, null, null, t.id, q, p_reason, (select id from public.ledger_entries where topup_id = t.id and type = 'topup_paid'));
  for l in select id, remaining_fils from public.credit_lots where topup_id = t.id and source_kind = 'paid' and remaining_fils > 0 loop perform app.move(e, l.id, -l.remaining_fils); end loop;
  update public.topups set status = 'refunded', refunded_at = app.now(), refund_cash_fils = cash, refund_vat_fils = vat where id = t.id;
  insert into public.credit_notes (number, topup_id, client_id, amount_fils, vat_fils, clawback_fils, bonus_used_fils, reason)
    values (app.next_number('CIQ-CN'), t.id, t.client_id, cash, vat, (q->>'clawback')::bigint, (q->>'bonus_used')::bigint, p_reason) returning * into n;
  perform app.audit(actor, 'topup.refund', 'topup', t.id::text, t.client_id, to_jsonb(t), q || jsonb_build_object('credit_note', n.number), p_reason);
  perform app.notify(t.client_id, 'topup_refunded', jsonb_build_object('amount', app.aed(cash + vat)), 'topup_refunded:' || t.id, jsonb_build_object('topup_id', t.id));
  perform app.after_money(t.client_id);
  return n;
end $$;

---------------------------------------------------------------- public: placements
create or replace function app.status_text(p_status text) returns jsonb language sql immutable set search_path = '' as $$
  select case p_status when 'pitching' then '{"en":"being pitched","ar":"قيد العرض على الناشر"}' when 'secured' then '{"en":"secured","ar":"مؤكدة"}'
    when 'requested' then '{"en":"requested","ar":"مطلوبة"}' when 'cancelled' then '{"en":"cancelled","ar":"ملغاة"}' else jsonb_build_object('en', p_status, 'ar', p_status)::text end::jsonb $$;

create or replace function app.notify_status(p public.placements, p_status text) returns void language plpgsql set search_path = '' as $$
declare pub public.publications;
begin
  select * into pub from public.publications where id = p.publication_id;
  perform app.notify(p.client_id, 'placement_status', jsonb_build_object('publication', jsonb_build_object('en', pub.name, 'ar', pub.name_ar), 'status', app.status_text(p_status)),
    'placement_status:' || p.id || ':' || p_status, jsonb_build_object('placement_id', p.id));
end $$;

-- p_charged_override may only lower the price. p_existing turns an "awaiting funds" row into a real request.
create or replace function app.open_placement(p_client uuid, p_pub uuid, p_promo text, p_voucher uuid, p_brief text, p_key text, p_actor uuid, p_charged_override bigint, p_existing uuid)
returns public.placements language plpgsql set search_path = '' as $$
declare pub public.publications; q jsonb; b record; pl public.placements; cut bigint := 0; charged bigint;
begin
  perform app.lock_client(p_client);
  if p_key is not null then
    select * into pl from public.placements where idempotency_key = p_key;
    if found then
      if pl.client_id <> p_client then perform app.fail('forbidden'); end if;
      return pl;
    end if;
  end if;
  if p_existing is not null and not exists (select 1 from public.placements where id = p_existing and status = 'awaiting_funds') then perform app.fail('wrong_status'); end if;
  select * into pub from public.publications where id = p_pub and active;
  if not found then perform app.fail('publication_unavailable'); end if;
  perform app.expire_client(p_client);
  q := app.price(p_client, pub, p_promo, p_voucher);
  if q->>'promo_error' is not null then perform app.fail(q->>'promo_error'); end if;
  charged := (q->>'charged')::bigint;
  if p_charged_override is not null then
    if p_charged_override > charged then perform app.fail('cannot_raise_price', jsonb_build_object('max', charged)); end if;
    if p_charged_override < 0 then perform app.fail('invalid_amount'); end if;
    cut := charged - p_charged_override; charged := p_charged_override;
  end if;
  select * into b from app.balances(p_client);
  if charged > b.available then
    perform app.fail('insufficient_funds', jsonb_build_object('charged', charged, 'available', b.available, 'shortfall', charged - b.available));
  end if;
  if p_existing is null then
    insert into public.placements (client_id, publication_id, status, list_price_fils, charged_fils, rules_version, brief, requested_by)
    values (p_client, pub.id, 'requested', pub.list_price_fils, charged, (q->>'rules_version')::int, left(coalesce(p_brief,''), 4000), p_actor) returning * into pl;
  end if;
  update public.placements set status = 'requested', list_price_fils = pub.list_price_fils, discount_breakdown = q, applied_discount_bp = (q->>'applied_bp')::int,
    discount_fils = (q->>'discount')::bigint, cost_reduction_fils = cut, charged_fils = charged, promo_code_id = (q->>'promo_code_id')::uuid, voucher_id = p_voucher,
    rules_version = (q->>'rules_version')::int, requested_at = app.now(), idempotency_key = p_key
    where id = coalesce(p_existing, pl.id) returning * into pl;
  insert into public.holds (client_id, placement_id, amount_fils) values (p_client, pl.id, charged);
  if charged > 0 then perform app.entry(p_client, 'hold', -charged, p_actor, null, pl.id, null, q); end if;
  if p_voucher is not null then update public.vouchers set status = 'used', used_on_placement_id = pl.id where id = p_voucher; end if;
  if pl.promo_code_id is not null then update public.promo_codes set uses = uses + 1 where id = pl.promo_code_id; end if;
  delete from public.shortlist where client_id = p_client and publication_id = pub.id;
  return pl;
end $$;

create or replace function public.request_placement(p_client_id uuid, p_publication_id uuid, p_promo_code text default null, p_voucher_id uuid default null, p_brief text default '', p_idem_key text default null, p_actor uuid default null)
returns public.placements language plpgsql security definer set search_path = '' as $$
declare pl public.placements;
begin
  perform app.need_client(p_client_id);
  pl := app.open_placement(p_client_id, p_publication_id, p_promo_code, p_voucher_id, p_brief, p_idem_key, app.actor(p_actor), null, null);
  perform app.after_money(p_client_id);
  return pl;
end $$;

create or replace function app.go_live(p_id uuid, p_url text, p_actor uuid) returns public.placements language plpgsql set search_path = '' as $$
declare pl public.placements; e uuid; pub public.publications;
begin
  if coalesce(p_url,'') !~* '^https?://[^[:space:]]+\.[^[:space:]]+' then perform app.fail('live_url_required'); end if;
  select * into pl from public.placements where id = p_id;
  select * into pub from public.publications where id = pl.publication_id;
  perform app.expire_client(pl.client_id);
  if pl.voucher_id is not null then
    perform app.entry(pl.client_id, 'perk', 0, p_actor, null, pl.id, null, jsonb_build_object('list', pl.list_price_fils, 'voucher', true));
  elsif pl.charged_fils > 0 then
    e := app.entry(pl.client_id, 'deduction', -pl.charged_fils, p_actor, null, pl.id, null, pl.discount_breakdown || jsonb_build_object('charged', pl.charged_fils, 'cost_reduction', pl.cost_reduction_fils), null, null, 'deduct:' || pl.id);
    perform app.consume(pl.client_id, e, pl.charged_fils);
  end if;
  update public.holds set status = 'converted' where placement_id = pl.id;
  update public.placements set status = 'live', live_at = app.now(), live_url = trim(p_url), cancellation_requested_at = null where id = pl.id returning * into pl;
  perform app.notify(pl.client_id, 'placement_live', jsonb_build_object('publication', jsonb_build_object('en', pub.name, 'ar', pub.name_ar), 'charged', app.aed(pl.charged_fils)),
    'placement_live:' || pl.id, jsonb_build_object('placement_id', pl.id, 'url', pl.live_url));
  return pl;
end $$;

create or replace function public.advance_placement(p_placement_id uuid, p_to_status text, p_live_url text default null, p_screenshot_url text default null, p_reach bigint default null, p_actor uuid default null)
returns public.placements language plpgsql security definer set search_path = '' as $$
declare pl public.placements; old jsonb; ranks jsonb := '{"requested":1,"pitching":2,"secured":3,"live":4}'; actor uuid := app.actor(p_actor);
begin
  perform app.need_admin();
  select * into pl from public.placements where id = p_placement_id;
  if not found then perform app.fail('not_found'); end if;
  perform app.lock_client(pl.client_id);
  select * into pl from public.placements where id = p_placement_id for update;
  if pl.status = p_to_status then return pl; end if;     -- double click
  if ranks->>pl.status is null or ranks->>p_to_status is null or (ranks->>p_to_status)::int < (ranks->>pl.status)::int then perform app.fail('wrong_status'); end if;
  old := to_jsonb(pl);
  if p_to_status = 'live' then pl := app.go_live(pl.id, p_live_url, actor);
  else
    update public.placements set status = p_to_status, pitching_at = coalesce(pitching_at, app.now()), secured_at = case when p_to_status = 'secured' then app.now() end where id = pl.id returning * into pl;
    perform app.notify_status(pl, p_to_status);
  end if;
  update public.placements set screenshot_url = coalesce(nullif(p_screenshot_url,''), screenshot_url), reach_estimate = coalesce(p_reach, reach_estimate) where id = pl.id returning * into pl;
  perform app.audit(actor, 'placement.' || p_to_status, 'placement', pl.id::text, pl.client_id, old, to_jsonb(pl));
  perform app.after_money(pl.client_id);
  return pl;
end $$;

create or replace function app.release(p_id uuid, p_status text, p_reason text, p_actor uuid) returns public.placements language plpgsql set search_path = '' as $$
declare pl public.placements; h public.holds; e uuid;
begin
  select * into pl from public.placements where id = p_id;
  perform app.expire_client(pl.client_id);
  update public.holds set status = 'released' where placement_id = pl.id and status = 'active' returning * into h;
  if h.amount_fils > 0 then
    e := app.entry(pl.client_id, 'hold_release', h.amount_fils, p_actor, null, pl.id, null, '{}', p_reason);
    perform app.grant_grace(pl.client_id, e);
  end if;
  update public.placements set status = p_status, cancelled_at = app.now(), cancel_reason = p_reason, cancellation_requested_at = null where id = pl.id returning * into pl;
  if pl.voucher_id is not null then perform app.return_voucher(pl.voucher_id); end if;
  if pl.promo_code_id is not null then update public.promo_codes set uses = greatest(0, uses - 1) where id = pl.promo_code_id; end if;
  return pl;
end $$;

create or replace function public.cancel_placement(p_placement_id uuid, p_reason text default null, p_declined boolean default false, p_actor uuid default null)
returns public.placements language plpgsql security definer set search_path = '' as $$
declare pl public.placements; old jsonb; staff boolean := app.is_service() or app.is_admin(); actor uuid := app.actor(p_actor); pub public.publications; alt jsonb;
begin
  select * into pl from public.placements where id = p_placement_id;
  if not found then perform app.fail('not_found'); end if;
  perform app.need_client(pl.client_id);
  perform app.lock_client(pl.client_id);
  select * into pl from public.placements where id = p_placement_id for update;
  if pl.status in ('cancelled','declined') then return pl; end if;
  if pl.status = 'live' then perform app.fail('use_refund'); end if;
  if not staff and pl.status not in ('requested','awaiting_funds') then perform app.fail('cancel_needs_approval'); end if;
  if staff and not app.is_service() then perform app.need_reason(p_reason); end if;
  old := to_jsonb(pl);
  pl := app.release(pl.id, case when p_declined and staff then 'declined' else 'cancelled' end, p_reason, actor);
  select * into pub from public.publications where id = pl.publication_id;
  if pl.status = 'declined' then
    alt := app.alternatives(pl.client_id, pl.publication_id);
    perform app.notify(pl.client_id, 'placement_declined', jsonb_build_object('publication', jsonb_build_object('en', pub.name, 'ar', pub.name_ar), 'charged', app.aed(pl.charged_fils),
      'alternatives', jsonb_build_object('en', coalesce('You could try ' || (select string_agg(x->>'name', ', ') from jsonb_array_elements(alt) x) || '.', ''),
                                         'ar', coalesce('يمكنك تجربة ' || (select string_agg(x->>'name_ar', '، ') from jsonb_array_elements(alt) x) || '.', ''))),
      'placement_declined:' || pl.id, jsonb_build_object('placement_id', pl.id, 'alternatives', alt));
  else perform app.notify_status(pl, 'cancelled'); end if;
  if staff then perform app.audit(actor, 'placement.' || pl.status, 'placement', pl.id::text, pl.client_id, old, to_jsonb(pl), p_reason); end if;
  perform app.after_money(pl.client_id);
  return pl;
end $$;

create or replace function public.refund_live_placement(p_placement_id uuid, p_reason text, p_actor uuid default null) returns public.placements language plpgsql security definer set search_path = '' as $$
declare pl public.placements; old jsonb; d public.ledger_entries; e uuid; m record; actor uuid := app.actor(p_actor); before_tier text; after_tier text; spend_before bigint; spend_after bigint;
begin
  perform app.need_admin(); perform app.need_reason(p_reason);
  select * into pl from public.placements where id = p_placement_id;
  if not found then perform app.fail('not_found'); end if;
  perform app.lock_client(pl.client_id);
  select * into pl from public.placements where id = p_placement_id for update;
  if pl.status = 'cancelled' and pl.refunded then return pl; end if;
  if pl.status <> 'live' then perform app.fail('wrong_status'); end if;
  old := to_jsonb(pl);
  select tier, tier_progress_fils into before_tier, spend_before from public.clients where id = pl.client_id;
  perform app.expire_client(pl.client_id);
  select * into d from public.ledger_entries where placement_id = pl.id and type = 'deduction';
  if found then
    e := app.entry(pl.client_id, 'refund', -d.amount_fils, actor, null, pl.id, null, d.breakdown, p_reason, d.id, 'refund:' || pl.id);
    for m in select mv.lot_id, -mv.amount_fils amt, l.expires_at, l.topup_id, l.source_kind, l.source_at from public.lot_movements mv join public.credit_lots l on l.id = mv.lot_id where mv.entry_id = d.id order by mv.id loop
      if m.expires_at >= app.now() then perform app.move(e, m.lot_id, m.amt);
      else perform app.new_lot(e, pl.client_id, m.topup_id, 'grace', m.source_kind, m.source_at, m.amt, app.grace_expiry()); end if;
    end loop;
  elsif pl.voucher_id is not null then
    perform app.entry(pl.client_id, 'perk', 0, actor, null, pl.id, null, jsonb_build_object('list', -pl.list_price_fils, 'voucher', true, 'returned', true), p_reason,
      (select id from public.ledger_entries where placement_id = pl.id and type = 'perk' limit 1), 'refund:' || pl.id);
  end if;
  update public.placements set status = 'cancelled', refunded = true, cancelled_at = app.now(), cancel_reason = p_reason where id = pl.id returning * into pl;
  perform app.notify(pl.client_id, 'refund_issued', jsonb_build_object('amount', app.aed(pl.charged_fils), 'reason', rtrim(p_reason, '. ')), 'refund_issued:' || pl.id, jsonb_build_object('placement_id', pl.id));
  perform app.recompute_tier(pl.client_id);
  if pl.voucher_id is not null then perform app.return_voucher(pl.voucher_id); end if;
  perform app.evaluate_nudges(pl.client_id);
  select tier, tier_progress_fils into after_tier, spend_after from public.clients where id = pl.client_id;
  perform app.audit(actor, 'placement.refund', 'placement', pl.id::text, pl.client_id, old || jsonb_build_object('tier', before_tier, 'net_live_spend_fils', spend_before),
    to_jsonb(pl) || jsonb_build_object('tier', after_tier, 'net_live_spend_fils', spend_after), p_reason);
  return pl;
end $$;

create or replace function public.lower_placement_cost(p_placement_id uuid, p_charged_fils bigint, p_reason text, p_actor uuid default null) returns public.placements language plpgsql security definer set search_path = '' as $$
declare pl public.placements; old jsonb; diff bigint; e uuid; actor uuid := app.actor(p_actor);
begin
  perform app.need_admin(); perform app.need_reason(p_reason);
  select * into pl from public.placements where id = p_placement_id;
  if not found then perform app.fail('not_found'); end if;
  perform app.lock_client(pl.client_id);
  select * into pl from public.placements where id = p_placement_id for update;
  if pl.status not in ('requested','pitching','secured') then perform app.fail('wrong_status'); end if;
  if p_charged_fils is null or p_charged_fils < 0 then perform app.fail('invalid_amount'); end if;
  if p_charged_fils > pl.charged_fils then perform app.fail('cannot_raise_price', jsonb_build_object('max', pl.charged_fils)); end if;
  diff := pl.charged_fils - p_charged_fils;
  if diff = 0 then return pl; end if;
  old := to_jsonb(pl);
  perform app.expire_client(pl.client_id);
  update public.holds set amount_fils = p_charged_fils where placement_id = pl.id;
  e := app.entry(pl.client_id, 'hold_release', diff, actor, null, pl.id, null, '{"cost_lowered":true}', p_reason);
  perform app.grant_grace(pl.client_id, e);
  update public.placements set charged_fils = p_charged_fils, cost_reduction_fils = cost_reduction_fils + diff where id = pl.id returning * into pl;
  perform app.audit(actor, 'placement.lower_cost', 'placement', pl.id::text, pl.client_id, old, to_jsonb(pl), p_reason);
  perform app.after_money(pl.client_id);
  return pl;
end $$;

create or replace function public.request_cancellation(p_placement_id uuid, p_reason text) returns public.placements language plpgsql security definer set search_path = '' as $$
declare pl public.placements;
begin
  select * into pl from public.placements where id = p_placement_id;
  if not found then perform app.fail('not_found'); end if;
  perform app.need_client(pl.client_id); perform app.need_reason(p_reason);
  update public.placements set cancellation_requested_at = coalesce(cancellation_requested_at, app.now()), cancellation_request_reason = p_reason
    where id = p_placement_id and status in ('pitching','secured') returning * into pl;
  if not found then perform app.fail('wrong_status'); end if;
  return pl;
end $$;

create or replace function public.resolve_cancellation(p_placement_id uuid, p_approve boolean, p_reason text, p_actor uuid default null) returns public.placements language plpgsql security definer set search_path = '' as $$
declare pl public.placements; pub public.publications;
begin
  perform app.need_admin(); perform app.need_reason(p_reason);
  select * into pl from public.placements where id = p_placement_id and cancellation_requested_at is not null for update;
  if not found then perform app.fail('wrong_status'); end if;
  if p_approve then return public.cancel_placement(p_placement_id, p_reason, false, p_actor); end if;
  update public.placements set cancellation_requested_at = null where id = pl.id;
  select * into pub from public.publications where id = pl.publication_id;
  perform app.notify(pl.client_id, 'cancellation_rejected', jsonb_build_object('publication', jsonb_build_object('en', pub.name, 'ar', pub.name_ar), 'reason', p_reason),
    'cancellation_rejected:' || gen_random_uuid(), jsonb_build_object('placement_id', pl.id));
  perform app.audit(app.actor(p_actor), 'placement.cancellation_rejected', 'placement', pl.id::text, pl.client_id, to_jsonb(pl), null, p_reason);
  return pl;
end $$;

create or replace function public.log_placement(p_client_id uuid, p_publication_id uuid, p_charged_fils bigint, p_status text, p_live_url text default null, p_brief text default '', p_idem_key text default null, p_actor uuid default null)
returns public.placements language plpgsql security definer set search_path = '' as $$
declare pl public.placements; actor uuid := app.actor(p_actor); had boolean;
begin
  perform app.need_admin();
  if p_status not in ('secured','live') then perform app.fail('wrong_status'); end if;
  had := exists (select 1 from public.placements where idempotency_key = p_idem_key);
  pl := app.open_placement(p_client_id, p_publication_id, null, null, p_brief, p_idem_key, actor, p_charged_fils, null);
  if had or pl.status <> 'requested' then return pl; end if;
  update public.placements set status = 'secured', pitching_at = app.now(), secured_at = app.now() where id = pl.id returning * into pl;
  if p_status = 'live' then pl := app.go_live(pl.id, p_live_url, actor); else perform app.notify_status(pl, 'secured'); end if;
  perform app.audit(actor, 'placement.log', 'placement', pl.id::text, p_client_id, null, to_jsonb(pl));
  perform app.after_money(p_client_id);
  return pl;
end $$;

create or replace function public.save_awaiting_funds(p_client_id uuid, p_publication_id uuid, p_brief text default '', p_actor uuid default null) returns public.placements language plpgsql security definer set search_path = '' as $$
declare pl public.placements; pub public.publications; q jsonb; b record; actor uuid := app.actor(p_actor);
begin
  perform app.need_admin();
  perform app.lock_client(p_client_id);
  select * into pub from public.publications where id = p_publication_id and active;
  if not found then perform app.fail('publication_unavailable'); end if;
  q := app.price(p_client_id, pub, null, null);
  select * into b from app.balances(p_client_id);
  if (q->>'charged')::bigint <= b.available then perform app.fail('funds_already_cover'); end if;
  insert into public.placements (client_id, publication_id, status, list_price_fils, discount_breakdown, applied_discount_bp, discount_fils, charged_fils, brief, requested_by, rules_version)
  values (p_client_id, pub.id, 'awaiting_funds', pub.list_price_fils, q, (q->>'applied_bp')::int, (q->>'discount')::bigint, (q->>'charged')::bigint, left(coalesce(p_brief,''),4000), actor, (q->>'rules_version')::int) returning * into pl;
  perform app.notify(p_client_id, 'awaiting_funds', jsonb_build_object('publication', jsonb_build_object('en', pub.name, 'ar', pub.name_ar), 'shortfall', app.aed(pl.charged_fils - b.available)),
    'awaiting_funds:' || pl.id, jsonb_build_object('placement_id', pl.id));
  perform app.audit(actor, 'placement.awaiting_funds', 'placement', pl.id::text, p_client_id, null, to_jsonb(pl));
  return pl;
end $$;

-- The client confirms at today's price; nothing was locked while it waited.
create or replace function public.confirm_awaiting_placement(p_placement_id uuid, p_idem_key text default null, p_actor uuid default null) returns public.placements language plpgsql security definer set search_path = '' as $$
declare pl public.placements;
begin
  select * into pl from public.placements where id = p_placement_id;
  if not found then perform app.fail('not_found'); end if;
  perform app.need_client(pl.client_id);
  pl := app.open_placement(pl.client_id, pl.publication_id, null, null, pl.brief, p_idem_key, app.actor(p_actor), null, pl.id);
  perform app.after_money(pl.client_id);
  return pl;
end $$;

create or replace function public.save_for_later(p_client_id uuid, p_publication_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare pub public.publications; covered boolean;
begin
  perform app.need_client(p_client_id);
  select * into pub from public.publications where id = p_publication_id and active;
  if not found then perform app.fail('publication_unavailable'); end if;
  covered := (app.price(p_client_id, pub, null, null)->>'charged')::bigint <= (select available from app.balances(p_client_id));
  insert into public.shortlist (client_id, publication_id, notified_at) values (p_client_id, p_publication_id, case when covered then app.now() end) on conflict do nothing;
end $$;

---------------------------------------------------------------- public: adjustments, expiry, tiers, nudges
create or replace function public.manual_adjustment(p_client_id uuid, p_amount_fils bigint, p_direction text, p_reason text, p_expires_at timestamptz default null, p_idem_key text default null, p_actor uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare e uuid; b record; a record; actor uuid := app.actor(p_actor); credit boolean := p_direction = 'credit';
begin
  perform app.need_admin(); perform app.need_reason(p_reason);
  if p_amount_fils is null or p_amount_fils <= 0 or p_direction not in ('credit','debit') then perform app.fail('invalid_amount'); end if;
  if p_expires_at is not null and p_expires_at <= app.now() then perform app.fail('expiry_in_past'); end if;
  perform app.lock_client(p_client_id);
  select id into e from public.ledger_entries where idempotency_key = p_idem_key;
  if found then return e; end if;
  perform app.expire_client(p_client_id);
  select * into b from app.balances(p_client_id);
  if credit then
    e := app.entry(p_client_id, 'adjustment_credit', p_amount_fils, actor, null, null, null, '{}', p_reason, null, p_idem_key);
    perform app.new_lot(e, p_client_id, null, 'adjustment', 'adjustment', app.now(), p_amount_fils, coalesce(app.end_of_day(p_expires_at), app.credit_expiry(app.now())));
  else
    if p_amount_fils > b.available then perform app.fail('insufficient_funds', jsonb_build_object('available', b.available, 'charged', p_amount_fils, 'shortfall', p_amount_fils - b.available)); end if;
    e := app.entry(p_client_id, 'adjustment_debit', -p_amount_fils, actor, null, null, null, '{}', p_reason, null, p_idem_key);
    perform app.consume(p_client_id, e, p_amount_fils);
  end if;
  select * into a from app.balances(p_client_id);
  perform app.audit(actor, 'adjustment.' || p_direction, 'client', p_client_id::text, p_client_id, to_jsonb(b), to_jsonb(a), p_reason);
  perform app.notify(p_client_id, 'adjustment', jsonb_build_object('amount', app.aed(p_amount_fils), 'reason', rtrim(p_reason, '. '),
    'direction', case when credit then '{"en":"added to","ar":"أُضيف إلى محفظتك"}'::jsonb else '{"en":"removed from","ar":"خُصم من محفظتك"}'::jsonb end), 'adjustment:' || e);
  perform app.after_money(p_client_id);
  return e;
end $$;

create or replace function public.expire_lots(p_as_of timestamptz default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c record; x bigint; total bigint := 0; n int := 0;
begin
  if not app.is_service() then perform app.fail('forbidden'); end if;
  if p_as_of is not null and session_user = 'postgres' then perform set_config('app.now', p_as_of::text, true); end if;
  for c in select distinct client_id from public.credit_lots where remaining_fils > 0 and expires_at < app.now() order by client_id loop
    perform app.lock_client(c.client_id);
    x := app.expire_client(c.client_id);
    if x > 0 then n := n + 1; total := total + x; perform app.evaluate_nudges(c.client_id); end if;
  end loop;
  return jsonb_build_object('clients', n, 'expired_fils', total);
end $$;

create or replace function public.recompute_tier(p_client_id uuid) returns text language plpgsql security definer set search_path = '' as $$
begin perform app.need_admin(); perform app.lock_client(p_client_id); return app.recompute_tier(p_client_id); end $$;

create or replace function public.run_nudges() returns int language plpgsql security definer set search_path = '' as $$
declare c record; n int := 0;
begin
  if not app.is_service() then perform app.fail('forbidden'); end if;
  for c in select id from public.clients order by id loop
    perform app.lock_client(c.id); perform app.after_money(c.id); n := n + 1;
  end loop;
  return n;
end $$;

-- Nightly proof that no balance has drifted. Returns only the clients that fail.
create or replace function public.check_balances() returns table (client_id uuid, lots bigint, ledger bigint, movements bigint, held bigint) language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_service() then perform app.need_admin(); end if;
  return query select * from (select c.id,
      (select coalesce(sum(l.remaining_fils),0)::bigint from public.credit_lots l where l.client_id = c.id) a,
      (select coalesce(sum(e.amount_fils),0)::bigint from public.ledger_entries e where e.client_id = c.id and e.type not in ('hold','hold_release')) b,
      (select coalesce(sum(m.amount_fils),0)::bigint from public.lot_movements m join public.credit_lots l on l.id = m.lot_id where l.client_id = c.id) d,
      (select coalesce(sum(h.amount_fils),0)::bigint from public.holds h where h.client_id = c.id and h.status = 'active') h
    from public.clients c) q where a <> b or a <> d or h > a;
end $$;

---------------------------------------------------------------- onboarding
create or replace function public.create_brand(p_brand_name text, p_brand_name_ar text, p_sector text, p_market text[], p_logo_url text default null, p_trn text default null, p_billing_address text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare p public.profiles; v uuid;
begin
  select * into p from public.profiles where id = auth.uid() for update;
  if not found or p.role <> 'client' then perform app.fail('forbidden'); end if;
  if p.client_id is not null then return p.client_id; end if;
  insert into public.clients (brand_name, brand_name_ar, sector, market, logo_url, trn, billing_address)
  values (trim(p_brand_name), nullif(trim(p_brand_name_ar),''), p_sector, p_market, nullif(p_logo_url,''), nullif(trim(p_trn),''), nullif(trim(p_billing_address),'')) returning id into v;
  update public.profiles set client_id = v where id = p.id;
  return v;
end $$;

-- An invited colleague joins only with the confirmed email address that was invited.
create or replace function public.accept_invite() returns uuid language plpgsql security definer set search_path = '' as $$
declare i public.invites; em text;
begin
  select email into em from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if em is null or exists (select 1 from public.profiles where id = auth.uid() and (client_id is not null or role <> 'client')) then return null; end if;
  select * into i from public.invites where lower(email) = lower(em) and accepted_at is null order by created_at desc limit 1;
  if not found then return null; end if;
  update public.invites set accepted_at = app.now() where id = i.id;
  update public.profiles set client_id = i.client_id where id = auth.uid();
  return i.client_id;
end $$;
