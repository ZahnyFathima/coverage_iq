-- What the screens, emails and jobs need on top of the money functions.
create unique index one_pending_auto_topup on topups (client_id) where is_auto and status = 'pending';

-- Plain ledger with a running total balance (holds move credit to Reserved, so they don't change the total).
create or replace function public.transactions(p_client_id uuid) returns table (id uuid, seq bigint, type text, amount_fils bigint, balance_fils bigint, breakdown jsonb, reason text, created_at timestamptz,
  placement_id uuid, publication_id uuid, publication text, publication_ar text, topup_id uuid, package text, invoice_number text, credit_note text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.need_client(p_client_id);
  return query select e.id, e.seq, e.type, e.amount_fils,
      (sum(case when e.type in ('hold','hold_release') then 0 else e.amount_fils end) over (order by e.seq))::bigint,
      e.breakdown, e.reason, e.created_at, e.placement_id, p.publication_id, pub.name, pub.name_ar, e.topup_id, t.package, t.invoice_number, cn.number
    from public.ledger_entries e left join public.placements p on p.id = e.placement_id left join public.publications pub on pub.id = p.publication_id
      left join public.topups t on t.id = e.topup_id left join public.credit_notes cn on cn.topup_id = e.topup_id
    where e.client_id = p_client_id order by e.seq desc;
end $$;

-- Hands a batch of due emails to one worker. A crashed worker's batch is retried after 10 minutes, five times at most.
create or replace function public.claim_emails(p_limit int default 100) returns table (id uuid, user_id uuid, email text, locale text, digits text, kind text, title text, body text, title_ar text, body_ar text, data jsonb, digest boolean)
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_service() then perform app.fail('forbidden'); end if;
  return query with due as (
      select n.id, n.send_after > n.created_at + interval '1 minute' and n.attempts = 0 as digest from public.notifications n
      where n.channel = 'email' and n.sent_at is null and n.superseded_at is null and n.attempts < 5 and n.send_after <= app.now()
      order by n.created_at limit p_limit for update skip locked),
    claimed as (update public.notifications n set attempts = n.attempts + 1, send_after = app.now() + interval '10 minutes' from due where n.id = due.id returning n.*, due.digest)
  select c.id, c.user_id, p.email, p.locale, p.digits, c.kind, c.title, c.body, c.title_ar, c.body_ar, c.data, c.digest from claimed c join public.profiles p on p.id = c.user_id order by c.created_at;
end $$;

create or replace function public.update_coverage(p_placement_id uuid, p_live_url text, p_screenshot_url text, p_reach bigint, p_actor uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare old public.placements; n public.placements;
begin
  perform app.need_admin();
  if coalesce(p_live_url,'') !~* '^https?://[^[:space:]]+\.[^[:space:]]+' then perform app.fail('live_url_required'); end if;
  if p_reach < 0 then perform app.fail('invalid_amount'); end if;
  select * into old from public.placements where id = p_placement_id and status = 'live' for update;
  if not found then perform app.fail('wrong_status'); end if;
  update public.placements set live_url = trim(p_live_url), screenshot_url = coalesce(nullif(p_screenshot_url,''), screenshot_url), reach_estimate = p_reach where id = old.id returning * into n;
  perform app.audit(app.actor(p_actor), 'placement.coverage', 'placement', n.id::text, n.client_id, to_jsonb(old), to_jsonb(n));
end $$;

create or replace function public.set_account_lead(p_client_id uuid, p_lead uuid) returns void language plpgsql security definer set search_path = '' as $$
declare old uuid;
begin
  perform app.need_admin();
  if p_lead is not null and not exists (select 1 from public.profiles where id = p_lead and role in ('admin','owner')) then perform app.fail('not_found'); end if;
  select account_lead_id into old from public.clients where id = p_client_id for update;
  update public.clients set account_lead_id = p_lead where id = p_client_id;
  perform app.audit(app.actor(null), 'client.account_lead', 'client', p_client_id::text, p_client_id, jsonb_build_object('account_lead_id', old), jsonb_build_object('account_lead_id', p_lead));
end $$;

-- A client sees only their account lead's name, never the rest of the staff profile.
create or replace function public.account_lead(p_client_id uuid) returns text language plpgsql stable security definer set search_path = '' as $$
begin perform app.need_client(p_client_id);
  return (select p.full_name from public.clients c join public.profiles p on p.id = c.account_lead_id where c.id = p_client_id); end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on function public_rules() to anon;
grant execute on all functions in schema public to service_role;
grant execute on function transactions(uuid), update_coverage(uuid,text,text,bigint,uuid), set_account_lead(uuid,uuid), account_lead(uuid) to authenticated;
