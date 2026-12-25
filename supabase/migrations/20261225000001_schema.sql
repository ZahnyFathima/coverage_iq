-- Coverage IQ Media Wallet: schema.
-- Money is always bigint fils (1 AED = 100 fils). Rates are integer basis points.
create schema if not exists app;

-- The business clock. Only a direct database session (seed, tests) may override it;
-- API traffic always connects as "authenticator", so it always gets the real time.
create or replace function app.now() returns timestamptz language plpgsql stable set search_path = '' as $$
declare v text;
begin
  if session_user in ('postgres', 'supabase_admin') then
    v := nullif(current_setting('app.now', true), '');
    if v is not null then return v::timestamptz; end if;
  end if;
  return pg_catalog.now();
end $$;

create table clients (
  id uuid primary key default gen_random_uuid(),
  brand_name text not null check (length(trim(brand_name)) between 1 and 120),
  brand_name_ar text,
  sector text not null,
  market text[] not null default '{UAE}',
  logo_url text,
  trn text check (trn is null or trn ~ '^[0-9]{15}$'),
  billing_address text,
  tier text not null default 'member' check (tier in ('member','silver','gold','platinum')),
  tier_progress_fils bigint not null default 0,
  account_lead_id uuid,
  stripe_customer_id text,
  auto_topup_enabled boolean not null default false,
  auto_topup_threshold_fils bigint not null default 300000 check (auto_topup_threshold_fils >= 0),
  auto_topup_amount_fils bigint not null default 1000000 check (auto_topup_amount_fils > 0),
  auto_topup_payment_method text,
  auto_topup_card_label text,
  created_at timestamptz not null default app.now(),
  updated_at timestamptz not null default app.now()
);

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  email text,
  full_name text,
  role text not null default 'client' check (role in ('client','admin','owner')),
  client_id uuid references clients on delete set null,
  locale text not null default 'en' check (locale in ('en','ar')),
  digits text not null default 'latin' check (digits in ('latin','arabic')),
  created_at timestamptz not null default app.now(),
  updated_at timestamptz not null default app.now()
);
create index on profiles (client_id);
alter table clients add foreign key (account_lead_id) references profiles on delete set null;

create table invites (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients on delete cascade,
  email text not null,
  invited_by uuid references profiles on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default app.now(),
  unique (client_id, email)
);

create table rules (
  version int primary key generated always as identity,
  data jsonb not null,
  note text,
  created_by uuid references profiles on delete set null,
  created_at timestamptz not null default app.now(),
  is_current boolean not null default false
);
create unique index one_current_rules on rules (is_current) where is_current;

create table promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code = upper(code) and code ~ '^[A-Z0-9_-]{3,30}$'),
  kind text not null check (kind in ('placement_pct','topup_bonus_pct')),
  value_bp int not null check (value_bp between 1 and 10000),
  starts_at timestamptz not null default app.now(),
  ends_at timestamptz,
  max_uses int check (max_uses > 0),
  uses int not null default 0 check (uses >= 0),
  allowed_tiers text[] not null default '{}',      -- empty = every tier
  allowed_pub_tiers text[] not null default '{}',  -- empty = every publication tier
  allowed_packages text[] not null default '{}',   -- empty = every package (top-up codes)
  active boolean not null default true,
  created_at timestamptz not null default app.now(),
  updated_at timestamptz not null default app.now()
);

create table offers (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  title_ar text not null,
  pub_tier text check (pub_tier in ('tier1','business','digital')),  -- null = any
  language text check (language in ('en','ar')),                     -- null = any
  value_bp int not null check (value_bp between 1 and 10000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  active boolean not null default true,
  created_at timestamptz not null default app.now(),
  updated_at timestamptz not null default app.now(),
  check (ends_at > starts_at)
);

create table topups (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients,
  package text not null check (package in ('starter','growth','scale','custom')),
  amount_fils bigint not null check (amount_fils > 0),
  vat_fils bigint not null check (vat_fils >= 0),
  bonus_fils bigint not null check (bonus_fils >= 0),
  bonus_rate_bp int not null check (bonus_rate_bp >= 0),
  promo_code_id uuid references promo_codes,
  stripe_session_id text unique,
  stripe_payment_intent text,
  status text not null default 'pending' check (status in ('pending','paid','failed','refunded')),
  is_auto boolean not null default false,
  invoice_number text unique,
  rules_version int not null references rules,
  created_by uuid references profiles on delete set null,
  paid_at timestamptz,
  refunded_at timestamptz,
  refund_cash_fils bigint,
  refund_vat_fils bigint,
  stripe_refund_id text,
  created_at timestamptz not null default app.now(),
  updated_at timestamptz not null default app.now()
);
create index on topups (client_id, created_at desc);

create table credit_notes (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  topup_id uuid not null unique references topups,
  client_id uuid not null references clients,
  amount_fils bigint not null check (amount_fils >= 0),
  vat_fils bigint not null check (vat_fils >= 0),
  clawback_fils bigint not null default 0,
  bonus_used_fils bigint not null default 0,
  reason text not null,
  created_at timestamptz not null default app.now()
);

create table credit_lots (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  client_id uuid not null references clients,
  topup_id uuid references topups,
  kind text not null check (kind in ('paid','bonus','grace','adjustment')),
  source_kind text not null check (source_kind in ('paid','bonus','adjustment')), -- what it was before any grace period
  source_at timestamptz not null,       -- drives "oldest top-up first"
  original_fils bigint not null check (original_fils > 0),
  remaining_fils bigint not null check (remaining_fils >= 0),
  expires_at timestamptz not null,
  created_at timestamptz not null default app.now(),
  updated_at timestamptz not null default app.now()
);
create index on credit_lots (client_id, source_at) where remaining_fils > 0;

create table publications (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  name_ar text not null,
  tier text not null check (tier in ('tier1','business','digital')),
  sectors text[] not null default '{}',
  markets text[] not null default '{}',
  languages text[] not null default '{}',
  list_price_fils bigint not null check (list_price_fils > 0),
  turnaround_days_min int not null check (turnaround_days_min > 0),
  turnaround_days_max int not null,
  audience_monthly bigint,
  audience_note text,
  logo_url text,
  active boolean not null default true,
  created_at timestamptz not null default app.now(),
  updated_at timestamptz not null default app.now(),
  check (turnaround_days_max >= turnaround_days_min)
);

create table vouchers (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients,
  kind text not null check (kind in ('digital_feature','tier1_placement')),
  max_list_fils bigint,                 -- null = no ceiling
  granted_by_tier text not null,
  grant_key text not null,              -- one grant per tier (per quarter for Platinum), ever
  status text not null default 'available' check (status in ('available','used','revoked')),
  used_on_placement_id uuid,
  expires_at timestamptz,
  created_at timestamptz not null default app.now(),
  updated_at timestamptz not null default app.now(),
  unique (client_id, grant_key)
);

create table placements (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients,
  publication_id uuid not null references publications,
  status text not null check (status in ('awaiting_funds','requested','pitching','secured','live','cancelled','declined')),
  list_price_fils bigint not null check (list_price_fils > 0),
  discount_breakdown jsonb not null default '{}',
  applied_discount_bp int not null default 0,
  discount_fils bigint not null default 0,
  cost_reduction_fils bigint not null default 0,  -- admin lowered the final cost
  charged_fils bigint not null check (charged_fils >= 0),
  promo_code_id uuid references promo_codes,
  voucher_id uuid references vouchers,
  brief text not null default '',
  live_url text,
  screenshot_url text,
  reach_estimate bigint,
  requested_by uuid references profiles on delete set null,
  requested_at timestamptz,
  pitching_at timestamptz,
  secured_at timestamptz,
  live_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text,
  refunded boolean not null default false,
  cancellation_requested_at timestamptz,
  cancellation_request_reason text,
  funds_notified_at timestamptz,
  rules_version int not null references rules,
  idempotency_key text unique,
  created_at timestamptz not null default app.now(),
  updated_at timestamptz not null default app.now()
);
create index on placements (client_id, status);
alter table vouchers add foreign key (used_on_placement_id) references placements;

create table holds (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients,
  placement_id uuid not null unique references placements,
  amount_fils bigint not null check (amount_fils >= 0),
  status text not null default 'active' check (status in ('active','converted','released')),
  created_at timestamptz not null default app.now(),
  updated_at timestamptz not null default app.now()
);
create index on holds (client_id) where status = 'active';

create table ledger_entries (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  client_id uuid not null references clients,
  type text not null check (type in ('topup_paid','topup_bonus','hold','hold_release','deduction','refund',
    'adjustment_credit','adjustment_debit','bonus_clawback','expiry','perk','topup_refund')),
  amount_fils bigint not null,
  lot_id uuid references credit_lots,
  placement_id uuid references placements,
  topup_id uuid references topups,
  reverses_entry_id uuid references ledger_entries,
  breakdown jsonb not null default '{}',
  reason text,
  actor_id uuid,
  idempotency_key text unique,
  created_at timestamptz not null default app.now(),
  constraint ledger_sign check (case
    when type in ('topup_paid','topup_bonus','refund','adjustment_credit','hold_release') then amount_fils > 0
    when type = 'perk' then amount_fils = 0
    else amount_fils < 0 end)
);
create index on ledger_entries (client_id, seq desc);
create index on ledger_entries (placement_id);

-- Which lots each ledger entry touched. sum(amount) per lot always equals its remaining credit.
create table lot_movements (
  id bigint primary key generated always as identity,
  entry_id uuid not null references ledger_entries,
  lot_id uuid not null references credit_lots,
  amount_fils bigint not null check (amount_fils <> 0),
  created_at timestamptz not null default app.now()
);
create index on lot_movements (lot_id);
create index on lot_movements (entry_id);

create or replace function app.block_change() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'append_only' using detail = tg_table_name || ' rows can never be changed or deleted'; end $$;
create trigger ledger_append_only before update or delete on ledger_entries for each row execute function app.block_change();
create trigger ledger_no_truncate before truncate on ledger_entries for each statement execute function app.block_change();
create trigger movements_append_only before update or delete on lot_movements for each row execute function app.block_change();
create trigger movements_no_truncate before truncate on lot_movements for each statement execute function app.block_change();

create table notifications (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients,
  user_id uuid not null references profiles on delete cascade,
  kind text not null,
  title text not null,
  body text not null,
  title_ar text not null,
  body_ar text not null,
  data jsonb not null default '{}',
  channel text not null check (channel in ('in_app','email')),
  read_at timestamptz,
  superseded_at timestamptz,            -- a nudge whose condition is no longer true
  send_after timestamptz,               -- email only
  sent_at timestamptz,
  attempts int not null default 0,
  last_error text,
  dedupe_key text not null unique,
  created_at timestamptz not null default app.now()
);
create index on notifications (user_id, channel, created_at desc);
create index on notifications (send_after) where channel = 'email' and sent_at is null;

create table notification_prefs (
  user_id uuid not null references profiles on delete cascade,
  kind text not null,
  in_app boolean not null default true,
  email boolean not null default true,
  frequency text not null default 'instant' check (frequency in ('instant','daily','weekly')),
  created_at timestamptz not null default app.now(),
  updated_at timestamptz not null default app.now(),
  primary key (user_id, kind)
);

create table shortlist (
  client_id uuid not null references clients on delete cascade,
  publication_id uuid not null references publications on delete cascade,
  notified_at timestamptz,
  created_at timestamptz not null default app.now(),
  primary key (client_id, publication_id)
);

create table audit_log (
  id bigint primary key generated always as identity,
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  client_id uuid,
  before jsonb,
  after jsonb,
  reason text,
  created_at timestamptz not null default app.now()
);
create trigger audit_append_only before update or delete on audit_log for each row execute function app.block_change();

create table invoice_counter (
  series text not null,
  year int not null,
  next int not null default 1,
  created_at timestamptz not null default app.now(),
  primary key (series, year)
);

create table stripe_events (
  id text primary key,
  type text not null,
  created_at timestamptz not null default app.now()
);

create or replace function app.touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := app.now(); return new; end $$;
do $$ declare t text; begin
  foreach t in array array['clients','profiles','promo_codes','offers','topups','credit_lots','publications','vouchers','placements','holds','notification_prefs'] loop
    execute format('create trigger touch before update on %I for each row execute function app.touch()', t);
  end loop;
end $$;

-- Every new login gets a client profile. Role is never read from user-supplied metadata.
create or replace function app.on_user_created() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name, locale)
  values (new.id, new.email, left(new.raw_user_meta_data->>'full_name', 120),
          case when new.raw_user_meta_data->>'locale' = 'ar' then 'ar' else 'en' end);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function app.on_user_created();
create or replace function app.on_user_email_changed() returns trigger language plpgsql security definer set search_path = '' as $$
begin update public.profiles set email = new.email where id = new.id; return new; end $$;
create trigger on_auth_user_email after update of email on auth.users for each row execute function app.on_user_email_changed();

-- Rules version 1: the defaults from the rulebook.
insert into rules (is_current, note, data) values (true, 'Launch defaults', $json${
  "packages": [
    {"key":"starter","name":"Starter","name_ar":"البداية","amount_fils":1000000,"bonus_bp":500},
    {"key":"growth","name":"Growth","name_ar":"النمو","amount_fils":2500000,"bonus_bp":1000},
    {"key":"scale","name":"Scale","name_ar":"التوسع","amount_fils":5000000,"bonus_bp":1500}
  ],
  "custom_min_fils": 200000,
  "custom_bands": [
    {"min_fils":1000000,"bonus_bp":500},{"min_fils":2500000,"bonus_bp":1000},{"min_fils":5000000,"bonus_bp":1500}
  ],
  "vat_bp": 500,
  "deduction_cap_bp": 1000,
  "volume": {"bp":500,"trigger_count":3},
  "tiers": [
    {"key":"silver","threshold_fils":1500000,"discount_bp":0,"digital_vouchers":1,"digital_voucher_max_fils":200000,"tier1_quarterly":0,"priority":false,"account_lead":false,
     "unlock":"a free digital feature placement","unlock_ar":"تغطية رقمية مجانية",
     "summary":"You've unlocked a free digital feature placement","summary_ar":"لقد حصلت على تغطية رقمية مجانية"},
    {"key":"gold","threshold_fils":4000000,"discount_bp":300,"digital_vouchers":1,"digital_voucher_max_fils":200000,"tier1_quarterly":0,"priority":true,"account_lead":false,
     "unlock":"3% off every placement and another free digital feature","unlock_ar":"خصم 3% على كل تغطية وتغطية رقمية مجانية إضافية",
     "summary":"You now get 3% off every placement, priority pitching and another free digital feature","summary_ar":"تحصل الآن على خصم 3% على كل تغطية وأولوية في العرض على الناشرين وتغطية رقمية مجانية إضافية"},
    {"key":"platinum","threshold_fils":10000000,"discount_bp":500,"digital_vouchers":0,"digital_voucher_max_fils":200000,"tier1_quarterly":1,"priority":true,"account_lead":true,
     "unlock":"5% off every placement and a free tier-1 placement each quarter","unlock_ar":"خصم 5% على كل تغطية وتغطية مجانية من الفئة الأولى كل ربع سنة",
     "summary":"You now get 5% off every placement, a dedicated account lead and a free tier-1 placement each quarter","summary_ar":"تحصل الآن على خصم 5% على كل تغطية ومدير حساب مخصص وتغطية مجانية من الفئة الأولى كل ربع سنة"}
  ],
  "expiry": {"months":12,"grace_days":30,"warning_days":[60,30,7]},
  "topup_refund_days": 14,
  "margin_ceiling_bp": 2500,
  "low_balance_fils": 300000,
  "tier_almost": {"within_fils":300000,"within_bp":1500},
  "promo_expiring_hours": 48,
  "nudges": {
    "placement_live": {"enabled":true,"title":"Your story is live","body":"Your story is live in {publication}. AED {charged} deducted.","title_ar":"تغطيتك منشورة الآن","body_ar":"نُشرت تغطيتك في {publication}. تم خصم {charged} د.إ."},
    "placement_status": {"enabled":true,"title":"Placement update","body":"{publication} is now {status}.","title_ar":"تحديث على التغطية","body_ar":"حالة {publication} الآن: {status}."},
    "placement_declined": {"enabled":true,"title":"{publication} passed on this story","body":"{publication} declined this one, so AED {charged} is available again. {alternatives}","title_ar":"اعتذر {publication} عن النشر","body_ar":"اعتذر {publication} عن هذه القصة، وعاد مبلغ {charged} د.إ إلى رصيدك المتاح. {alternatives}"},
    "cancellation_rejected": {"enabled":true,"title":"Cancellation not approved","body":"We couldn't cancel {publication}. Reason: {reason}","title_ar":"لم تتم الموافقة على الإلغاء","body_ar":"تعذر إلغاء {publication}. السبب: {reason}"},
    "topup_success": {"enabled":true,"title":"Credit added","body":"AED {credit} added to your wallet, including AED {bonus} bonus.","title_ar":"تمت إضافة الرصيد","body_ar":"أُضيف {credit} د.إ إلى محفظتك، منها {bonus} د.إ مكافأة."},
    "topup_refunded": {"enabled":true,"title":"Top-up refunded","body":"AED {amount} is on its way back to your card, including VAT.","title_ar":"تم استرداد عملية الشحن","body_ar":"سيعود مبلغ {amount} د.إ إلى بطاقتك شاملاً ضريبة القيمة المضافة."},
    "refund_issued": {"enabled":true,"title":"Credit returned","body":"AED {amount} returned to your wallet. Reason: {reason}.","title_ar":"تمت إعادة الرصيد","body_ar":"عاد مبلغ {amount} د.إ إلى محفظتك. السبب: {reason}."},
    "adjustment": {"enabled":true,"title":"Balance adjusted","body":"AED {amount} was {direction} your wallet. Reason: {reason}.","title_ar":"تعديل على الرصيد","body_ar":"{direction} مبلغ {amount} د.إ. السبب: {reason}."},
    "tier_almost": {"enabled":true,"title":"Almost {tier}","body":"Spend another AED {to_go} to unlock {perk}.","title_ar":"اقتربت من الفئة {tier}","body_ar":"أنفق {to_go} د.إ إضافية للحصول على {perk}."},
    "tier_reached": {"enabled":true,"title":"You reached {tier}","body":"Welcome to {tier}. {perk_summary}.","title_ar":"وصلت إلى الفئة {tier}","body_ar":"أهلاً بك في الفئة {tier}. {perk_summary}."},
    "tier_lost": {"enabled":true,"title":"Your tier changed","body":"Your tier changed to {tier} after a refund.","title_ar":"تغيرت فئتك","body_ar":"تغيرت فئتك إلى {tier} بعد عملية استرداد."},
    "low_balance": {"enabled":true,"title":"Your balance is running low","body":"Your available balance is AED {available}. Top up to keep your next placement moving.","title_ar":"رصيدك منخفض","body_ar":"رصيدك المتاح {available} د.إ. اشحن محفظتك لتستمر تغطيتك القادمة."},
    "awaiting_funds": {"enabled":true,"title":"{publication} is waiting for credit","body":"You need AED {shortfall} more to book {publication}. Top up and we'll get started.","title_ar":"{publication} بانتظار الرصيد","body_ar":"تحتاج إلى {shortfall} د.إ إضافية لحجز {publication}. اشحن محفظتك وسنبدأ العمل."},
    "promo_expiring": {"enabled":true,"title":"Ending soon","body":"{offer} ends in {time_left}.","title_ar":"ينتهي قريباً","body_ar":"ينتهي {offer} خلال {time_left}."},
    "credit_expiring": {"enabled":true,"title":"Credit expiring soon","body":"AED {amount} of credit expires on {date}.","title_ar":"رصيد على وشك الانتهاء","body_ar":"ينتهي رصيد بقيمة {amount} د.إ في {date}."},
    "funds_now_cover": {"enabled":true,"title":"Within reach","body":"You can now book {publication}.","title_ar":"أصبح بمتناولك","body_ar":"يمكنك الآن حجز {publication}."}
  }
}$json$);
