-- Assistant: clearing a conversation hides it but keeps its messages, so the hourly limit and cost totals can't be reset.
-- Staff have an assistant too, and they don't belong to a client.
alter table assistant_conversations add cleared_at timestamptz, alter column client_id drop not null;

-- Which credit paid for one ledger entry. Read-only, and only for entries the caller may already see.
create function public.entry_lots(p_entry_id uuid) returns table (source text, expires_at timestamptz, amount_fils bigint) language plpgsql stable security definer set search_path = '' as $$
declare c uuid;
begin
  select e.client_id into c from public.ledger_entries e where e.id = p_entry_id;
  if c is null then return; end if;
  perform app.need_client(c);
  return query select l.source_kind::text, l.expires_at, sum(abs(m.amount_fils))::bigint from public.lot_movements m join public.credit_lots l on l.id = m.lot_id where m.entry_id = p_entry_id group by 1, 2 order by 2, 1;
end $$;
revoke execute on function public.entry_lots(uuid) from public, anon;
grant execute on function public.entry_lots(uuid) to authenticated, service_role;
