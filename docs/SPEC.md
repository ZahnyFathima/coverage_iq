# Coverage IQ — Media Wallet

> A prepaid credit wallet for PR. Clients load AED, Coverage IQ secures coverage, and credit is deducted the moment a story goes live. Bonuses, tiers and well-timed nudges reward clients for committing more budget up front.

This document is the full build specification for the Coverage IQ Media Wallet (Option B of the Founding Product Intern take-home). It is written to be built from, top to bottom, and to be handed to another developer afterwards. Every number, rule and screen below is intentional. If something here conflicts with a convenience shortcut, this document wins.

---

## Contents

1. [What we are building and why](#1-what-we-are-building-and-why)
2. [Definition of done](#2-definition-of-done)
3. [Stack](#3-stack)
4. [Money: the non-negotiables](#4-money-the-non-negotiables)
5. [Business rules (the rulebook)](#5-business-rules-the-rulebook)
6. [Data model](#6-data-model)
7. [Client app — screen by screen](#7-client-app--screen-by-screen)
8. [Admin app — screen by screen](#8-admin-app--screen-by-screen)
9. [Notifications and nudges](#9-notifications-and-nudges)
10. [Payments, invoices and VAT](#10-payments-invoices-and-vat)
11. [Auth, roles and security](#11-auth-roles-and-security)
12. [Visual direction](#12-visual-direction)
13. [Bilingual support (English / Arabic)](#13-bilingual-support-english--arabic)
14. [Seed data](#14-seed-data)
15. [The four acceptance scenarios, with exact numbers](#15-the-four-acceptance-scenarios-with-exact-numbers)
16. [Testing](#16-testing)
17. [Build order](#17-build-order)
18. [Error states, empty states, edge cases](#18-error-states-empty-states-edge-cases)
19. [Deployment and environment](#19-deployment-and-environment)
20. [Handover README and submission artefacts](#20-handover-readme-and-submission-artefacts)
21. [Assumptions log](#21-assumptions-log)

---

## 1. What we are building and why

Coverage IQ helps brands earn media coverage. Today the service is manual: a client agrees a retainer or per-placement price, the team pitches and secures coverage, then sends a report and an invoice. Cash arrives late, clients have no live view of what they are getting, and there is nothing pulling them to spend more.

The Media Wallet turns that into a product:

- **Clients** sign up, choose a package, top up by card, browse a rate card of UAE and GCC publications, request placements, watch each one move from *requested* to *live*, and see credit deducted with the discount shown on every line. Rewards tiers and nudges make loading more credit the obvious move.
- **The Coverage IQ team** sees every client's balance and tier, logs placements, handles cancellations and refunds with an audit trail, edits the rate card, and changes bonus, discount, tier and nudge rules without touching code. An overview shows what has been loaded, what has been used, what we still owe in services, and what discounts have cost us.

The two hard parts are **correctness** (balances, discounts and refunds right to the fils, every time) and **margin** (generous enough to motivate, never so generous it hurts the business). Everything in this document is arranged around those two.

The user is a marketing manager at a mid-sized UAE brand, working mostly on a laptop but checking status on their phone. They are not finance people. Every amount must explain itself.

---

## 2. Definition of done

The product is finished only when **all** of these are true:

- [ ] Deployed on a public URL, live and stable.
- [ ] Clients can sign up, log in, log out, reset their password, and see **only their own data** (enforced in the database, not just the UI).
- [ ] Every core flow works end to end. No dead buttons, no placeholder screens, no "coming soon", no lorem ipsum.
- [ ] All data lives in a real Postgres database and survives refreshes, new sessions and new devices.
- [ ] Works on desktop and mobile (tested at 375px, 768px, 1280px, 1440px).
- [ ] Every screen has a designed empty state and a clear, human error message. No blank screens, no raw stack traces, no `undefined`, no `NaN`.
- [ ] Looks professional enough to carry the Coverage IQ name in front of a paying client.
- [ ] All four acceptance scenarios in [section 15](#15-the-four-acceptance-scenarios-with-exact-numbers) pass, both in automated tests and by hand on the live site.
- [ ] Every business rule in [section 5](#5-business-rules-the-rulebook) is implemented exactly as written.
- [ ] A handover `README.md` exists for the next developer (see [section 20](#20-handover-readme-and-submission-artefacts)).
- [ ] A test client login and a test admin login exist and are documented.

---

## 3. Stack

| Concern | Choice | Notes |
|---|---|---|
| Framework | **Next.js 15 (App Router) + TypeScript (strict)** | Server Components by default; Server Actions for mutations. |
| Styling | **Tailwind CSS v4** + **shadcn/ui** primitives | Restyled heavily to match [section 12](#12-visual-direction). |
| Database + auth | **Supabase** (Postgres, Auth, Row Level Security) | All money operations run as Postgres functions (RPC) inside transactions. |
| Payments | **Stripe Checkout, test mode** + webhook | Test card `4242 4242 4242 4242`, any future date, any CVC. |
| Email | **Resend** | Transactional email for auth, notifications, receipts. |
| PDFs | **@react-pdf/renderer** | Tax invoices and monthly statements. |
| Charts | **Recharts** | Spend over time, credit used vs loaded. |
| i18n | **next-intl** | English and Arabic, full RTL. |
| Validation | **Zod** | Every Server Action validates input. |
| Tests | **Vitest** (unit + DB integration), **Playwright** (key flows) | |
| Hosting | **Vercel** | Plus **Vercel Cron** for expiry and nudge jobs. |
| Dates | **date-fns** + `date-fns-tz` | All business dates in `Asia/Dubai`. |

Folder layout:

```
/app
  /(marketing)          landing + pricing (public)
  /(auth)               sign-in, sign-up, reset, update-password
  /(client)             wallet, top-up, rate-card, placements, transactions, rewards, notifications, settings
  /(admin)/admin        overview, clients, placements, refunds, rate-card, rules, audit-log
  /api/stripe/webhook
  /api/cron/expire-credit
  /api/cron/nudges
/components             ui primitives + composed widgets
/lib
  /money                fils helpers, formatting, discount maths (pure, fully tested)
  /rules                rules loading + validation (incl. margin guardrail)
  /ledger               typed wrappers around Postgres RPC functions
  /notifications        templating + dispatch (in-app + email)
  /i18n
/supabase
  /migrations           schema, RLS policies, RPC functions
  seed.sql | seed.ts
/tests
  /unit /integration /e2e
/docs
  SPEC.md               this document, once the handover README replaces it
  BUSINESS_RULES.md
```

---

## 4. Money: the non-negotiables

These rules exist so that no balance is ever wrong.

1. **Store money as integer fils** (`bigint`). 1 AED = 100 fils. Never use floats for money, anywhere: not in the database, not in TypeScript, not in a chart tooltip. Convert to AED only at display time.
2. **The ledger is the source of truth.** Every movement of credit is an immutable row in `ledger_entries`. Balances are *derived*; they are never edited directly. A cached balance is allowed for speed, but a nightly check (and a test) asserts it equals the ledger sum.
3. **Ledger rows are append-only.** No `UPDATE`, no `DELETE` on `ledger_entries`. Corrections are new rows that reference the row they correct.
4. **Every money operation is one Postgres transaction**, run as a `SECURITY DEFINER` RPC function that takes a row lock on the client's wallet (`SELECT ... FOR UPDATE`). Two concurrent requests can never spend the same dirham twice.
5. **Idempotency.** Stripe webhooks and every mutating RPC accept an idempotency key. Replaying an event must not double-credit.
6. **Rounding.** Discounts are calculated in fils and the **charged amount is rounded down to the nearest fils** (in the client's favour). VAT is rounded half-up to the nearest fils. Rounding happens once, at the final step, never in intermediate steps.
7. **Formatting.** Display as `AED 27,500.00` in English and `٢٧٬٥٠٠٫٠٠ د.إ` in Arabic (or Latin digits if the user prefers; see [section 13](#13-bilingual-support-english--arabic)). Ledger and transaction tables use tabular numerals so columns line up.
8. **Balances are never negative.** A database `CHECK` constraint enforces this on credit lots. There is no overdraft.

The three numbers a client always sees:

| Name | Meaning |
|---|---|
| **Total balance** | All unexpired credit the client holds (paid + bonus), including credit on hold. |
| **Reserved** | Credit held against placements that are requested, pitching or secured but not yet live. |
| **Available** | Total − Reserved. The only number that can be spent on a new request. |

---

## 5. Business rules (the rulebook)

All values below are **defaults**, stored in the `rules` table and editable from the admin Rules Manager ([section 8.6](#86-rules-manager)). The product must follow whatever the current rules say. Every rule change is versioned and written to the audit log. Placements and top-ups record the rules version they were priced under, so history never changes retroactively.

### 5.1 Packages and bonus credit

| Package | Pay (excl. VAT) | Bonus | Credit received |
|---|---|---|---|
| Starter | AED 10,000 | 5% → AED 500 | AED 10,500 |
| Growth | AED 25,000 | 10% → AED 2,500 | AED 27,500 |
| Scale | AED 50,000 | 15% → AED 7,500 | AED 57,500 |
| Custom | any amount ≥ AED 2,000 | follows the same bands: ≥ 10,000 → 5%, ≥ 25,000 → 10%, ≥ 50,000 → 15%, otherwise 0% | |

- VAT at 5% is added on top of the amount paid (Growth: client pays AED 26,250.00).
- The bonus is shown before payment ("You'll receive AED 27,500 in credit").
- Package cards show the effective saving ("10% extra credit").

### 5.2 Credit lots and the order credit is spent

Every top-up creates up to **two credit lots**: a *paid* lot and a *bonus* lot. Each lot has an original amount, a remaining amount and an expiry date.

**Consumption order:** oldest top-up first. Within one top-up, **bonus credit is used before paid credit.** This is the client-friendly choice: bonus is the credit most likely to expire unnoticed, so we use it first. It also makes top-up refunds simple (see 5.6).

### 5.3 Credit expiry

- **All credit expires 12 months after the top-up that created it** (end of day, Asia/Dubai).
- **Credit on hold never expires while it is reserved.** If a reserved amount is released after its lot's expiry date, it returns with a 30-day grace expiry.
- Refunded credit returns to its original lots with their original expiry. If that expiry has already passed, it returns with a 30-day grace expiry.
- Warnings go out at **60, 30 and 7 days** before any lot expires (in-app + email), stating the exact amount and date.
- A daily cron job (`/api/cron/expire-credit`, 00:05 Asia/Dubai) writes an `expiry` ledger entry for each lapsed lot. Expired credit appears in the admin overview as *breakage*.

### 5.4 Placement pricing and discounts

Each publication has a **list price**. When a client requests a placement, the price is calculated once and **locked**:

```
charged = floor_to_fils( list_price × (1 − applied_discount) )
applied_discount = min( tier_discount + volume_discount + promo_discount + offer_discount , deduction_cap )
```

| Discount | Default | When it applies |
|---|---|---|
| Tier discount | Silver 0%, Gold 3%, Platinum 5% | Based on the client's tier at request time. |
| Volume discount | 5% | On the **3rd and every later** placement requested in the same calendar month (Asia/Dubai). Cancelled or declined placements do not count. |
| Promo code | set per code (e.g. 5%) | One code per placement. Codes can be limited by tier, publication tier, expiry date and total uses. |
| Limited-time offer | set per offer (e.g. 5% off digital) | Active between a start and end time; shown with a live countdown. |
| **Deduction cap** | **10%** | Discounts stack additively, then are capped. |

Discounts are **additive, then capped** (not compounded). The full breakdown is stored on the placement and shown on every deduction line, e.g.:

> **Lovin Dubai — Digital feature**
> List AED 1,800.00 · Volume −5% (AED 90.00) · **Charged AED 1,710.00**

If the cap clipped the total, the line says so: `Discounts 13% → capped at 10%`.

### 5.5 Reservation, deduction and placement status

```
requested ──► pitching ──► secured ──► live
    │            │            │
    └──► cancelled / declined (hold released in full)
```

| Event | Credit effect | Who can do it |
|---|---|---|
| **Request** | `charged` amount moves from Available to **Reserved** (a `hold` entry). | Client (or admin on the client's behalf). |
| **Pitching / Secured** | No change; stays reserved. | Admin. |
| **Live** | Hold converts into a **deduction**. Lots are consumed per 5.2. A live link is required. | Admin. |
| **Declined by publication** | Hold released in full. Client notified with alternatives. | Admin. |
| **Cancelled before live** | Hold released in full. | Client while *requested*; admin at any stage. |
| **Cancelled after live** (refund) | Full refund of the charged amount back to the original lots (see 5.3). | Admin only, with a required reason. |

- The client may cancel freely while a placement is **requested**. Once **pitching** has started, the client can only submit a *cancellation request*, which an admin approves or rejects.
- After request, an admin may **lower** the final cost (the difference is released), but may **not raise** it. A higher price requires cancelling and re-requesting, so the client always approves the price they pay.

### 5.6 Refunds and what gets clawed back

**Placement refund** (a live placement is cancelled):
- The charged amount is returned to the lots it came from.
- **Tier progress goes back down** by that amount (tier progress counts net live spend).
- Any discounts on the refunded placement no longer count toward "discounts given".

**Top-up refund** (client wants money back; admin action; within 14 days of the top-up and only if no credit from that top-up has gone to a live placement):
- **Unspent bonus credit from that top-up is clawed back in full.**
- If any of that top-up's bonus was already used, its value is deducted from the cash refund.
- Paid credit is refunded to the card (in test mode, mark it as refunded in Stripe), and a **VAT credit note** is issued.
- Tier progress is unaffected (top-ups don't count toward tiers; only live spend does).

### 5.7 Rewards tiers

Tier progress = **cumulative net spend on live placements** (charged amounts, minus refunds), all-time.

| Tier | Threshold | Perks |
|---|---|---|
| Member | AED 0 | Standard rate card |
| **Silver** | AED 15,000 | 1 free digital feature placement (voucher, up to AED 2,000 list value) |
| **Gold** | AED 40,000 | 3% tier discount · priority pitching · 1 free digital feature voucher |
| **Platinum** | AED 100,000 | 5% tier discount · priority pitching · dedicated account lead · 1 free tier-1 placement voucher per quarter |

- Tier is **recalculated immediately** after every deduction or refund.
- If a refund drops a client below a threshold, the tier drops. **Vouchers already used stay used. Unused vouchers from the lost tier are revoked.**
- A voucher pays for a placement in full (charged AED 0). It is recorded in the ledger as a zero-amount `perk` entry with its list value, and reported separately in the admin overview as *rewards cost*. Vouchers are **outside** the deduction cap and margin guardrail, because each tier's perks are a fixed, known cost.

### 5.8 When a placement costs more than the available balance

- The request is **blocked before submission**, never after. There is no overdraft and no negative balance.
- The client sees: *"You need AED 1,400.00 more to request this placement. You have AED 3,100.00 available."*
- Three ways out, all one tap:
  1. **Top up the shortfall**: opens top-up pre-filled with the shortfall rounded up to the nearest AED 500, or the AED 2,000 minimum, whichever is higher.
  2. **See alternatives**: up to three publications in the same sector and market that fit the available balance.
  3. **Save for later**: adds it to a shortlist, and the client is notified when their available balance covers it.
- If an admin tries to log a placement for a client without enough available credit, they see the shortfall and can save it as **awaiting funds**. Nothing is reserved, and the client gets a top-up nudge naming the placement.

### 5.9 Margin guardrail

The maximum total discount a client can ever receive is defined as the **effective discount**: the combination of bonus credit on the way in and deduction discounts on the way out.

```
effective_discount = 1 − (1 − deduction_cap) / (1 + max_bonus_rate)
```

With the defaults (15% max bonus, 10% deduction cap): `1 − 0.90 / 1.15 = 21.7%`.

**The ceiling is 25%.** The Rules Manager **refuses to save** any combination of bonus rates, top-up promo bonuses and deduction cap that would push the effective discount above the ceiling, and explains why in plain words. The ceiling itself is an admin setting, changeable only by the `owner` role, and is audit-logged.

(Assumption: Coverage IQ runs roughly a 45% gross margin on placements, so a 25% ceiling still protects meaningful margin. See the [assumptions log](#21-assumptions-log).)

### 5.10 VAT

- **5% VAT is charged on the top-up payment.** That is when money is received for future services, so the tax invoice is issued at top-up, with Coverage IQ's TRN.
- **Deductions carry no further VAT.** The placement is paid from credit that has already been taxed. Deduction lines say "VAT accounted for at top-up".
- **Bonus credit carries no VAT**, because the client paid nothing for it.
- A top-up refund issues a **tax credit note** reversing the VAT on the refunded amount.
- Placement refunds move credit only. No VAT document is issued.
- *To be confirmed with Coverage IQ's accountant before launch.* This is recorded as an assumption.

### 5.11 Rules summary card

The client-facing "How your wallet works" page (linked from the footer and every relevant tooltip) states these rules in plain language, in both English and Arabic: expiry, spending order, discounts and the cap, refunds, tiers and VAT.

---

## 6. Data model

Postgres via Supabase. All money columns are `bigint` fils. All timestamps are `timestamptz`. Every table has `created_at`, and mutable tables have `updated_at`.

| Table | Key columns | Purpose |
|---|---|---|
| `profiles` | `id (auth.users)`, `full_name`, `role (client \| admin \| owner)`, `client_id`, `locale`, `digits (latin \| arabic)` | One per user. |
| `clients` | `id`, `brand_name`, `brand_name_ar`, `sector`, `market[]`, `logo_url`, `trn`, `billing_address`, `tier`, `tier_progress_fils`, `account_lead_id` | The brand. A client can have several users. |
| `topups` | `id`, `client_id`, `package (starter\|growth\|scale\|custom)`, `amount_fils`, `vat_fils`, `bonus_fils`, `bonus_rate_bp`, `promo_code_id`, `stripe_session_id`, `stripe_payment_intent`, `status (pending\|paid\|failed\|refunded)`, `invoice_number`, `rules_version` | One per payment attempt. |
| `credit_lots` | `id`, `client_id`, `topup_id`, `kind (paid\|bonus\|grace)`, `original_fils`, `remaining_fils CHECK ≥ 0`, `expires_at` | What there is to spend. |
| `ledger_entries` | `id`, `client_id`, `type`, `amount_fils (signed)`, `lot_id`, `placement_id`, `topup_id`, `reverses_entry_id`, `breakdown jsonb`, `reason`, `actor_id`, `idempotency_key UNIQUE`, `created_at` | Append-only truth. |
| `holds` | `id`, `client_id`, `placement_id`, `amount_fils`, `status (active\|converted\|released)` | Reserved credit. |
| `publications` | `id`, `name`, `name_ar`, `tier (tier1\|business\|digital)`, `sectors[]`, `markets[] (UAE\|KSA\|GCC)`, `languages[] (en\|ar)`, `list_price_fils`, `turnaround_days_min`, `turnaround_days_max`, `audience_monthly`, `audience_note`, `logo_url`, `active` | The rate card. |
| `placements` | `id`, `client_id`, `publication_id`, `status`, `list_price_fils`, `discount_breakdown jsonb`, `applied_discount_bp`, `charged_fils`, `voucher_id`, `brief`, `live_url`, `screenshot_url`, `reach_estimate`, `requested_by`, `requested_at`, `pitching_at`, `secured_at`, `live_at`, `cancelled_at`, `cancel_reason`, `rules_version` | |
| `promo_codes` | `id`, `code UNIQUE`, `kind (placement_pct\|topup_bonus_pct)`, `value_bp`, `starts_at`, `ends_at`, `max_uses`, `uses`, `allowed_tiers[]`, `allowed_pub_tiers[]`, `active` | |
| `offers` | `id`, `title`, `title_ar`, `pub_tier`, `value_bp`, `starts_at`, `ends_at`, `active` | Limited-time, with countdown. |
| `vouchers` | `id`, `client_id`, `kind (digital_feature\|tier1_placement)`, `max_list_fils`, `granted_by_tier`, `status (available\|used\|revoked)`, `used_on_placement_id`, `expires_at` | |
| `rules` | `version`, `data jsonb`, `created_by`, `created_at`, `is_current` | Versioned rulebook (see 8.6). |
| `notifications` | `id`, `client_id`, `user_id`, `kind`, `title`, `body`, `data jsonb`, `channel (in_app\|email)`, `read_at`, `dedupe_key UNIQUE`, `created_at` | |
| `notification_prefs` | `user_id`, `kind`, `in_app bool`, `email bool`, `frequency (instant\|daily\|weekly)` | |
| `shortlist` | `client_id`, `publication_id` | "Save for later". |
| `audit_log` | `id`, `actor_id`, `action`, `entity`, `entity_id`, `before jsonb`, `after jsonb`, `reason`, `created_at` | Every admin action and rule change. |
| `invoice_counter` | `year`, `next` | Sequential, gap-free invoice numbers: `CIQ-2026-000123`. |

**Ledger entry types:** `topup_paid`, `topup_bonus`, `hold`, `hold_release`, `deduction`, `refund`, `adjustment_credit`, `adjustment_debit`, `bonus_clawback`, `expiry`, `perk`, `topup_refund`.

**Postgres functions (RPC), one transaction each:**
`credit_topup(topup_id)`, `request_placement(client_id, publication_id, promo_code, voucher_id, brief, idem_key)`, `advance_placement(placement_id, to_status, live_url)`, `cancel_placement(placement_id, reason, actor)`, `refund_live_placement(placement_id, reason, actor)`, `refund_topup(topup_id, reason, actor)`, `manual_adjustment(client_id, amount_fils, direction, reason, actor)`, `expire_lots(as_of)`, `recompute_tier(client_id)`, `wallet_summary(client_id)`.

Each function validates inputs, locks the wallet, writes ledger rows, updates lots, holds and placement state, recomputes the tier, queues notifications and writes to the audit log, all inside the same transaction.

---

## 7. Client app — screen by screen

Navigation (desktop: floating icon rail on the left; mobile: bottom tab bar):
**Wallet · Rate card · Placements · Transactions · Rewards** plus **Notifications** (bell) and **Settings** (avatar).

### 7.1 Public landing and pricing
- A short value proposition ("Pre-load your PR budget. Watch coverage land. Get more for committing more."), the three packages with their bonuses, how the tiers work, and sign-up and log-in buttons.
- Language toggle in the header.

### 7.2 Sign-up and onboarding
1. Email + password (or magic link). Email verification.
2. **Brand setup:** brand name (EN, optional AR), sector, markets (UAE / KSA / GCC), logo upload (optional), billing details and TRN (optional, needed on invoices).
3. **Choose a package**, which goes straight into top-up. A "Skip for now" option leads to the wallet's empty state, which has a clear top-up call to action.

### 7.3 Wallet home (the dashboard)
- **Balance block:** Total, Reserved and Available, with Available as the hero number. Tapping Reserved lists the placements holding it.
- **One-tap top-up** button, always visible.
- **Rewards progress:** current tier, next tier, a progress ring or bar, and the exact amount to go ("AED 2,900 to Silver — unlocks a free digital feature").
- **What your balance buys:** a live calculation from the rate card, e.g. *"AED 15,290 available ≈ 2 tier-1 + 3 digital placements"*. Use a greedy mix: as many tier-1 placements as fit while keeping at least two digital ones, then fill with digital. Show 2–3 example combinations.
- **Active offer** banner with a countdown, if one is running.
- **Expiring soon** callout if any lot expires within 60 days.
- **Latest notifications** (5), with a link to all.
- **Placements in flight:** a compact list with status pills.
- **Spend over time:** a small chart of the last 6 months, loaded vs used.
- **Empty state** (new client): a friendly explanation and a single "Make your first top-up" button.

### 7.4 Top-up
- Three package cards plus a custom amount field (minimum AED 2,000, live bonus preview as the client types).
- Optional promo code field (for top-up bonus codes; respects the margin guardrail).
- Summary: amount, bonus, credit received, VAT 5%, **total to pay**.
- Pay with **Stripe Checkout** (test mode). Credit lands only when the webhook confirms payment. While waiting, the success page shows "Confirming your payment…" and polls.
- On success: a confirmation screen, the credit shown arriving, a **tax invoice PDF** download, and an email receipt.
- On failure or cancel: a clear message and a retry button. No credit is created.
- *Nice-to-have:* auto top-up when available credit drops below a threshold, using a saved card (Stripe `setup_future_usage`).

### 7.5 Rate card
- Publications grouped by tier: **Tier 1 national**, **Business & trade**, **Digital**.
- Each card shows the name and logo, tier, list price, **your price** (after current tier discount and any active offer), turnaround (e.g. "7–14 days"), monthly audience, languages and markets.
- Filters for sector, market, language, tier and price range, plus a search box. Filter state lives in the URL.
- **Request placement** opens a drawer:
  - a short brief (story angle, key message, preferred timing)
  - optional promo code, and a voucher picker if the client has one
  - a **live price breakdown** (list price, each discount, cap note, charged amount)
  - Available before and after the request.
  - If funds are insufficient, the drawer switches to the shortfall flow in 5.8.
- *Nice-to-have:* select 2–3 publications and **compare side by side**.

### 7.6 Placements (tracker)
- Lists or a board grouped by status: Requested, Pitching, Secured, Live, plus Cancelled/Declined in a collapsed section.
- Each placement shows the publication, brief summary, dates for each stage, charged amount with discount breakdown, and credit state (*reserved* or *deducted*).
- Live placements show the **link to the coverage**, plus a screenshot and reach estimate when the admin has added them (nice-to-have).
- A stage timeline drawn as connected nodes with dashed links (see [section 12](#12-visual-direction)).
- Actions: Cancel (while *requested*), Request cancellation (pitching or secured), Open live link.

### 7.7 Transactions
- Every ledger movement in plain language: top-ups, bonuses, holds, releases, deductions (with discount shown), refunds, adjustments (with reason), clawbacks, expiries and perks.
- Filters for type, date range and publication.
- **CSV export** of the filtered view (amounts in AED with 2 decimals, plus a column for discounts).
- Running balance column.
- *Nice-to-have:* a **monthly PDF statement** (opening balance, movements, closing balance, discounts received).

### 7.8 Rewards and offers
- Tier ladder (Member → Silver → Gold → Platinum) with thresholds, perks and current position.
- Available vouchers, with how to use them.
- Active offers with countdowns, and a promo code checker.
- *Nice-to-have:* badges and streaks ("3 months in a row with live coverage"), plus a referral credit link.

### 7.9 Notifications
- A full feed with read/unread state, filters by type and "Mark all as read".
- Settings: per-type in-app and email toggles and a frequency setting (the brief's "client controls how often they hear from us").

### 7.10 Settings
- Profile, password change, language and digit preference.
- Brand details and billing/TRN.
- Team members (invite a colleague to the same client; nice-to-have).
- Saved cards and auto top-up (nice-to-have).
- Link to "How your wallet works".

---

## 8. Admin app — screen by screen

Lives at `/admin`, visible only to `admin` and `owner` roles. It uses the same visual language as the client app, slightly denser.

### 8.1 Overview
Headline cards, each with a period filter (this month, quarter, all time):
- **Total credit loaded** (paid, excl. VAT) and **bonus credit issued**.
- **Credit used** (deductions net of refunds).
- **Unused credit we owe in services:** unexpired paid + bonus, the liability.
- **Total discounts given:** deduction discounts in AED, with bonus credit and rewards cost reported separately.
- **Breakage:** credit expired.
- **Effective discount rate** actually realised against the 25% ceiling.

Below the cards: a chart of loaded vs used over time, top clients by balance, placements by status, and a list of low-balance clients.

### 8.2 Clients
- Table: brand, tier, total, reserved, available, last top-up, next expiry, **low-balance flag** (available < AED 3,000 or below the cheapest tier-1 price, whichever is higher).
- Search, sort and filter by tier or flag.
- Client detail: wallet summary, ledger, placements, vouchers, notifications sent, plus actions (log placement, adjustment, refund top-up).

### 8.3 Log a placement
- Pick client, publication and cost (pre-filled with the client's discounted price, editable downwards only), and choose the starting status:
  - **Secured**: reserves credit.
  - **Live**: deducts immediately; requires a live URL.
- Shows the client's available balance and the effect of the action before confirming.
- Insufficient funds leads to *awaiting funds* (5.8).
- Triggers the client notification ("Your story is live in Arabian Business — AED 4,500.00 deducted").
- Advancing existing placements happens here too: move status, add live URL, screenshot and reach estimate.

### 8.4 Refunds and adjustments
- **Cancel a placement:** shows exactly what will be released or refunded and the tier effect. Requires a reason.
- **Approve or reject** client cancellation requests.
- **Refund a top-up:** shows clawback and cash refund maths and the VAT credit note before confirming.
- **Manual adjustment:** credit or debit, amount, **required reason** (minimum 10 characters), optional expiry for credits (default 12 months).
- Everything is written to the **audit log**, viewable and filterable on its own page (actor, action, before/after, reason, timestamp).

### 8.5 Rate card manager
- Add, edit and deactivate publications: name EN/AR, tier, sectors, markets, languages, list price, turnaround and audience.
- Price changes apply to **new** requests only. Existing holds keep their locked price.

### 8.6 Rules manager
Edit without touching code:
- Package amounts and bonus rates; custom-amount bands.
- Deduction cap, tier discounts, volume discount rate and its trigger count.
- Tier thresholds and perks.
- Credit expiry months, warning days and grace days.
- Promo codes and limited-time offers (create, schedule, end).
- **Nudge triggers and wording** (see [section 9](#9-notifications-and-nudges)), with `{variables}` and a live preview.
- Margin ceiling (owner only).

Saving creates a new rules **version**. Validation runs first, including the **margin guardrail**, and a "what changes" diff is shown before confirming. Rules can be rolled back to a previous version.

---

## 9. Notifications and nudges

Every notification goes to the **in-app feed** and, if the user's preferences allow, **email** (Resend). Each has a `dedupe_key` so a nudge is never sent twice for the same condition.

| Kind | Trigger (default) | Example wording (editable) |
|---|---|---|
| `placement_live` | Placement goes live | "Your story is live in **{publication}**. AED {charged} deducted." |
| `placement_status` | Any status change | "**{publication}** is now {status}." |
| `topup_success` | Webhook confirms | "AED {credit} added to your wallet, including AED {bonus} bonus." |
| `tier_almost` | Within AED 3,000 **or** 15% of the next threshold | "Spend another AED {to_go} to unlock {perk}." |
| `tier_reached` | Tier goes up | "Welcome to **{tier}**. {perk_summary}." |
| `tier_lost` | Tier goes down after refund | "Your tier changed to {tier} after a refund." |
| `low_balance` | Available < AED 3,000 or below cheapest tier-1 price | "Your available balance is AED {available}. Top up to keep your next placement moving." |
| `promo_expiring` | 48h before an offer or code the client can use ends | "{offer} ends in {time_left}." |
| `credit_expiring` | 60 / 30 / 7 days before a lot expires | "AED {amount} of credit expires on {date}." |
| `funds_now_cover` | A shortlisted or awaiting-funds placement becomes affordable | "You can now book **{publication}**." |
| `refund_issued` | Any refund | "AED {amount} returned to your wallet. Reason: {reason}." |

- The `tier_almost` amount is always **calculated live** from the current threshold and the client's net live spend. It is never hard-coded.
- Nudges are evaluated **after every ledger change** and by a cron job (`/api/cron/nudges`, hourly) for time-based ones (expiry, promo ending).
- Frequency preferences: `instant`, `daily` digest or `weekly` digest for non-critical kinds. Transactional ones (live, refund, top-up) are always instant.
- *Nice-to-have:* WhatsApp channel (stub the interface; do not ship a fake button).

---

## 10. Payments, invoices and VAT

- **Stripe Checkout** in test mode. Create the session server-side with `metadata.topup_id`; never trust amounts from the browser.
- The webhook (`checkout.session.completed`, `payment_intent.payment_failed`, `charge.refunded`) verifies the signature, is idempotent on the event ID, and calls `credit_topup` only once.
- **Tax invoice** (PDF, generated on payment, emailed and downloadable):
  - "Tax Invoice" title, sequential number, issue date
  - Coverage IQ legal name, address and TRN (placeholders, clearly marked in seed)
  - client name, address and TRN if provided
  - line: "Prepaid media credit — {package}"
  - subtotal, VAT 5%, total in AED
  - a note on bonus credit: "Bonus credit AED {bonus} — no charge"
  - bilingual headings.
- **Credit note** for top-up refunds, in the same format, referencing the original invoice.

---

## 11. Auth, roles and security

- Supabase Auth: email + password with verification, password reset by email, update-password page and session refresh. Rate-limit auth endpoints.
- Roles in `profiles.role`: `client`, `admin`, `owner`. Middleware blocks `/admin` for non-admins, **and** RLS blocks the data, so hiding the button is never the only protection.
- **RLS on every table.** Clients can read only rows where `client_id` matches their profile. Clients **cannot write** to ledger, lots, holds, placements or rules directly. All writes go through RPC functions that check the caller's role and ownership.
- The Supabase service role key and Stripe secret key are **server-side only** and never in client bundles. Check this with a build grep before deploy.
- All Server Actions validate with Zod and return typed, friendly errors.
- Security headers via `next.config` (CSP, HSTS, frame-ancestors none).
- No personal data in URLs or query strings.

---

## 12. Visual direction

The look is **calm, tactile and precise**, like a premium hardware control panel rather than a bank. Think of a light-grey workspace with soft, floating cards, one confident accent colour, and numbers set in a dot-matrix display face. The reference is a minimal "AI workspace" dashboard with a dotted canvas, a floating icon rail, bento tiles on the right, and a single vermilion sun motif. **Take the system, not the content.** Use no imagery, illustrations or brand marks from the reference.

This section sets direction. Exact visual matching will be refined later with reference images, so get the system right and keep it in tokens.

### 12.1 Tokens

| Token | Value | Use |
|---|---|---|
| `--canvas` | `#E8E8E8` | App background, with a dot grid. |
| `--dot` | `#C7C7C7` | Dot grid: 1.5px dots every 20px (`radial-gradient`). |
| `--shell` | `#F2F2F2` | The rounded app frame on desktop. |
| `--surface` | `#FAFAFA` / `rgba(255,255,255,0.7)` + `backdrop-blur` | Cards. |
| `--surface-ink` | `#111111` | Inverted cards and pills (primary actions, key stats). |
| `--ink` | `#0E0E0E` | Primary text. |
| `--muted` | `#8C8C8C` | Secondary text and labels. |
| `--line` | `#DADADA` | Hairlines, dashed connectors. |
| `--accent` | `#E8452C` (vermilion) | **The only colour.** Badges, discount chips, progress, the "sun". |
| `--accent-soft` | gradient `#E8452C → #F39A7E` | Hero disc and progress fills. |
| `--success` / `--warning` | `#1F9D55` / `#D9822B` | Used sparingly, for status only. |
| Radius | shell `36px`, cards `24px`, tiles `20px`, pills `999px` | Generous, consistent. |
| Shadow | `0 1px 2px rgba(0,0,0,.04), 0 12px 32px rgba(0,0,0,.06)` | Soft float, never harsh. |

Dark mode is optional. If built, invert surfaces and keep vermilion as the accent.

### 12.2 Type

- **UI:** Geist Sans (or Inter). 13–15px body, tight tracking on headings.
- **Display numerals:** **Doto** (Google Fonts dot-matrix face) for the hero Available balance, tier name on the tier card, and big stat tiles. This is the signature detail. Use it for a few large numbers only, never for body text or tables.
- **Tables and amounts:** Geist Mono or tabular-figure Geist, so columns line up.
- **Arabic:** IBM Plex Sans Arabic, matched in weight.

### 12.3 Layout language

- **Shell:** on desktop the app sits inside a large rounded frame (`--shell`) floating on the canvas, like a device. On mobile the frame disappears and content goes edge to edge.
- **Left rail:** a narrow floating pill with icons only. A black circular Coverage IQ mark at the top, the user's avatar below it, then nav icons with the active one sitting in a soft grey rounded square. Tooltips on hover.
- **Top bar, left:** a soft chip with the brand logo, brand name and tier ("Maha & Moss · Silver").
- **Top bar, right:** a **black pill** with the **Available** balance and a round "+" button that opens top-up. Team avatars stack beside it if the client has several users.
- **Main canvas:** the dotted grid shows through. Cards float on it with comfortable gaps (24px).
- **Right rail (desktop ≥ 1280px):** a **bento grid** of small square tiles:
  - Reserved, with a count of placements
  - Rewards, with a mini bar-sparkline of monthly spend
  - Placements, with a **red count badge**
  - Notifications, with a **red count badge**
  - below them, one tall **hero tier card**: the tier name in large dot-matrix type, a big **vermilion gradient disc** (the "sun") whose fill shows progress to the next tier, "AED 2,900 to Gold" beneath it, and a translucent pill button in the corner ("Top up →").
- **Bottom floating toolbar:** a centred pill of quick actions (Request placement, Top up, Export, Promo code), ending in a solid black "+" button. On mobile it collapses into a single floating "+" button that opens a sheet.
- **Rate card tiles:** square, rounded tiles with a large icon or logo area and a label chip, like file tiles. Tier 1 tiles get the vermilion fill, Business & trade tiles get black, and Digital tiles stay light. The name and price sit below the tile.
- **Placement timeline:** stages drawn as small nodes joined by **dashed connector lines**, with the account lead's small round avatar beside the active stage, echoing how cards are linked across the canvas.
- **Chips:** small vermilion pills for discounts ("−5% volume") and tags; grey pills for neutral metadata.

### 12.4 Motion

- Subtle only: cards rise 4px on hover, balances count up when they change (≤ 600ms), the sun disc fills smoothly, and drawers slide in.
- Respect `prefers-reduced-motion`.

### 12.5 Quality bar

- WCAG AA contrast (muted text on canvas must still pass; darken if needed).
- Visible focus rings (2px vermilion outline with offset).
- Keyboard-reachable everything. Icon buttons get `aria-label`s.
- Skeleton loaders shaped like the cards they replace. No spinners on whole pages.

---

## 13. Bilingual support (English / Arabic)

- Every user-facing string goes through next-intl. Full **Arabic translation** for the client app (admin can be English-first with Arabic as a bonus).
- **RTL layout** when Arabic is active: `dir="rtl"` on `<html>`, logical CSS properties (`ms-`, `me-`, `ps-`, `pe-`), mirrored icons where direction matters (arrows), and the left rail moves to the right.
- Publications have `name_ar`. The rate card language filter is separate from the UI language.
- Numbers: a user setting for Latin (`1,234.00`) or Arabic-Indic (`١٬٢٣٤٫٠٠`) digits. Default Latin in both languages, as is common in UAE business software.
- Notification templates and invoices have EN and AR versions.
- The language toggle sits in the header and settings, and is remembered per user.

---

## 14. Seed data

A single command (`pnpm db:seed`) resets and seeds the database **through the same RPC functions the app uses**, so every seeded balance has a real ledger history behind it. Seeded data must look real but be clearly dummy.

### 14.1 Rate card (prices, turnaround and audience are placeholder assumptions)

| Tier | Publication | Lang | Market | List price (AED) | Turnaround |
|---|---|---|---|---|---|
| Tier 1 national | Gulf News | EN | UAE | 6,000 | 7–14 days |
| Tier 1 national | Khaleej Times | EN | UAE | 5,500 | 7–14 days |
| Tier 1 national | The National | EN | UAE | 6,500 | 10–21 days |
| Tier 1 national | Al Khaleej | AR | UAE | 5,000 | 7–14 days |
| Tier 1 national | Al Bayan | AR | UAE | 4,800 | 7–14 days |
| Tier 1 national | Arab News | EN | KSA | 6,500 | 10–21 days |
| Business & trade | Arabian Business | EN | GCC | 4,500 | 7–10 days |
| Business & trade | Gulf Business | EN | GCC | 3,800 | 7–10 days |
| Business & trade | Forbes Middle East | EN/AR | GCC | 7,500 | 14–28 days |
| Business & trade | Entrepreneur Middle East | EN | GCC | 3,500 | 7–14 days |
| Business & trade | Campaign Middle East | EN | GCC | 3,200 | 7–14 days |
| Digital | Lovin Dubai | EN | UAE | 1,800 | 3–7 days |
| Digital | Time Out Dubai | EN | UAE | 2,200 | 5–10 days |
| Digital | What's On | EN | UAE | 1,600 | 3–7 days |
| Digital | Esquire Middle East | EN | GCC | 2,500 | 7–14 days |
| Digital | Sayidaty (digital) | AR | GCC | 2,000 | 5–10 days |

Sectors to tag: beauty & wellness, fintech, F&B, retail, real estate, tech, lifestyle. Audience figures are illustrative; label them "est." in the UI.

### 14.2 Dummy clients (invented brands)

| Client | Story it tells | State after seeding |
|---|---|---|
| **Maha & Moss** — Dubai skincare label | The **nudge** client | Net live spend **AED 12,100** (exactly AED 2,900 from Silver), a healthy available balance, two live placements, one pitching. |
| **Qirsh** — UAE fintech app | The **established** client | Gold tier (net live spend ~AED 46,000), several months of history, one cancelled-and-refunded placement, one manual adjustment with a reason, a voucher used. |
| **Dune Roastery** — specialty coffee, Abu Dhabi | The **low-balance** client | Available **AED 1,200**, low-balance flag on, credit lot expiring in 25 days, one placement saved for later. |

Plus:
- Test logins: `client@coverageiq.test` (Maha & Moss), `admin@coverageiq.test` (admin), `owner@coverageiq.test` (owner). Passwords are set via environment variables and documented in the handover README, never hard-coded in the repo.
- One active limited-time offer ("Arabic Media Week: 5% off Arabic-language publications", ending 3 days after seeding). It deliberately touches none of the publications in scenario 1, so those numbers hold on the live site.
- Promo codes: `LAUNCH5` (5% off a placement, 100 uses), `GROW5` (5% top-up bonus on Starter only, which stays within the margin guardrail).
- Rules version 1 with all the defaults above.

---

## 15. The four acceptance scenarios, with exact numbers

These must pass as automated integration tests **and** by hand on the live site. The numbers assume default rules and a brand-new Member-tier client. The seeded offer covers Arabic-language titles only, so it does not touch these placements.

### Scenario 1 — Top up 25,000 AED, get the bonus, book 3 placements

1. Client tops up **Growth: AED 25,000**.
   - Pays **AED 26,250.00** (25,000 + 1,250 VAT). Tax invoice issued.
   - Lots created: paid **25,000.00**, bonus **2,500.00**.
   - **Total 27,500.00 · Reserved 0.00 · Available 27,500.00.**
2. Requests **Arabian Business** (list 4,500, 1st placement this month, no discount) → charged **4,500.00**.
   - **Total 27,500.00 · Reserved 4,500.00 · Available 23,000.00.**
3. Requests **Gulf News** (list 6,000, 2nd placement, no discount) → charged **6,000.00**.
   - **Total 27,500.00 · Reserved 10,500.00 · Available 17,000.00.**
4. Requests **Lovin Dubai** (list 1,800, **3rd placement → 5% volume discount**) → discount 90.00 → charged **1,710.00**.
   - **Total 27,500.00 · Reserved 12,210.00 · Available 15,290.00.**
5. Admin moves all three to **live**:
   - **Total 15,290.00 · Reserved 0.00 · Available 15,290.00.**
   - Bonus consumed first: the 2,500.00 bonus lot is used up within the first deduction; paid lot remaining **15,290.00**.
   - Net live spend **12,210.00** → still Member; nudge: *"Spend another AED 2,790 to unlock a free digital feature placement."*
   - Transactions show 1 top-up, 1 bonus, 3 holds, 3 deductions (the Lovin Dubai line shows "Volume −5% (AED 90.00)").

### Scenario 2 — A placement is cancelled; refund and tier follow the rules

Continue from scenario 1. Admin cancels the live **Gulf News** placement with a reason.
- **Refund 6,000.00** to its original lots (lot expiry unchanged) → **Total 21,290.00 · Available 21,290.00.**
- Net live spend drops to **6,210.00** (tier progress goes down). Still Member.
- Audit log entry with actor, reason, before/after.
- Client notified ("AED 6,000.00 returned to your wallet. Reason: …").
- The volume discount already applied to Lovin Dubai stays as charged (prices lock at request).

Also test the **tier-drop path**: a Silver client at AED 15,500 net spend has a AED 1,800 placement refunded → net spend 13,700 → tier drops to Member; their unused Silver voucher is **revoked**, and a used voucher stays used.

And the **pre-live cancel path**: a *requested* placement cancelled by the client releases the hold in full; nothing is deducted.

### Scenario 3 — A client AED 2,900 from a perk sees the right nudge

- Log in as **Maha & Moss** (net live spend 12,100.00; Silver threshold 15,000.00).
- The wallet home, tier card and notification feed all show: **"Spend another AED 2,900 to unlock a free digital feature placement."**
- After one more live placement of 1,710.00, the nudge updates to **AED 1,190**. After a placement takes them past 15,000, they reach Silver, the voucher appears, and a `tier_reached` notification arrives.

### Scenario 4 — A client requests a placement they cannot afford

- Log in as **Dune Roastery** (available 1,200.00). Request **Gulf Business** (list 3,800).
- The request is **blocked before submission**. Message: *"You need AED 2,600.00 more to request this placement. You have AED 1,200.00 available."*
- Options shown: **Top up AED 3,000** (shortfall 2,600 rounded up to the nearest 500, above the 2,000 minimum), **see alternatives** (none fit AED 1,200 on the default rate card, so the panel says so and suggests the smallest top-up instead), **save for later**.
- No hold is created, no ledger row is written, and the balance is unchanged.
- After topping up, the saved placement triggers a `funds_now_cover` notification.

---

## 16. Testing

- **Unit (Vitest):** `/lib/money` (fils maths, rounding, formatting EN/AR), discount stacking and cap, bonus bands, the margin guardrail formula and validator, "what your balance buys", nudge amount calculation, shortfall rounding.
- **Integration (Vitest against a local Supabase):** every RPC function, the four scenarios above step by step with exact assertions, the tier-drop path, top-up refund with bonus clawback, expiry job (including "holds don't expire" and grace expiry), idempotent webhook replay, concurrency (two simultaneous requests that together exceed available credit — exactly one must succeed), and RLS (client A cannot read client B; clients cannot call admin RPCs).
- **Invariant test:** after every scenario, `sum(credit_lots.remaining) == ledger-derived total`, and `available == total − active holds`, and no lot is negative.
- **E2E (Playwright, desktop + mobile viewport):** sign-up → top-up with test card → request placement → admin marks live → client sees deduction and notification; password reset; insufficient-funds flow; Arabic/RTL smoke test.
- CI runs lint, typecheck and tests on every push (GitHub Actions).

---

## 17. Build order

Deploy from the very first step and keep the live URL working throughout.

1. **Foundation:** Next.js app, Tailwind tokens from section 12, fonts, layout shell (rail, top bar, canvas), i18n scaffold, Supabase project, deploy to Vercel.
2. **Auth:** sign-up, login, reset, roles, middleware, RLS baseline. Onboarding (brand setup).
3. **Money core:** schema, `/lib/money`, ledger, lots, holds, all RPC functions, rules table with defaults, **unit and integration tests for scenarios 1–4 written now**, before any UI uses them.
4. **Top-up:** packages, custom amount, Stripe Checkout + webhook, tax invoice PDF, receipt email.
5. **Wallet home:** balance block, rewards progress, what-your-balance-buys, notifications preview.
6. **Rate card + request flow:** filters, live price breakdown, insufficient-funds flow, shortlist.
7. **Placements tracker** with the timeline.
8. **Admin:** overview, clients, log placement/advance status, refunds & adjustments, audit log, rate card manager, rules manager with guardrail.
9. **Notifications:** in-app feed, email, templates from rules, nudge evaluation, cron jobs, preferences.
10. **Transactions:** filters, running balance, CSV export, monthly statement.
11. **Rewards & offers:** tier ladder, vouchers, offers with countdowns, promo codes.
12. **Arabic + RTL pass.**
13. **Polish pass:** empty states, error states, skeletons, mobile at every breakpoint, accessibility, motion.
14. **Seed script**, final scenario run on production, handover README, test logins.

---

## 18. Error states, empty states, edge cases

**Every list has an empty state** with one sentence and one action:
- No transactions: "Your wallet activity will appear here after your first top-up." [Top up]
- No placements: "Browse the rate card to request your first placement." [Open rate card]
- No notifications: "You're all caught up."
- No search results: "No publications match these filters." [Clear filters]

**Error messages** are human and specific. Never show a raw error. Examples:
- Payment declined: "Your card was declined. No money was taken. Try another card."
- Webhook delayed: "We're confirming your payment. This usually takes a few seconds."
- Promo invalid: "This code has expired." / "This code isn't available on your tier."
- Network: "We couldn't reach the server. Check your connection and try again."

**Edge cases to handle explicitly:**
- Double-click on "Request": idempotency key prevents a duplicate hold.
- Stripe webhook arrives twice or late.
- Top-up refund requested after its credit was partly spent on live placements (refused, with a clear reason).
- Rules change while a placement is pending (locked price stays).
- Publication deactivated while a placement is pending (placement continues).
- Lot expires while a hold sits on it (hold protected; grace on release).
- Voucher used, then the placement is cancelled (voucher returns to *available* if the client still holds the tier that granted it; otherwise it is revoked).
- Admin lowers the cost of a secured placement (difference released and noted in the ledger).
- Custom top-up below the minimum, or non-numeric input.
- Session expired mid-flow: redirect to login and return to the same page afterwards.
- Timezones: month boundaries for volume discount and expiry calculated in Asia/Dubai.

---

## 19. Deployment and environment

`.env.example` (committed) lists every variable. Real values live in Vercel and are never committed.

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=          # server only
STRIPE_SECRET_KEY=                  # sk_test_..., server only
STRIPE_WEBHOOK_SECRET=              # server only
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY= # pk_test_...
RESEND_API_KEY=                     # server only
EMAIL_FROM="Coverage IQ <wallet@yourdomain>"
APP_URL=
CRON_SECRET=                        # protects /api/cron/*
SEED_CLIENT_PASSWORD=
SEED_ADMIN_PASSWORD=
SEED_OWNER_PASSWORD=
COVERAGE_IQ_TRN=                    # placeholder until provided
```

- Vercel project connected to the GitHub repo; preview deploys on branches, production on `main`.
- Supabase migrations applied with the Supabase CLI.
- Stripe webhook endpoint registered for the production URL in test mode.
- Vercel Cron: `expire-credit` daily 00:05 Asia/Dubai (20:05 UTC), `nudges` hourly. Both check `CRON_SECRET`.
- Auth redirect URLs configured for production and preview domains.

---

## 20. Handover README and submission artefacts

When the build is complete, move this file to `docs/SPEC.md`, copy section 5 into `docs/BUSINESS_RULES.md`, and write a new root `README.md` for the next developer:

- What the product is (3 sentences) and the live URL.
- Test logins (client, admin, owner) and the Stripe test card.
- Local setup in under 10 commands: clone, install, env, Supabase start, migrate, seed, dev.
- Architecture in one diagram: Next.js → Supabase RPC → ledger; Stripe webhook; cron jobs.
- Where the money logic lives and the rule that **all money changes go through RPC functions**.
- How to change business rules (admin Rules Manager, not code).
- How to run tests, and what the scenario tests prove.
- Known limitations, written honestly.

Also keep, as the build goes, a `docs/BUILD_LOG.md` with the most useful prompts and any place where generated code was wrong and how it was caught and fixed. It feeds the AI build log in the submission.

---

## 21. Assumptions log

Written down so they can be challenged:

1. Coverage IQ's gross margin on placements is around 45%, so a 25% effective-discount ceiling protects margin.
2. Clients are B2B, VAT-registered UAE businesses; prices are quoted excluding VAT.
3. VAT is due at top-up (payment received in advance for services); deductions carry no further VAT; bonus credit has no VAT. *To be confirmed with an accountant.*
4. Rate card prices, turnaround times and audiences are placeholders until Coverage IQ provides real figures.
5. Tiers reward **spend on coverage**, not money loaded, because that is what Coverage IQ earns on, and it gives refunds a clear effect on tier progress.
6. A 12-month credit expiry is acceptable to clients and typical for prepaid service credit.
7. Prices lock at request time so clients never pay more than they agreed to.
8. A placement that goes live is final unless Coverage IQ itself cancels it (e.g. the article is pulled), so post-live refunds are admin-only.
9. One wallet per brand; several team members can share it.
10. Publications are priced per placement; packages and retainers are expressed as wallet top-ups.

**The assumption that would change the most if wrong:** #5, tiers by coverage spend rather than by money loaded. If Coverage IQ prefers rewarding cash up front, tier progress, nudge wording, refund effects and the margin maths all change together.
