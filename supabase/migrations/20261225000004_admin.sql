-- Rules manager, margin guardrail, rate card, promos, offers and the admin overview.

-- Highest bonus any single top-up can earn: package or band rate plus the best code allowed on it.
create or replace function app.max_bonus_bp(p_rules jsonb) returns int language sql stable set search_path = '' as $$
  select coalesce(max(x.bp + coalesce((select max(value_bp) from public.promo_codes c where c.kind = 'topup_bonus_pct' and c.active
      and (c.ends_at is null or c.ends_at > app.now()) and (c.max_uses is null or c.uses < c.max_uses)
      and (cardinality(c.allowed_packages) = 0 or x.key = any(c.allowed_packages))), 0)), 0)::int
  from (select value->>'key' as key, (value->>'bonus_bp')::int bp from jsonb_array_elements(p_rules->'packages')
        union all select 'custom', (value->>'bonus_bp')::int from jsonb_array_elements(p_rules->'custom_bands')
        union all select 'custom', 0) x $$;

-- effective = 1 - (1 - cap) / (1 + max bonus). Compared by cross-multiplication, so there is no rounding at the edge.
create or replace function app.check_margin(p_rules jsonb) returns void language plpgsql stable set search_path = '' as $$
declare cap bigint := (p_rules->>'deduction_cap_bp')::bigint; bonus bigint := app.max_bonus_bp(p_rules); ceiling bigint := (p_rules->>'margin_ceiling_bp')::bigint;
begin
  if (10000 - cap) * 10000 < (10000 - ceiling) * (10000 + bonus) then
    perform app.fail('margin_guardrail', jsonb_build_object('cap_bp', cap, 'max_bonus_bp', bonus, 'ceiling_bp', ceiling,
      'effective_bp', 10000 - (10000 - cap) * 10000 / (10000 + bonus)));
  end if;
end $$;

create or replace function app.check_rules(r jsonb) returns void language plpgsql stable set search_path = '' as $$
declare x jsonb; prev bigint := 0;
begin
  if jsonb_array_length(r->'packages') <> 3 or jsonb_array_length(r->'tiers') <> 3 then perform app.fail('invalid_rules', '{"field":"packages"}'); end if;
  for x in select value from jsonb_array_elements(r->'packages') loop
    if x->>'key' not in ('starter','growth','scale') or (x->>'amount_fils')::bigint < 100 or (x->>'bonus_bp')::int not between 0 and 10000 then perform app.fail('invalid_rules', '{"field":"packages"}'); end if;
  end loop;
  for x in select value from jsonb_array_elements(r->'custom_bands') loop
    if (x->>'min_fils')::bigint < 0 or (x->>'bonus_bp')::int not between 0 and 10000 then perform app.fail('invalid_rules', '{"field":"custom_bands"}'); end if;
  end loop;
  for i in 0..2 loop
    x := r->'tiers'->i;
    if x->>'key' <> (array['silver','gold','platinum'])[i+1] or (x->>'threshold_fils')::bigint <= prev or (x->>'discount_bp')::int not between 0 and 10000
      or (x->>'digital_vouchers')::int not between 0 and 10 or (x->>'tier1_quarterly')::int not between 0 and 10 or (x->>'digital_voucher_max_fils')::bigint < 0 then perform app.fail('invalid_rules', '{"field":"tiers"}'); end if;
    prev := (x->>'threshold_fils')::bigint;
  end loop;
  if (r->>'custom_min_fils')::bigint < 200 then perform app.fail('invalid_rules', '{"field":"custom_min"}'); end if;
  if (r->>'deduction_cap_bp')::int not between 0 and 9999 or (r->>'margin_ceiling_bp')::int not between 0 and 9999 then perform app.fail('invalid_rules', '{"field":"cap"}'); end if;
  if (r->'volume'->>'bp')::int not between 0 and 10000 or (r->'volume'->>'trigger_count')::int < 1 then perform app.fail('invalid_rules', '{"field":"volume"}'); end if;
  if (r->'expiry'->>'months')::int not between 1 and 60 or (r->'expiry'->>'grace_days')::int not between 1 and 365 or jsonb_array_length(r->'expiry'->'warning_days') < 1 then perform app.fail('invalid_rules', '{"field":"expiry"}'); end if;
  if (r->>'vat_bp')::int not between 0 and 10000 or (r->>'topup_refund_days')::int < 0 or (r->>'low_balance_fils')::bigint < 0 or (r->>'promo_expiring_hours')::int < 1
    or (r->'tier_almost'->>'within_fils')::bigint < 0 or (r->'tier_almost'->>'within_bp')::int not between 0 and 10000 then perform app.fail('invalid_rules', '{"field":"nudges"}'); end if;
  for x in select value from jsonb_each(r->'nudges') loop
    if coalesce(trim(x->>'title'),'') = '' or coalesce(trim(x->>'body'),'') = '' or coalesce(trim(x->>'title_ar'),'') = '' or coalesce(trim(x->>'body_ar'),'') = '' then perform app.fail('invalid_rules', '{"field":"wording"}'); end if;
  end loop;
end $$;

-- Shared by every change that can move the ceiling maths, so two admins can't each pass alone and break it together.
create or replace function app.lock_rules() returns public.rules language sql set search_path = '' as $$
  select * from public.rules where is_current for update $$;

create or replace function public.save_rules(p_data jsonb, p_base_version int, p_note text default null, p_actor uuid default null) returns int language plpgsql security definer set search_path = '' as $$
declare cur public.rules; d jsonb := p_data - 'version'; v int; actor uuid := app.actor(p_actor); c record; k text;
begin
  perform app.need_admin();
  cur := app.lock_rules();
  if cur.version <> p_base_version then perform app.fail('rules_changed', jsonb_build_object('current', cur.version)); end if;
  for k in select jsonb_object_keys(cur.data) loop
    if not d ? k then perform app.fail('invalid_rules', jsonb_build_object('field', k)); end if;
  end loop;
  if exists (select jsonb_object_keys(cur.data->'nudges') except select jsonb_object_keys(d->'nudges')) then perform app.fail('invalid_rules', '{"field":"wording"}'); end if;
  if d->'margin_ceiling_bp' is distinct from cur.data->'margin_ceiling_bp' and not (app.is_service() or app.my_role() = 'owner') then perform app.fail('owner_only'); end if;
  begin perform app.check_rules(d);
  exception when invalid_text_representation or null_value_not_allowed or numeric_value_out_of_range or invalid_parameter_value then perform app.fail('invalid_rules', '{"field":"numbers"}'); end;
  perform app.check_margin(d);
  if d = cur.data then return cur.version; end if;
  update public.rules set is_current = false where version = cur.version;
  insert into public.rules (data, note, created_by, is_current) values (d, p_note, actor, true) returning version into v;
  perform app.audit(actor, 'rules.save', 'rules', v::text, null, cur.data, d, p_note);
  -- Balances and locked prices never change; tiers follow the new thresholds straight away.
  for c in select id from public.clients order by id loop perform app.lock_client(c.id); perform app.after_money(c.id); end loop;
  return v;
end $$;

create or replace function public.rollback_rules(p_version int, p_actor uuid default null) returns int language plpgsql security definer set search_path = '' as $$
declare d jsonb; cur int;
begin
  perform app.need_admin();
  select data into d from public.rules where version = p_version;
  if not found then perform app.fail('not_found'); end if;
  select version into cur from public.rules where is_current;
  return public.save_rules(d, cur, 'Rolled back to version ' || p_version, p_actor);
end $$;

create or replace function public.margin_check(p_data jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare b int := app.max_bonus_bp(p_data); cap int := (p_data->>'deduction_cap_bp')::int;
begin
  perform app.need_admin();
  return jsonb_build_object('max_bonus_bp', b, 'cap_bp', cap, 'ceiling_bp', (p_data->>'margin_ceiling_bp')::int, 'effective_bp', 10000 - (10000 - cap)::bigint * 10000 / (10000 + b),
    'ok', (10000 - cap)::bigint * 10000 >= (10000 - (p_data->>'margin_ceiling_bp')::bigint) * (10000 + b));
end $$;

create or replace function app.text_array(p jsonb) returns text[] language sql immutable set search_path = '' as $$
  select coalesce(array(select jsonb_array_elements_text(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end)), '{}') $$;

create or replace function public.upsert_publication(p jsonb, p_actor uuid default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid := nullif(p->>'id','')::uuid; old jsonb; n public.publications;
begin
  perform app.need_admin();
  select to_jsonb(x) into old from public.publications x where id = v;
  insert into public.publications (id, name, name_ar, tier, sectors, markets, languages, list_price_fils, turnaround_days_min, turnaround_days_max, audience_monthly, audience_note, logo_url, active)
  values (coalesce(v, gen_random_uuid()), trim(p->>'name'), trim(p->>'name_ar'), p->>'tier', app.text_array(p->'sectors'), app.text_array(p->'markets'), app.text_array(p->'languages'),
    (p->>'list_price_fils')::bigint, (p->>'turnaround_days_min')::int, (p->>'turnaround_days_max')::int, (p->>'audience_monthly')::bigint, nullif(p->>'audience_note',''), nullif(p->>'logo_url',''), coalesce((p->>'active')::boolean, true))
  on conflict (id) do update set name = excluded.name, name_ar = excluded.name_ar, tier = excluded.tier, sectors = excluded.sectors, markets = excluded.markets, languages = excluded.languages,
    list_price_fils = excluded.list_price_fils, turnaround_days_min = excluded.turnaround_days_min, turnaround_days_max = excluded.turnaround_days_max, audience_monthly = excluded.audience_monthly,
    audience_note = excluded.audience_note, logo_url = excluded.logo_url, active = excluded.active returning * into n;
  perform app.audit(app.actor(p_actor), case when old is null then 'publication.create' else 'publication.update' end, 'publication', n.id::text, null, old, to_jsonb(n));
  return n.id;
exception when unique_violation then perform app.fail('duplicate_name'); return null;
end $$;

create or replace function public.upsert_promo(p jsonb, p_actor uuid default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid := nullif(p->>'id','')::uuid; old jsonb; n public.promo_codes; cur public.rules;
begin
  perform app.need_admin();
  cur := app.lock_rules();
  select to_jsonb(x) into old from public.promo_codes x where id = v;
  insert into public.promo_codes (id, code, kind, value_bp, starts_at, ends_at, max_uses, allowed_tiers, allowed_pub_tiers, allowed_packages, active)
  values (coalesce(v, gen_random_uuid()), upper(trim(p->>'code')), p->>'kind', (p->>'value_bp')::int, coalesce((p->>'starts_at')::timestamptz, app.now()), (p->>'ends_at')::timestamptz, (p->>'max_uses')::int,
    app.text_array(p->'allowed_tiers'), app.text_array(p->'allowed_pub_tiers'), app.text_array(p->'allowed_packages'), coalesce((p->>'active')::boolean, true))
  on conflict (id) do update set code = excluded.code, kind = excluded.kind, value_bp = excluded.value_bp, starts_at = excluded.starts_at, ends_at = excluded.ends_at, max_uses = excluded.max_uses,
    allowed_tiers = excluded.allowed_tiers, allowed_pub_tiers = excluded.allowed_pub_tiers, allowed_packages = excluded.allowed_packages, active = excluded.active returning * into n;
  if n.kind = 'topup_bonus_pct' and n.active then perform app.check_margin(cur.data); end if;
  perform app.audit(app.actor(p_actor), case when old is null then 'promo.create' else 'promo.update' end, 'promo_code', n.id::text, null, old, to_jsonb(n));
  return n.id;
exception when unique_violation then perform app.fail('duplicate_code'); return null;
end $$;

create or replace function public.upsert_offer(p jsonb, p_actor uuid default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid := nullif(p->>'id','')::uuid; old jsonb; n public.offers;
begin
  perform app.need_admin();
  select to_jsonb(x) into old from public.offers x where id = v;
  insert into public.offers (id, title, title_ar, pub_tier, language, value_bp, starts_at, ends_at, active)
  values (coalesce(v, gen_random_uuid()), trim(p->>'title'), trim(p->>'title_ar'), nullif(p->>'pub_tier',''), nullif(p->>'language',''), (p->>'value_bp')::int, (p->>'starts_at')::timestamptz, (p->>'ends_at')::timestamptz, coalesce((p->>'active')::boolean, true))
  on conflict (id) do update set title = excluded.title, title_ar = excluded.title_ar, pub_tier = excluded.pub_tier, language = excluded.language, value_bp = excluded.value_bp, starts_at = excluded.starts_at, ends_at = excluded.ends_at, active = excluded.active returning * into n;
  perform app.audit(app.actor(p_actor), case when old is null then 'offer.create' else 'offer.update' end, 'offer', n.id::text, null, old, to_jsonb(n));
  return n.id;
end $$;

-- Client-facing promo checker.
create or replace function public.check_promo(p_client_id uuid, p_code text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p public.promo_codes; err text; t text;
begin
  perform app.need_client(p_client_id);
  select tier into t from public.clients where id = p_client_id;
  select * into p from public.promo_codes where code = upper(trim(p_code));
  if not found then return '{"error":"promo_not_found"}'; end if;
  err := app.promo_error(p_code, p.kind, t, null, null);
  if err is not null then return jsonb_build_object('error', err); end if;
  return jsonb_build_object('code', p.code, 'kind', p.kind, 'value_bp', p.value_bp, 'ends_at', p.ends_at, 'pub_tiers', p.allowed_pub_tiers, 'packages', p.allowed_packages);
end $$;

create or replace function public.admin_clients() returns table (id uuid, brand_name text, sector text, tier text, total bigint, reserved bigint, available bigint, low_balance boolean, last_topup timestamptz, next_expiry timestamptz, progress bigint, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.need_admin();
  return query select c.id, c.brand_name, c.sector, c.tier, b.total, b.reserved, b.available, b.available < app.low_balance_line(),
    (select max(t.paid_at) from public.topups t where t.client_id = c.id and t.status = 'paid'),
    (select min(l.expires_at) from public.credit_lots l where l.client_id = c.id and l.remaining_fils > 0 and l.expires_at > app.now()), c.tier_progress_fils, c.created_at
  from public.clients c cross join lateral app.balances(c.id) b;
end $$;

create or replace function public.admin_overview(p_from timestamptz default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare f timestamptz := coalesce(p_from, '-infinity'); loaded bigint; bonus bigint; used bigint; disc bigint; lst bigint;
begin
  perform app.need_admin();
  select coalesce(sum(amount_fils) filter (where type in ('topup_paid','topup_refund')),0), coalesce(sum(amount_fils) filter (where type in ('topup_bonus','bonus_clawback')),0),
         coalesce(-sum(amount_fils) filter (where type in ('deduction','refund')),0) into loaded, bonus, used from public.ledger_entries where created_at >= f;
  -- Refunded placements no longer count as discounts given.
  select coalesce(sum(discount_fils),0), coalesce(sum(list_price_fils),0) into disc, lst from public.placements where status = 'live' and voucher_id is null and live_at >= f;
  return jsonb_build_object('loaded', loaded, 'bonus', bonus, 'used', used, 'discounts', disc, 'list_value', lst,
    'owed', (select coalesce(sum(b.total),0) from public.clients c cross join lateral app.balances(c.id) b),
    'rewards_cost', (select coalesce(sum((breakdown->>'list')::bigint),0) from public.ledger_entries where type = 'perk' and created_at >= f),
    'breakage', (select coalesce(-sum(amount_fils),0) from public.ledger_entries where type = 'expiry' and created_at >= f),
    -- 1 - (1 - discount rate) / (1 + bonus rate), from what was really given
    'effective_bp', case when loaded + bonus > 0 then 10000 - round((case when lst > 0 then (lst - disc)::numeric / lst else 1 end) * loaded / (loaded + bonus) * 10000)::int else 0 end,
    'ceiling_bp', (app.rules()->>'margin_ceiling_bp')::int,
    'statuses', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from public.placements group by 1) s));
end $$;

-- Loaded vs used per Dubai month. Null client = everyone (staff only).
create or replace function public.monthly_flow(p_client_id uuid default null, p_months int default 6) returns table (month date, loaded bigint, used bigint) language plpgsql stable security definer set search_path = '' as $$
begin
  if p_client_id is null then perform app.need_admin(); else perform app.need_client(p_client_id); end if;
  return query
    select m::date, coalesce(sum(e.amount_fils) filter (where e.type in ('topup_paid','topup_bonus','topup_refund','bonus_clawback')),0)::bigint,
      coalesce(-sum(e.amount_fils) filter (where e.type in ('deduction','refund')),0)::bigint
    from generate_series(date_trunc('month', app.now() at time zone 'Asia/Dubai') - make_interval(months => least(greatest(p_months,1),36) - 1), date_trunc('month', app.now() at time zone 'Asia/Dubai'), interval '1 month') m
    left join public.ledger_entries e on date_trunc('month', e.created_at at time zone 'Asia/Dubai') = m and (p_client_id is null or e.client_id = p_client_id)
    group by m order by m;
end $$;

revoke execute on all functions in schema app from public;
revoke execute on all functions in schema public from public, anon;
grant execute on function public.public_rules() to anon;
grant execute on all functions in schema public to service_role;
grant execute on function save_rules(jsonb,int,text,uuid), rollback_rules(int,uuid), margin_check(jsonb), upsert_publication(jsonb,uuid), upsert_promo(jsonb,uuid), upsert_offer(jsonb,uuid),
  check_promo(uuid,text), admin_clients(), admin_overview(timestamptz), monthly_flow(uuid,int) to authenticated;
