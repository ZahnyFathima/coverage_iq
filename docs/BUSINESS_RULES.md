# Business rules

Taken word for word from section 5 of [the specification](SPEC.md). The numbers are starting values: owners and admins change them in **Admin → Rules**, and the live version is in the `rules` table.

All values below are **defaults**, stored in the `rules` table and editable from the admin Rules Manager ([section 8.6](SPEC.md#86-rules-manager)). The product must follow whatever the current rules say. Every rule change is versioned and written to the audit log. Placements and top-ups record the rules version they were priced under, so history never changes retroactively.

## 5.1 Packages and bonus credit

| Package | Pay (excl. VAT) | Bonus | Credit received |
|---|---|---|---|
| Starter | AED 10,000 | 5% → AED 500 | AED 10,500 |
| Growth | AED 25,000 | 10% → AED 2,500 | AED 27,500 |
| Scale | AED 50,000 | 15% → AED 7,500 | AED 57,500 |
| Custom | any amount ≥ AED 2,000 | follows the same bands: ≥ 10,000 → 5%, ≥ 25,000 → 10%, ≥ 50,000 → 15%, otherwise 0% | |

- VAT at 5% is added on top of the amount paid (Growth: client pays AED 26,250.00).
- The bonus is shown before payment ("You'll receive AED 27,500 in credit").
- Package cards show the effective saving ("10% extra credit").

## 5.2 Credit lots and the order credit is spent

Every top-up creates up to **two credit lots**: a *paid* lot and a *bonus* lot. Each lot has an original amount, a remaining amount and an expiry date.

**Consumption order:** oldest top-up first. Within one top-up, **bonus credit is used before paid credit.** This is the client-friendly choice: bonus is the credit most likely to expire unnoticed, so we use it first. It also makes top-up refunds simple (see 5.6).

## 5.3 Credit expiry

- **All credit expires 12 months after the top-up that created it** (end of day, Asia/Dubai).
- **Credit on hold never expires while it is reserved.** If a reserved amount is released after its lot's expiry date, it returns with a 30-day grace expiry.
- Refunded credit returns to its original lots with their original expiry. If that expiry has already passed, it returns with a 30-day grace expiry.
- Warnings go out at **60, 30 and 7 days** before any lot expires (in-app + email), stating the exact amount and date.
- A daily cron job (`/api/cron/expire-credit`, 00:05 Asia/Dubai) writes an `expiry` ledger entry for each lapsed lot. Expired credit appears in the admin overview as *breakage*.

## 5.4 Placement pricing and discounts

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

## 5.5 Reservation, deduction and placement status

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

## 5.6 Refunds and what gets clawed back

**Placement refund** (a live placement is cancelled):
- The charged amount is returned to the lots it came from.
- **Tier progress goes back down** by that amount (tier progress counts net live spend).
- Any discounts on the refunded placement no longer count toward "discounts given".

**Top-up refund** (client wants money back; admin action; within 14 days of the top-up and only if no credit from that top-up has gone to a live placement):
- **Unspent bonus credit from that top-up is clawed back in full.**
- If any of that top-up's bonus was already used, its value is deducted from the cash refund.
- Paid credit is refunded to the card (in test mode, mark it as refunded in Stripe), and a **VAT credit note** is issued.
- Tier progress is unaffected (top-ups don't count toward tiers; only live spend does).

## 5.7 Rewards tiers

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

## 5.8 When a placement costs more than the available balance

- The request is **blocked before submission**, never after. There is no overdraft and no negative balance.
- The client sees: *"You need AED 1,400.00 more to request this placement. You have AED 3,100.00 available."*
- Three ways out, all one tap:
  1. **Top up the shortfall**: opens top-up pre-filled with the shortfall rounded up to the nearest AED 500, or the AED 2,000 minimum, whichever is higher.
  2. **See alternatives**: up to three publications in the same sector and market that fit the available balance.
  3. **Save for later**: adds it to a shortlist, and the client is notified when their available balance covers it.
- If an admin tries to log a placement for a client without enough available credit, they see the shortfall and can save it as **awaiting funds**. Nothing is reserved, and the client gets a top-up nudge naming the placement.

## 5.9 Margin guardrail

The maximum total discount a client can ever receive is defined as the **effective discount**: the combination of bonus credit on the way in and deduction discounts on the way out.

```
effective_discount = 1 − (1 − deduction_cap) / (1 + max_bonus_rate)
```

With the defaults (15% max bonus, 10% deduction cap): `1 − 0.90 / 1.15 = 21.7%`.

**The ceiling is 25%.** The Rules Manager **refuses to save** any combination of bonus rates, top-up promo bonuses and deduction cap that would push the effective discount above the ceiling, and explains why in plain words. The ceiling itself is an admin setting, changeable only by the `owner` role, and is audit-logged.

(Assumption: Coverage IQ runs roughly a 45% gross margin on placements, so a 25% ceiling still protects meaningful margin. See the [assumptions log](SPEC.md#21-assumptions-log).)

## 5.10 VAT

- **5% VAT is charged on the top-up payment.** That is when money is received for future services, so the tax invoice is issued at top-up, with Coverage IQ's TRN.
- **Deductions carry no further VAT.** The placement is paid from credit that has already been taxed. Deduction lines say "VAT accounted for at top-up".
- **Bonus credit carries no VAT**, because the client paid nothing for it.
- A top-up refund issues a **tax credit note** reversing the VAT on the refunded amount.
- Placement refunds move credit only. No VAT document is issued.
- *To be confirmed with Coverage IQ's accountant before launch.* This is recorded as an assumption.

## 5.11 Rules summary card

The client-facing "How your wallet works" page (linked from the footer and every relevant tooltip) states these rules in plain language, in both English and Arabic: expiry, spending order, discounts and the cap, refunds, tiers and VAT.

## 5.12 Coverage Match

Each request carries a brief of up to eight points: the brand name, up to three key messages, a person, a product, a link and the language. The first key message is required.

| Situation | What happens to the credit |
|---|---|
| Every required point is found | The hold becomes a deduction and the placement goes live |
| A required point is missing or uncertain, or the article can't be read | Nothing is deducted. A person decides |
| Accepted as delivered | Full deduction. A reason is required and the client sees it |
| Accepted with partial credit | Full deduction, then up to 50% returned to the credit it came from. Tier progress falls by the same amount |
| Correction requested | Stays reserved |
| Cancelled | The hold is released in full |

- A brief can be edited while the placement is *requested* or *pitching*. After that it is fixed, so the article is checked against what was agreed.
- A point counts as met only when every reading agrees and its quote is found in the article.
- When the monthly AI spending limit is reached, articles go to a person.
- A placement paid with a voucher can't receive partial credit.

## 5.13 Live Coverage Guarantee

- It starts when an article is verified and lasts 60 days. Coverage that went live before the feature was switched on isn't included.
- Checks are due every 6 hours for the first 48 hours, daily until day 30, then every 3 days. How often they actually run depends on the hosting plan.
- A missing page, or a lost brand mention, required link or key point, opens an issue. A site that is only unreachable counts after 3 failed checks in a row over at least 12 hours.
- Coverage IQ has 10 working days (Monday to Friday) to put it right. The next check must pass before the issue closes.
- At the deadline the full charge, less any partial credit already returned, goes back to the credit it came from. A voucher is given back instead. No approval is needed.

## 5.14 Wallet Assistant

It reads with the signed-in user's own access, so it can't see another brand. It can prepare a request, but only the client can send it. Each user can send 30 messages an hour. Clearing a conversation hides it but still counts towards that limit.
