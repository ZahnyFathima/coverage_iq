-- Verified and protected coverage: briefs, article checks, the 60-day guarantee and the assistant.
-- Additive. Existing live placements keep guarantee_status 'none' and have no receipt.
-- All three features start switched off (rules.data.features).

---------------------------------------------------------------- tables
alter table clients add brand_aliases text[] not null default '{}', add competitors text[] not null default '{}' check (cardinality(competitors) <= 5), add website text;
grant update (brand_aliases, competitors, website) on clients to authenticated;

alter table placements drop constraint placements_status_check;
alter table placements add constraint placements_status_check check (status in ('awaiting_funds','requested','pitching','secured','verifying','needs_review','live','cancelled','declined'));
alter table placements
  add story_angle text, add published_at timestamptz, add verified_at timestamptz,
  add review_reason text, add review_note text, add fix_note text,
  add guarantee_status text not null default 'none' check (guarantee_status in ('none','guaranteed','issue_detected','restoring','restored','refunded','ended')),
  add guarantee_until timestamptz, add issue_deadline timestamptz, add next_check_at timestamptz,
  add total_refunded_fils bigint not null default 0,
  add constraint refund_ceiling check (total_refunded_fils between 0 and charged_fils);
update placements set story_angle = brief where brief <> '';
update placements set total_refunded_fils = charged_fils where refunded;
create index placements_watch on placements (next_check_at) where guarantee_status in ('guaranteed','restored','issue_detected','restoring');

alter table ledger_entries drop constraint ledger_entries_type_check, drop constraint ledger_sign;
alter table ledger_entries add constraint ledger_entries_type_check check (type in ('topup_paid','topup_bonus','hold','hold_release','deduction','refund','guarantee_refund','partial_credit',
  'adjustment_credit','adjustment_debit','bonus_clawback','expiry','perk','topup_refund'));
alter table ledger_entries add constraint ledger_sign check (case
  when type in ('topup_paid','topup_bonus','refund','guarantee_refund','partial_credit','adjustment_credit','hold_release') then amount_fils > 0
  when type = 'perk' then amount_fils = 0 else amount_fils < 0 end);

create table brief_items (
  id uuid primary key default gen_random_uuid(), client_id uuid not null references clients, placement_id uuid not null references placements,
  code text not null check (code ~ '^B[1-8]$'), kind text not null check (kind in ('brand','key_message','spokesperson','product','link','language')),
  text text not null check (length(text) between 1 and 500), required boolean not null default true,
  edited_by uuid references profiles on delete set null, edited_at timestamptz, unique (placement_id, code));
create table article_snapshots (
  id uuid primary key default gen_random_uuid(), client_id uuid not null references clients, placement_id uuid not null references placements,
  url text not null, final_url text, http_status int, title text, text text not null default '', links text[] not null default '{}', sha256 text,
  source text not null default 'fetched' check (source in ('fetched','manual')), fetched_at timestamptz not null default app.now());
create index on article_snapshots (placement_id, fetched_at desc);
create table coverage_checks (
  id uuid primary key default gen_random_uuid(), client_id uuid not null references clients, placement_id uuid not null references placements, snapshot_id uuid references article_snapshots,
  trigger text not null check (trigger in ('golive','watchdog','manual')), receipt jsonb, outcome text not null check (outcome in ('pass','review','issue','ok')),
  -- raw model output and cost: staff only, see the column grants below
  item_results jsonb, model text, prompt_version text, runs int not null default 0, tokens_in int not null default 0, tokens_out int not null default 0,
  latency_ms int, cost_usd numeric(10,6) not null default 0, error text, created_at timestamptz not null default app.now());
create index on coverage_checks (placement_id, created_at desc);
create index on coverage_checks (created_at);
create table guarantee_events (
  id uuid primary key default gen_random_uuid(), client_id uuid not null references clients, placement_id uuid not null references placements,
  type text not null check (type in ('started','check_ok','check_failed','edited','issue_detected','restoring','restored','refunded','ended','brief_edited','fix_requested')),
  signal text, details jsonb not null default '{}', actor_id uuid, created_at timestamptz not null default app.now());
create index on guarantee_events (placement_id, created_at desc);
create table jobs (
  id uuid primary key default gen_random_uuid(), type text not null check (type in ('verify','watchdog')), placement_id uuid not null references placements, payload jsonb not null default '{}',
  status text not null default 'queued' check (status in ('queued','running','done','failed')), attempts int not null default 0,
  run_after timestamptz not null default app.now(), last_error text, created_at timestamptz not null default app.now());
-- One open job per placement and kind, so a double click or an overlapping run can't check twice.
create unique index one_open_job on jobs (placement_id, type) where status in ('queued','running');
create table assistant_conversations (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references profiles on delete cascade, client_id uuid not null references clients,
  title text not null default '', created_at timestamptz not null default app.now());
create index on assistant_conversations (user_id, created_at desc);
create table assistant_messages (
  id uuid primary key default gen_random_uuid(), conversation_id uuid not null references assistant_conversations on delete cascade, seq bigint generated always as identity,
  role text not null check (role in ('user','assistant')), content text not null default '', tool_calls jsonb not null default '[]',
  cost_usd numeric(10,6) not null default 0, created_at timestamptz not null default app.now());
create index on assistant_messages (conversation_id, seq);
create table support_messages (
  id uuid primary key default gen_random_uuid(), client_id uuid not null references clients, user_id uuid references profiles on delete set null,
  conversation_id uuid references assistant_conversations on delete set null, transcript jsonb not null default '[]', body text not null check (length(body) between 1 and 4000),
  status text not null default 'open' check (status in ('open','answered')), reply text, answered_by uuid references profiles on delete set null, answered_at timestamptz,
  created_at timestamptz not null default app.now());
create table demo_articles (
  id uuid primary key default gen_random_uuid(), slug text not null unique check (slug ~ '^[a-z0-9-]{3,120}$'), title text not null, body text not null,
  language text not null check (language in ('en','ar')), published boolean not null default true, created_at timestamptz not null default app.now());

---------------------------------------------------------------- who can read what
do $$ declare t text; begin
  foreach t in array array['brief_items','article_snapshots','coverage_checks','guarantee_events','jobs','assistant_conversations','assistant_messages','support_messages','demo_articles'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    if t <> 'coverage_checks' then execute format('grant select on public.%I to authenticated', t); end if;
  end loop;
  foreach t in array array['brief_items','article_snapshots','coverage_checks','guarantee_events','support_messages'] loop
    execute format('create policy read_own on public.%I for select to authenticated using (client_id = (select app.my_client_id()) or (select app.is_admin()))', t);
  end loop;
  foreach t in array array['jobs','demo_articles'] loop
    execute format('create policy staff_read on public.%I for select to authenticated using ((select app.is_admin()))', t);
  end loop;
end $$;
grant select (id, client_id, placement_id, snapshot_id, trigger, receipt, outcome, created_at) on coverage_checks to authenticated;
create policy read_mine on assistant_conversations for select to authenticated using (user_id = (select auth.uid()));
create policy read_mine on assistant_messages for select to authenticated using (exists (select 1 from assistant_conversations c where c.id = conversation_id and c.user_id = (select auth.uid())));

---------------------------------------------------------------- rules
do $$ declare d jsonb; begin
  select data into d from public.rules where is_current;
  update public.rules set is_current = false where is_current;
  insert into public.rules (data, note, is_current) values (d || jsonb_build_object(
    'features', '{"coverage_match":false,"guarantee":false,"assistant":false}'::jsonb,
    'guarantee', '{"window_days":60,"restore_business_days":10}'::jsonb,
    'verify', '{"runs":2,"monthly_cap_usd":50,"required":{"brand":true,"key_message":true,"spokesperson":true,"product":true,"link":true,"language":true}}'::jsonb,
    'assistant', '{"per_hour":30}'::jsonb,
    'nudges', (d->'nudges') || $j${
      "placement_verified":{"enabled":true,"title":"Verified and live","body":"Verified: {met}/{total} brief points met in {publication}. AED {charged} deducted.","title_ar":"تم التحقق والنشر","body_ar":"تم التحقق: {met}/{total} من نقاط الموجز متحققة في {publication}. تم خصم {charged} د.إ."},
      "placement_in_review":{"enabled":true,"title":"Checking a detail","body":"We're checking a detail in your {publication} article. Nothing has been deducted yet.","title_ar":"نراجع تفصيلاً","body_ar":"نراجع تفصيلاً في مقالك على {publication}. لم يُخصم أي مبلغ بعد."},
      "placement_fix":{"enabled":true,"title":"Correction requested","body":"We've asked {publication} for a correction: {reason}. Nothing has been deducted yet.","title_ar":"طلبنا تصحيحاً","body_ar":"طلبنا من {publication} تصحيحاً: {reason}. لم يُخصم أي مبلغ بعد."},
      "guarantee_issue":{"enabled":true,"title":"We noticed a problem","body":"{problem} We're on it. If it isn't put right by {deadline}, {returned} returned to your wallet automatically.","title_ar":"لاحظنا مشكلة","body_ar":"{problem} نعمل على حلها. إذا لم تُحل قبل {deadline}، {returned} إلى محفظتك تلقائياً."},
      "guarantee_restored":{"enabled":true,"title":"Back online","body":"Your {publication} article is back online.","title_ar":"عاد المقال","body_ar":"عاد مقالك على {publication} إلى الظهور."},
      "guarantee_refund":{"enabled":true,"title":"Guarantee refund","body":"Your {publication} article wasn't restored in time, so {returned} returned to your wallet under the Live Coverage Guarantee.","title_ar":"استرداد بموجب الضمان","body_ar":"لم تتم استعادة مقالك على {publication} في الوقت المحدد، لذا {returned} إلى محفظتك بموجب ضمان التغطية."},
      "guarantee_ended":{"enabled":true,"title":"Guarantee complete","body":"Your {publication} article stayed live for the full guarantee period.","title_ar":"اكتمل الضمان","body_ar":"بقي مقالك على {publication} منشوراً طوال فترة الضمان."},
      "support_reply":{"enabled":true,"title":"Your account lead replied","body":"Your account lead replied: {preview}","title_ar":"رد مدير حسابك","body_ar":"رد مدير حسابك: {preview}"}
    }$j$::jsonb), 'Verified coverage, guarantee and assistant settings', true);
end $$;

create or replace function app.feature(p_key text) returns boolean language sql stable set search_path = '' as $$ select coalesce((app.rules()->'features'->>p_key)::boolean, false) $$;

create or replace function app.check_addon_rules(r jsonb) returns void language plpgsql stable set search_path = '' as $$
begin
  if (r->'guarantee'->>'window_days')::int not between 1 and 365 or (r->'guarantee'->>'restore_business_days')::int not between 1 and 60 then perform app.fail('invalid_rules', '{"field":"guarantee"}'); end if;
  if (r->'verify'->>'runs')::int not between 1 and 5 or (r->'verify'->>'monthly_cap_usd')::numeric not between 0 and 100000 or (r->'assistant'->>'per_hour')::int not between 1 and 500 then perform app.fail('invalid_rules', '{"field":"verify"}'); end if;
  if (select count(*) from jsonb_each(r->'features') where jsonb_typeof(value) = 'boolean') <> 3 or (select count(*) from jsonb_each(r->'verify'->'required') where jsonb_typeof(value) = 'boolean') <> 6 then perform app.fail('invalid_rules', '{"field":"features"}'); end if;
end $$;

---------------------------------------------------------------- small changes to existing functions
-- Each one edits the current definition in place and stops the migration if the text it expects isn't there.
create function app.patch(p_fn regprocedure, p_from text, p_to text) returns void language plpgsql set search_path = '' as $$
declare d text := pg_get_functiondef(p_fn);
begin
  if position(p_from in d) = 0 then raise exception 'patch: % does not contain %', p_fn, p_from; end if;
  execute replace(d, p_from, p_to);
end $$;
do $$ declare f text; begin
  -- Guarantee refunds and partial credit lower net spend exactly as refunds do.
  foreach f in array array['app.recompute_tier(uuid)','app.topup_refund_terms(uuid)','public.admin_overview(timestamptz)','public.monthly_flow(uuid,int)'] loop
    perform app.patch(f::regprocedure, $q$('deduction','refund')$q$, $q$('deduction','refund','guarantee_refund','partial_credit')$q$);
  end loop;
  perform app.patch('app.price(uuid,public.publications,text,uuid)', $q$('requested','pitching','secured','live')$q$, $q$('requested','pitching','secured','verifying','needs_review','live')$q$);
  perform app.patch('app.notify(uuid,text,jsonb,text,jsonb)', $q$('placement_live','topup_success','refund_issued','topup_refunded')$q$,
    $q$('placement_live','topup_success','refund_issued','topup_refunded','placement_verified','placement_in_review','placement_fix','guarantee_issue','guarantee_restored','guarantee_refund','support_reply')$q$);
  perform app.patch('app.notify(uuid,text,jsonb,text,jsonb)', $q$array['in_app','email'] loop$q$, $q$case when p_kind = 'guarantee_ended' then array['in_app'] else array['in_app','email'] end loop$q$);
  perform app.patch('public.save_rules(jsonb,int,text,uuid)', 'perform app.check_rules(d);', 'perform app.check_rules(d); perform app.check_addon_rules(d);');
  -- Versions saved before this update don't have the newer settings, so a rollback keeps today's values for those.
  perform app.patch('public.rollback_rules(int,uuid)', 'select version into cur from public.rules where is_current;',
    $q$select version, data || d || jsonb_build_object('nudges', (data->'nudges') || (d->'nudges')) into cur, d from public.rules where is_current;$q$);
  perform app.patch('public.public_rules()', $q$- 'nudges'$q$, $q$- 'nudges' - 'verify'$q$);
  -- With Coverage Match on, staff can't deduct by marking something live: it has to be verified, or accepted from review with a reason.
  perform app.patch('public.advance_placement(uuid,text,text,text,bigint,uuid)', 'perform app.need_admin();',
    $q$perform app.need_admin(); if p_to_status = 'live' and app.feature('coverage_match') and not app.is_service() then perform app.fail('use_publish'); end if;$q$);
  perform app.patch('public.log_placement(uuid,uuid,bigint,text,text,text,text,uuid)', 'perform app.need_admin();',
    $q$perform app.need_admin(); if p_status = 'live' and app.feature('coverage_match') and not app.is_service() then perform app.fail('use_publish'); end if;$q$);
  perform app.patch('public.update_coverage(uuid,text,text,bigint,uuid)', $q$if p_reach < 0$q$,
    $q$if exists (select 1 from public.placements where id = p_placement_id and guarantee_status not in ('none','ended','refunded') and live_url is distinct from trim(p_live_url)) then perform app.fail('use_guarantee'); end if;
  if p_reach < 0$q$);
end $$;
drop function app.patch(regprocedure, text, text);

---------------------------------------------------------------- briefs
create or replace function app.event(pl public.placements, p_type text, p_signal text default null, p_details jsonb default '{}', p_actor uuid default null) returns uuid language sql set search_path = '' as $$
  insert into public.guarantee_events (client_id, placement_id, type, signal, details, actor_id) values (pl.client_id, pl.id, p_type, p_signal, coalesce(p_details,'{}'), p_actor) returning id $$;

-- p_items: [{kind, text}]. Brand and language are always there; codes and "required" are set here, never by the caller.
create or replace function app.set_brief(p_id uuid, p_items jsonb, p_actor uuid, p_edited boolean) returns void language plpgsql set search_path = '' as $$
declare pl public.placements; c public.clients; pub public.publications; req jsonb := app.rules()->'verify'->'required'; x record; n int := 0; code text; lang text; seen text[] := '{}';
begin
  select * into pl from public.placements where id = p_id; select * into c from public.clients where id = pl.client_id; select * into pub from public.publications where id = pl.publication_id;
  delete from public.brief_items where placement_id = p_id;
  insert into public.brief_items (client_id, placement_id, code, kind, text, required) values (pl.client_id, p_id, 'B1', 'brand', c.brand_name, (req->>'brand')::boolean);
  for x in select value->>'kind' kind, left(trim(value->>'text'), 500) txt from jsonb_array_elements(coalesce(p_items,'[]')) with ordinality where coalesce(trim(value->>'text'),'') <> '' order by ordinality loop
    if x.kind = 'language' then lang := x.txt; continue; end if;
    if x.kind = 'key_message' then n := n + 1; code := 'B' || (n + 1); else code := case x.kind when 'spokesperson' then 'B5' when 'product' then 'B6' when 'link' then 'B7' end; end if;
    if code is null or n > 3 or code = any(seen) or (x.kind = 'link' and x.txt !~* '^https?://[^[:space:]]+\.[^[:space:]]+$') then perform app.fail('invalid_brief', jsonb_build_object('kind', x.kind)); end if;
    seen := seen || code;
    insert into public.brief_items (client_id, placement_id, code, kind, text, required) values (pl.client_id, p_id, code, x.kind, x.txt, (req->>x.kind)::boolean and (x.kind <> 'key_message' or n = 1));
  end loop;
  lang := coalesce(lang, pub.languages[1], 'en');
  if lang not in ('en','ar') or (cardinality(pub.languages) > 0 and not lang = any(pub.languages)) then perform app.fail('invalid_brief', '{"kind":"language"}'); end if;
  insert into public.brief_items (client_id, placement_id, code, kind, text, required) values (pl.client_id, p_id, 'B8', 'language', lang, (req->>'language')::boolean);
  if p_edited then update public.brief_items set edited_by = p_actor, edited_at = app.now() where placement_id = p_id; end if;
end $$;

-- Every request has at least the brand and language checks, whichever way it was created.
create or replace function app.default_brief() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status in ('requested','secured') and not exists (select 1 from public.brief_items where placement_id = new.id) then perform app.set_brief(new.id, null, null, false); end if;
  if new.story_angle is null and new.brief <> '' then update public.placements set story_angle = new.brief where id = new.id; end if;
  return null;
end $$;
create trigger default_brief after insert or update of status on placements for each row execute function app.default_brief();
do $$ declare p record; begin for p in select id from public.placements where status in ('requested','pitching','secured') loop perform app.set_brief(p.id, null, null, false); end loop; end $$;

drop function public.request_placement(uuid,uuid,text,uuid,text,text,uuid);
create function public.request_placement(p_client_id uuid, p_publication_id uuid, p_promo_code text default null, p_voucher_id uuid default null, p_brief text default '', p_idem_key text default null, p_actor uuid default null, p_items jsonb default null)
returns public.placements language plpgsql security definer set search_path = '' as $$
declare pl public.placements; fresh boolean;
begin
  perform app.need_client(p_client_id);
  perform app.lock_client(p_client_id);
  fresh := p_idem_key is null or not exists (select 1 from public.placements where idempotency_key = p_idem_key);
  pl := app.open_placement(p_client_id, p_publication_id, p_promo_code, p_voucher_id, p_brief, p_idem_key, app.actor(p_actor), null, null);
  if fresh and p_items is not null then perform app.set_brief(pl.id, p_items, null, false); end if;
  perform app.after_money(p_client_id);
  return pl;
end $$;

create or replace function public.edit_brief(p_placement_id uuid, p_items jsonb, p_actor uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare pl public.placements; old jsonb; new jsonb; actor uuid := app.actor(p_actor);
begin
  perform app.need_admin();
  select * into pl from public.placements where id = p_placement_id for update;
  if not found then perform app.fail('not_found'); end if;
  if pl.status not in ('requested','pitching') then perform app.fail('wrong_status'); end if;
  select jsonb_object_agg(code, text) into old from public.brief_items where placement_id = pl.id;
  perform app.set_brief(pl.id, p_items, actor, true);
  select jsonb_object_agg(code, text) into new from public.brief_items where placement_id = pl.id;
  if old = new then return; end if;
  perform app.event(pl, 'brief_edited', null, jsonb_build_object('before', old, 'after', new), actor);
  perform app.audit(actor, 'placement.brief', 'placement', pl.id::text, pl.client_id, old, new);
end $$;

---------------------------------------------------------------- verification
create or replace function app.enqueue(p_type text, p_placement uuid, p_payload jsonb default '{}') returns void language sql set search_path = '' as $$
  insert into public.jobs (type, placement_id, payload) values (p_type, p_placement, coalesce(p_payload,'{}')) on conflict (placement_id, type) where status in ('queued','running') do nothing $$;

create or replace function public.mark_published(p_placement_id uuid, p_url text, p_actor uuid default null) returns public.placements language plpgsql security definer set search_path = '' as $$
declare pl public.placements; old jsonb; actor uuid := app.actor(p_actor);
begin
  perform app.need_admin();
  if not app.feature('coverage_match') then perform app.fail('feature_off'); end if;
  if coalesce(p_url,'') !~* '^https?://[^[:space:]]+\.[^[:space:]]+' and coalesce(p_url,'') !~* '^http://localhost(:[0-9]+)?/' then perform app.fail('live_url_required'); end if;
  select * into pl from public.placements where id = p_placement_id for update;
  if not found then perform app.fail('not_found'); end if;
  if pl.status = 'verifying' then return pl; end if;     -- double click: one job
  if pl.status not in ('requested','pitching','secured','needs_review') then perform app.fail('wrong_status'); end if;
  old := to_jsonb(pl);
  update public.placements set status = 'verifying', live_url = trim(p_url), published_at = app.now(), pitching_at = coalesce(pitching_at, app.now()), secured_at = coalesce(secured_at, app.now()),
    review_reason = null, fix_note = null, cancellation_requested_at = null where id = pl.id returning * into pl;
  perform app.enqueue('verify', pl.id);
  perform app.audit(actor, 'placement.published', 'placement', pl.id::text, pl.client_id, old, to_jsonb(pl));
  return pl;
end $$;

-- When the page can't be read, staff paste the text. The receipt says so.
create or replace function public.supply_article(p_placement_id uuid, p_text text, p_actor uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare pl public.placements; s uuid; actor uuid := app.actor(p_actor);
begin
  perform app.need_admin();
  if length(trim(coalesce(p_text,''))) < 200 then perform app.fail('article_too_short'); end if;
  select * into pl from public.placements where id = p_placement_id and status = 'needs_review' for update;
  if not found then perform app.fail('wrong_status'); end if;
  insert into public.article_snapshots (client_id, placement_id, url, final_url, text, source) values (pl.client_id, pl.id, pl.live_url, pl.live_url, left(trim(p_text), 200000), 'manual') returning id into s;
  update public.placements set status = 'verifying', review_reason = null where id = pl.id;
  perform app.enqueue('verify', pl.id, jsonb_build_object('snapshot_id', s));
  perform app.audit(actor, 'placement.manual_article', 'placement', pl.id::text, pl.client_id, null, jsonb_build_object('snapshot', s, 'characters', length(p_text)));
end $$;

-- Back-fills a receipt for coverage that went live before Coverage Match. Never touches money.
create or replace function public.verify_now(p_placement_id uuid, p_actor uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare pl public.placements;
begin
  perform app.need_admin();
  select * into pl from public.placements where id = p_placement_id and status = 'live' for update;
  if not found then perform app.fail('wrong_status'); end if;
  perform app.enqueue('verify', pl.id, '{"backfill":true}');
  perform app.audit(app.actor(p_actor), 'placement.verify_now', 'placement', pl.id::text, pl.client_id, null, null);
end $$;

-- Which kind of news the client gets depends on how it went live: verified by the check, or accepted by a person.
drop function app.go_live(uuid, text, uuid);
create function app.go_live(p_id uuid, p_url text, p_actor uuid, p_kind text default 'placement_live', p_vars jsonb default '{}') returns public.placements language plpgsql set search_path = '' as $$
declare pl public.placements; e uuid; pub public.publications;
begin
  if coalesce(p_url,'') !~* '^https?://[^[:space:]]+' then perform app.fail('live_url_required'); end if;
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
  perform app.notify(pl.client_id, p_kind, jsonb_build_object('publication', jsonb_build_object('en', pub.name, 'ar', pub.name_ar), 'charged', app.aed(pl.charged_fils)) || p_vars,
    p_kind || ':' || pl.id, jsonb_build_object('placement_id', pl.id, 'url', pl.live_url));
  return pl;
end $$;

-- Checks are dense while edits are likely, then taper: 6 hours, daily, every 3 days.
create or replace function app.next_check(p_from timestamptz) returns timestamptz language sql stable set search_path = '' as $$
  select app.now() + case when app.now() - p_from < interval '48 hours' then interval '6 hours' when app.now() - p_from < interval '30 days' then interval '1 day' else interval '3 days' end $$;
create or replace function app.start_guarantee(p_id uuid, p_actor uuid) returns void language plpgsql set search_path = '' as $$
declare pl public.placements;
begin
  update public.placements set verified_at = app.now() where id = p_id returning * into pl;
  if not app.feature('guarantee') then return; end if;
  update public.placements set guarantee_status = 'guaranteed', guarantee_until = app.now() + make_interval(days => (app.rules()->'guarantee'->>'window_days')::int), next_check_at = app.next_check(app.now()) where id = p_id;
  perform app.event(pl, 'started', null, jsonb_build_object('days', app.rules()->'guarantee'->'window_days'), p_actor);
end $$;

-- The only automatic path from verification to a deduction. The rule is checked again here, on the stored receipt.
create or replace function public.confirm_live(p_placement_id uuid, p_check_id uuid) returns public.placements language plpgsql security definer set search_path = '' as $$
declare pl public.placements; k public.coverage_checks; old jsonb; met int; total int;
begin
  if not app.is_service() then perform app.fail('forbidden'); end if;
  select * into pl from public.placements where id = p_placement_id;
  if not found then perform app.fail('not_found'); end if;
  perform app.lock_client(pl.client_id);
  select * into pl from public.placements where id = p_placement_id for update;
  if pl.status <> 'verifying' then perform app.fail('wrong_status'); end if;
  select * into k from public.coverage_checks where id = p_check_id and placement_id = pl.id and outcome = 'pass';
  if not found or exists (select 1 from public.brief_items b where b.placement_id = pl.id and b.required
      and not exists (select 1 from jsonb_array_elements(k.receipt->'items') i where i->>'code' = b.code and i->>'status' = 'met')) then perform app.fail('not_verified'); end if;
  select count(*) filter (where i->>'status' = 'met'), count(*) into met, total from jsonb_array_elements(k.receipt->'items') i;
  old := to_jsonb(pl);
  pl := app.go_live(pl.id, pl.live_url, null, 'placement_verified', jsonb_build_object('met', met, 'total', total));
  perform app.start_guarantee(pl.id, null);
  perform app.audit(null, 'placement.verified', 'placement', pl.id::text, pl.client_id, old, jsonb_build_object('check', k.id, 'met', met, 'total', total));
  perform app.after_money(pl.client_id);
  select * into pl from public.placements where id = pl.id;
  return pl;
end $$;

create or replace function public.send_to_review(p_placement_id uuid, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
declare pl public.placements; pub public.publications;
begin
  if not app.is_service() then perform app.fail('forbidden'); end if;
  update public.placements set status = 'needs_review', review_reason = p_reason where id = p_placement_id and status = 'verifying' returning * into pl;
  if not found then return; end if;
  select * into pub from public.publications where id = pl.publication_id;
  perform app.notify(pl.client_id, 'placement_in_review', jsonb_build_object('publication', jsonb_build_object('en', pub.name, 'ar', pub.name_ar)), 'placement_in_review:' || pl.id, jsonb_build_object('placement_id', pl.id));
end $$;

-- Puts credit back on the lots it came from. p_skip is what earlier refunds already returned, so nothing is given back twice.
create or replace function app.give_back(p_entry uuid, p_placement uuid, p_client uuid, p_skip bigint, p_amount bigint) returns void language plpgsql set search_path = '' as $$
declare m record; skip bigint := p_skip; need bigint := p_amount; take bigint;
begin
  for m in select mv.lot_id, -mv.amount_fils amt, l.expires_at, l.topup_id, l.source_kind, l.source_at from public.lot_movements mv join public.ledger_entries d on d.id = mv.entry_id and d.placement_id = p_placement and d.type = 'deduction'
      join public.credit_lots l on l.id = mv.lot_id order by mv.id desc loop
    take := greatest(0, m.amt - skip); skip := greatest(0, skip - m.amt); take := least(take, need); need := need - take;
    if take = 0 then continue; end if;
    if m.expires_at >= app.now() then perform app.move(p_entry, m.lot_id, take);
    else perform app.new_lot(p_entry, p_client, m.topup_id, 'grace', m.source_kind, m.source_at, take, app.grace_expiry()); end if;
  end loop;
  if need > 0 then perform app.fail('refund_ceiling'); end if;
end $$;

-- What is left to refund on a live placement, as one entry of the given type. Shared by manual and guarantee refunds.
create or replace function app.refund_rest(pl public.placements, p_type text, p_reason text, p_actor uuid) returns bigint language plpgsql set search_path = '' as $$
declare d public.ledger_entries; e uuid; rest bigint := pl.charged_fils - pl.total_refunded_fils;
begin
  perform app.expire_client(pl.client_id);
  select * into d from public.ledger_entries where placement_id = pl.id and type = 'deduction';
  if found and rest > 0 then
    e := app.entry(pl.client_id, p_type, rest, p_actor, null, pl.id, null, d.breakdown, p_reason, d.id, 'refund:' || pl.id);
    perform app.give_back(e, pl.id, pl.client_id, pl.total_refunded_fils, rest);
  elsif pl.voucher_id is not null then
    perform app.entry(pl.client_id, 'perk', 0, p_actor, null, pl.id, null, jsonb_build_object('list', -pl.list_price_fils, 'voucher', true, 'returned', true), p_reason,
      (select id from public.ledger_entries where placement_id = pl.id and type = 'perk' limit 1), 'refund:' || pl.id);
  end if;
  update public.placements set status = 'cancelled', refunded = true, cancelled_at = app.now(), cancel_reason = p_reason, total_refunded_fils = pl.charged_fils,
    issue_deadline = null, next_check_at = null, guarantee_status = case when pl.guarantee_status in ('none','ended') then pl.guarantee_status else 'refunded' end where id = pl.id;
  perform app.recompute_tier(pl.client_id);
  if pl.voucher_id is not null then perform app.return_voucher(pl.voucher_id); end if;
  return rest;
end $$;

create or replace function public.refund_live_placement(p_placement_id uuid, p_reason text, p_actor uuid default null) returns public.placements language plpgsql security definer set search_path = '' as $$
declare pl public.placements; old jsonb; actor uuid := app.actor(p_actor); before_tier text; after_tier text; spend_before bigint; spend_after bigint; rest bigint;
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
  rest := app.refund_rest(pl, 'refund', p_reason, actor);
  if pl.guarantee_status not in ('none','ended') then perform app.event(pl, 'refunded', 'manual', jsonb_build_object('amount', rest), actor); end if;
  perform app.notify(pl.client_id, 'refund_issued', jsonb_build_object('amount', app.aed(rest), 'reason', rtrim(p_reason, '. ')), 'refund_issued:' || pl.id, jsonb_build_object('placement_id', pl.id));
  perform app.evaluate_nudges(pl.client_id);
  select * into pl from public.placements where id = pl.id;
  select tier, tier_progress_fils into after_tier, spend_after from public.clients where id = pl.client_id;
  perform app.audit(actor, 'placement.refund', 'placement', pl.id::text, pl.client_id, old || jsonb_build_object('tier', before_tier, 'net_live_spend_fils', spend_before),
    to_jsonb(pl) || jsonb_build_object('tier', after_tier, 'net_live_spend_fils', spend_after), p_reason);
  return pl;
end $$;

create or replace function public.resolve_review(p_placement_id uuid, p_action text, p_partial_fils bigint default null, p_reason text default null, p_actor uuid default null) returns public.placements language plpgsql security definer set search_path = '' as $$
declare pl public.placements; pub public.publications; old jsonb; e uuid; actor uuid := app.actor(p_actor);
begin
  perform app.need_admin(); perform app.need_reason(p_reason);
  if p_action not in ('accept','accept_partial','request_fix','cancel') then perform app.fail('wrong_status'); end if;
  select * into pl from public.placements where id = p_placement_id;
  if not found then perform app.fail('not_found'); end if;
  perform app.lock_client(pl.client_id);
  select * into pl from public.placements where id = p_placement_id for update;
  if pl.status <> 'needs_review' then perform app.fail('wrong_status'); end if;
  select * into pub from public.publications where id = pl.publication_id;
  old := to_jsonb(pl);
  if p_action = 'request_fix' then
    update public.placements set fix_note = p_reason where id = pl.id returning * into pl;
    e := app.event(pl, 'fix_requested', null, jsonb_build_object('reason', p_reason), actor);
    perform app.notify(pl.client_id, 'placement_fix', jsonb_build_object('publication', jsonb_build_object('en', pub.name, 'ar', pub.name_ar), 'reason', rtrim(p_reason, '. ')), 'placement_fix:' || e, jsonb_build_object('placement_id', pl.id));
  elsif p_action = 'cancel' then
    pl := app.release(pl.id, 'cancelled', p_reason, actor);
    perform app.notify_status(pl, 'cancelled');
  else
    if p_action = 'accept_partial' then
      if coalesce(p_partial_fils, 0) <= 0 then perform app.fail('invalid_amount'); end if;
      if p_partial_fils > pl.charged_fils / 2 then perform app.fail('partial_too_high', jsonb_build_object('max', pl.charged_fils / 2)); end if;
    end if;
    pl := app.go_live(pl.id, pl.live_url, actor);
    update public.placements set review_note = p_reason, fix_note = null where id = pl.id;
    if p_action = 'accept_partial' then
      e := app.entry(pl.client_id, 'partial_credit', p_partial_fils, actor, null, pl.id, null, '{}', p_reason, (select id from public.ledger_entries where placement_id = pl.id and type = 'deduction'), 'partial:' || pl.id);
      perform app.give_back(e, pl.id, pl.client_id, 0, p_partial_fils);
      update public.placements set total_refunded_fils = p_partial_fils where id = pl.id;
      perform app.notify(pl.client_id, 'refund_issued', jsonb_build_object('amount', app.aed(p_partial_fils), 'reason', rtrim(p_reason, '. ')), 'partial_credit:' || pl.id, jsonb_build_object('placement_id', pl.id));
    end if;
    perform app.start_guarantee(pl.id, actor);
  end if;
  select * into pl from public.placements where id = pl.id;
  perform app.audit(actor, 'review.' || p_action, 'placement', pl.id::text, pl.client_id, old, to_jsonb(pl) || jsonb_build_object('partial_fils', p_partial_fils), p_reason);
  perform app.after_money(pl.client_id);
  return pl;
end $$;

---------------------------------------------------------------- guarantee
-- UAE working week, Monday to Friday, counted in Dubai.
create or replace function app.add_business_days(p_from timestamptz, p_days int) returns timestamptz language plpgsql stable set search_path = '' as $$
declare d timestamp := p_from at time zone 'Asia/Dubai'; n int := 0;
begin
  while n < p_days loop d := d + interval '1 day'; if extract(isodow from d) < 6 then n := n + 1; end if; end loop;
  return d at time zone 'Asia/Dubai';
end $$;

create or replace function app.guarantee_vars(pl public.placements) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('publication', jsonb_build_object('en', p.name, 'ar', p.name_ar),
    'returned', case when pl.voucher_id is not null then '{"en":"your voucher is","ar":"تعود قسيمتك"}'::jsonb
      else jsonb_build_object('en', 'AED ' || app.aed(pl.charged_fils - pl.total_refunded_fils) || ' is', 'ar', 'يعود مبلغ ' || app.aed(pl.charged_fils - pl.total_refunded_fils) || ' د.إ') end)
  from public.publications p where p.id = pl.publication_id $$;

create or replace function public.open_guarantee_issue(p_placement_id uuid, p_signal text, p_details jsonb default '{}') returns public.placements language plpgsql security definer set search_path = '' as $$
declare pl public.placements; e uuid; pub public.publications; dl timestamptz; months text[] := array['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر']; gone boolean := p_signal in ('gone','unreachable');
begin
  if not app.is_service() then perform app.fail('forbidden'); end if;
  select * into pl from public.placements where id = p_placement_id for update;
  if pl.guarantee_status = 'restoring' then   -- the fix didn't hold: same deadline, same issue
    update public.placements set guarantee_status = 'issue_detected' where id = pl.id returning * into pl;
    perform app.event(pl, 'check_failed', p_signal, p_details); return pl;
  end if;
  if pl.status <> 'live' or pl.guarantee_status not in ('guaranteed','restored') then return pl; end if;
  dl := app.add_business_days(app.now(), (app.rules()->'guarantee'->>'restore_business_days')::int);
  update public.placements set guarantee_status = 'issue_detected', issue_deadline = dl where id = pl.id returning * into pl;
  select * into pub from public.publications where id = pl.publication_id;
  e := app.event(pl, 'issue_detected', p_signal, coalesce(p_details,'{}') || jsonb_build_object('deadline', dl));
  perform app.notify(pl.client_id, 'guarantee_issue', app.guarantee_vars(pl) || jsonb_build_object(
      'problem', jsonb_build_object('en', 'Your ' || pub.name || case when gone then ' article is no longer available.' else ' article has changed and no longer matches your brief.' end,
        'ar', case when gone then 'لم يعد مقالك على ' || pub.name_ar || ' متاحاً.' else 'تغيّر مقالك على ' || pub.name_ar || ' ولم يعد مطابقاً لموجزك.' end),
      'deadline', jsonb_build_object('en', to_char(dl at time zone 'Asia/Dubai', 'FMDD FMMonth'), 'ar', to_char(dl at time zone 'Asia/Dubai', 'FMDD ') || months[extract(month from dl at time zone 'Asia/Dubai')::int])),
    'guarantee_issue:' || e, jsonb_build_object('placement_id', pl.id));
  perform app.audit(null, 'guarantee.issue', 'placement', pl.id::text, pl.client_id, null, jsonb_build_object('signal', p_signal, 'details', p_details, 'deadline', dl));
  return pl;
end $$;

-- A check passed. Closes an open issue; otherwise just logs it and books the next look.
create or replace function public.guarantee_ok(p_placement_id uuid, p_signal text default null, p_details jsonb default '{}') returns public.placements language plpgsql security definer set search_path = '' as $$
declare pl public.placements; e uuid; was text;
begin
  if not app.is_service() then perform app.fail('forbidden'); end if;
  select * into pl from public.placements where id = p_placement_id for update;
  was := pl.guarantee_status;
  if was not in ('guaranteed','restored','issue_detected','restoring') then return pl; end if;
  update public.placements set next_check_at = app.next_check(coalesce(verified_at, live_at)), issue_deadline = null,
    guarantee_status = case when was in ('issue_detected','restoring') then 'restored' else 'guaranteed' end where id = pl.id returning * into pl;
  perform app.event(pl, case when p_signal = 'edited' then 'edited' else 'check_ok' end, p_signal, p_details);
  if was in ('issue_detected','restoring') then
    e := app.event(pl, 'restored', null, p_details);
    perform app.notify(pl.client_id, 'guarantee_restored', app.guarantee_vars(pl), 'guarantee_restored:' || e, jsonb_build_object('placement_id', pl.id));
    perform app.audit(null, 'guarantee.restored', 'placement', pl.id::text, pl.client_id, jsonb_build_object('status', was), jsonb_build_object('status', pl.guarantee_status));
  end if;
  return pl;
end $$;

-- A page that didn't answer. Not an issue by itself; the app decides when there have been enough of these.
create or replace function public.guarantee_failed_check(p_placement_id uuid, p_signal text, p_details jsonb default '{}') returns void language plpgsql security definer set search_path = '' as $$
declare pl public.placements;
begin
  if not app.is_service() then perform app.fail('forbidden'); end if;
  update public.placements set next_check_at = app.now() + interval '6 hours' where id = p_placement_id returning * into pl;
  perform app.event(pl, 'check_failed', p_signal, p_details);
end $$;

-- Staff say it's back (or has moved). It only counts once the next check agrees.
create or replace function public.mark_restored(p_placement_id uuid, p_new_url text default null, p_actor uuid default null) returns public.placements language plpgsql security definer set search_path = '' as $$
declare pl public.placements; old jsonb; actor uuid := app.actor(p_actor);
begin
  perform app.need_admin();
  if nullif(trim(p_new_url),'') is not null and p_new_url !~* '^https?://[^[:space:]]+' then perform app.fail('live_url_required'); end if;
  select * into pl from public.placements where id = p_placement_id and guarantee_status in ('issue_detected','restoring') for update;
  if not found then perform app.fail('wrong_status'); end if;
  old := to_jsonb(pl);
  update public.placements set guarantee_status = 'restoring', live_url = coalesce(nullif(trim(p_new_url),''), live_url) where id = pl.id returning * into pl;
  perform app.event(pl, 'restoring', null, jsonb_build_object('url', pl.live_url), actor);
  perform app.enqueue('watchdog', pl.id);
  perform app.audit(actor, 'guarantee.restoring', 'placement', pl.id::text, pl.client_id, old, to_jsonb(pl));
  return pl;
end $$;

create or replace function public.check_now(p_placement_id uuid, p_actor uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare pl public.placements;
begin
  perform app.need_admin();
  select * into pl from public.placements where id = p_placement_id and guarantee_status in ('guaranteed','restored','issue_detected','restoring');
  if not found then perform app.fail('wrong_status'); end if;
  perform app.enqueue('watchdog', pl.id);
  perform app.audit(app.actor(p_actor), 'guarantee.check_now', 'placement', pl.id::text, pl.client_id, null, null);
end $$;

-- Runs by itself at the deadline. A second call changes nothing.
create or replace function public.guarantee_refund(p_placement_id uuid) returns public.placements language plpgsql security definer set search_path = '' as $$
declare pl public.placements; old jsonb; vars jsonb; rest bigint;
begin
  if not app.is_service() then perform app.fail('forbidden'); end if;
  select * into pl from public.placements where id = p_placement_id;
  if not found then perform app.fail('not_found'); end if;
  perform app.lock_client(pl.client_id);
  select * into pl from public.placements where id = p_placement_id for update;
  if pl.refunded then return pl; end if;
  if pl.status <> 'live' or pl.guarantee_status not in ('issue_detected','restoring') or pl.issue_deadline is null or pl.issue_deadline > app.now() then perform app.fail('not_due'); end if;
  old := to_jsonb(pl); vars := app.guarantee_vars(pl);
  rest := app.refund_rest(pl, 'guarantee_refund', 'Live Coverage Guarantee: not restored in time', null);
  perform app.event(pl, 'refunded', null, jsonb_build_object('amount', rest, 'voucher', pl.voucher_id is not null));
  perform app.notify(pl.client_id, 'guarantee_refund', vars, 'guarantee_refund:' || pl.id, jsonb_build_object('placement_id', pl.id));
  perform app.evaluate_nudges(pl.client_id);
  select * into pl from public.placements where id = pl.id;
  perform app.audit(null, 'guarantee.refund', 'placement', pl.id::text, pl.client_id, old, to_jsonb(pl), 'Restore deadline passed');
  return pl;
end $$;

-- For demonstrations only: works on the app's own demo articles, never on real coverage.
create or replace function public.expire_deadline_now(p_placement_id uuid, p_actor uuid default null) returns public.placements language plpgsql security definer set search_path = '' as $$
declare pl public.placements;
begin
  perform app.need_admin();
  select * into pl from public.placements where id = p_placement_id and guarantee_status in ('issue_detected','restoring') for update;
  if not found then perform app.fail('wrong_status'); end if;
  if pl.live_url !~ '/demo-press/[a-z0-9-]+$' then perform app.fail('demo_only'); end if;
  update public.placements set issue_deadline = app.now() where id = pl.id;
  perform app.audit(app.actor(p_actor), 'guarantee.demo_expire', 'placement', pl.id::text, pl.client_id, jsonb_build_object('deadline', pl.issue_deadline), null);
  return pl;
end $$;

-- Refunds what is overdue, closes finished guarantees, and queues the checks that are due.
create or replace function public.run_watchdog() returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.placements; refunds int := 0; ended int := 0; queued int := 0;
begin
  if not app.is_service() then perform app.fail('forbidden'); end if;
  for p in select * from public.placements where guarantee_status in ('issue_detected','restoring') and issue_deadline <= app.now() order by client_id loop perform public.guarantee_refund(p.id); refunds := refunds + 1; end loop;
  for p in select * from public.placements where guarantee_status in ('guaranteed','restored') and guarantee_until <= app.now() for update loop
    update public.placements set guarantee_status = 'ended', next_check_at = null where id = p.id;
    perform app.event(p, 'ended');
    perform app.notify(p.client_id, 'guarantee_ended', app.guarantee_vars(p), 'guarantee_ended:' || p.id, jsonb_build_object('placement_id', p.id));
    perform app.audit(null, 'guarantee.ended', 'placement', p.id::text, p.client_id, null, null);
    ended := ended + 1;
  end loop;
  if app.feature('guarantee') then
    for p in select * from public.placements where guarantee_status in ('guaranteed','restored','issue_detected','restoring') and next_check_at <= app.now() loop perform app.enqueue('watchdog', p.id); queued := queued + 1; end loop;
  end if;
  return jsonb_build_object('refunded', refunds, 'ended', ended, 'queued', queued);
end $$;

---------------------------------------------------------------- jobs
-- A worker that died is retried after 5 minutes. p_placement limits it to one placement, for work started by a click.
create or replace function public.claim_jobs(p_limit int default 5, p_placement uuid default null) returns setof public.jobs language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_service() then perform app.fail('forbidden'); end if;
  return query update public.jobs j set status = 'running', attempts = j.attempts + 1, run_after = app.now() + interval '5 minutes'
    where j.id in (select x.id from public.jobs x where x.status in ('queued','running') and x.run_after <= app.now() and (p_placement is null or x.placement_id = p_placement) order by x.created_at limit p_limit for update skip locked) returning j.*;
end $$;
create or replace function public.finish_job(p_id uuid, p_error text default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_service() then perform app.fail('forbidden'); end if;
  update public.jobs set last_error = p_error, status = case when p_error is null then 'done' when attempts >= 4 then 'failed' else 'queued' end, run_after = app.now() + make_interval(mins => attempts * attempts) where id = p_id;
end $$;

---------------------------------------------------------------- assistant and support
create or replace function public.ask_account_lead(p_body text, p_conversation_id uuid default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid; c uuid := app.my_client_id(); t jsonb := '[]';
begin
  if c is null or auth.uid() is null then perform app.fail('forbidden'); end if;
  if length(trim(coalesce(p_body,''))) = 0 then perform app.fail('bad_input'); end if;
  if (select count(*) from public.support_messages where user_id = auth.uid() and created_at > app.now() - interval '1 hour') >= 10 then perform app.fail('too_many'); end if;
  if p_conversation_id is not null then
    if not exists (select 1 from public.assistant_conversations where id = p_conversation_id and user_id = auth.uid()) then perform app.fail('forbidden'); end if;
    select coalesce(jsonb_agg(jsonb_build_object('role', role, 'content', content) order by seq), '[]') into t from (select * from public.assistant_messages where conversation_id = p_conversation_id order by seq desc limit 30) m;
  end if;
  insert into public.support_messages (client_id, user_id, conversation_id, transcript, body) values (c, auth.uid(), p_conversation_id, t, left(trim(p_body), 4000)) returning id into v;
  return v;
end $$;
create or replace function public.answer_support(p_id uuid, p_reply text, p_actor uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare m public.support_messages; actor uuid := app.actor(p_actor);
begin
  perform app.need_admin();
  if length(trim(coalesce(p_reply,''))) < 2 then perform app.fail('bad_input'); end if;
  update public.support_messages set status = 'answered', reply = left(trim(p_reply), 4000), answered_by = actor, answered_at = app.now() where id = p_id and status = 'open' returning * into m;
  if not found then perform app.fail('wrong_status'); end if;
  perform app.notify(m.client_id, 'support_reply', jsonb_build_object('preview', left(trim(p_reply), 280)), 'support_reply:' || m.id, jsonb_build_object('support_id', m.id));
  perform app.audit(actor, 'support.reply', 'support_message', m.id::text, m.client_id, null, jsonb_build_object('reply', m.reply));
end $$;

create or replace function public.set_demo_article(p_id uuid, p_published boolean, p_actor uuid default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.need_admin();
  update public.demo_articles set published = p_published where id = p_id;
  if not found then perform app.fail('not_found'); end if;
  perform app.audit(app.actor(p_actor), 'demo_article.' || case when p_published then 'publish' else 'take_down' end, 'demo_article', p_id::text, null, null, jsonb_build_object('published', p_published));
end $$;

create or replace function public.ai_spend_this_month() returns numeric language plpgsql stable security definer set search_path = '' as $$
declare f timestamptz := date_trunc('month', app.now() at time zone 'Asia/Dubai') at time zone 'Asia/Dubai';
begin
  perform app.need_admin();
  return (select coalesce(sum(cost_usd),0) from public.coverage_checks where created_at >= f) + (select coalesce(sum(cost_usd),0) from public.assistant_messages where created_at >= f);
end $$;
create or replace function public.addon_overview() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.need_admin();
  return jsonb_build_object('ai_cost', public.ai_spend_this_month(),
    'checked', (select count(distinct placement_id) from public.coverage_checks where trigger = 'golive'),
    'auto', (select count(*) from public.audit_log where action = 'placement.verified'),
    'in_review', (select count(*) from public.placements where status = 'needs_review'),
    'guaranteed', (select count(*) from public.placements where guarantee_status in ('guaranteed','restored','issue_detected','restoring')),
    'issues', (select count(*) from public.placements where guarantee_status in ('issue_detected','restoring')),
    'refunds', (select count(*) from public.ledger_entries where type = 'guarantee_refund'), 'refunded', (select coalesce(sum(amount_fils),0) from public.ledger_entries where type = 'guarantee_refund'),
    'ended', (select count(*) from public.placements where guarantee_status = 'ended'), 'finished', (select count(*) from public.placements where guarantee_status in ('ended','refunded')),
    'restore_hours', (select avg(extract(epoch from r.created_at - i.created_at)) / 3600 from public.guarantee_events r cross join lateral
      (select max(created_at) created_at from public.guarantee_events x where x.placement_id = r.placement_id and x.type = 'issue_detected' and x.created_at <= r.created_at) i where r.type = 'restored'),
    'support', (select count(*) from public.support_messages where status = 'open'));
end $$;

---------------------------------------------------------------- permissions
revoke execute on all functions in schema app from public, anon;
grant execute on all functions in schema app to service_role;
revoke execute on all functions in schema public from public, anon;
grant execute on function public.public_rules() to anon, authenticated;
grant execute on all functions in schema public to service_role;
grant execute on function public.request_placement(uuid,uuid,text,uuid,text,text,uuid,jsonb), public.edit_brief(uuid,jsonb,uuid), public.mark_published(uuid,text,uuid), public.supply_article(uuid,text,uuid), public.verify_now(uuid,uuid),
  public.resolve_review(uuid,text,bigint,text,uuid), public.mark_restored(uuid,text,uuid), public.check_now(uuid,uuid), public.expire_deadline_now(uuid,uuid),
  public.ask_account_lead(text,uuid), public.answer_support(uuid,text,uuid), public.set_demo_article(uuid,boolean,uuid), public.addon_overview(), public.ai_spend_this_month() to authenticated;
