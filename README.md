# Coverage IQ Media Wallet

**Pre-load your PR budget. Watch coverage land.**

Coverage IQ Media Wallet is a prepaid wallet for press coverage in the UAE and wider Gulf. A brand loads credit once, gets extra credit for committing more, and requests stories in publications from a rate card with fixed prices. The credit is reserved when a story is requested, and deducted only once the published article has been checked against what the brand ordered.

![The wallet home: available balance, what it buys, placements in progress and tier progress](docs/images/wallet.png)

## What clients can do

- **See where every dirham is.** Total, reserved and available balances, plus examples of what the available balance would buy today.
- **Top up and get more.** Three packages add 5%, 10% or 15% extra credit, or the client can choose an amount. Each payment comes with a bilingual VAT invoice.
- **Book from a real rate card.** Search, filter, compare and save publications. Prices already include the client's discounts, and the price shown at request is the most they will pay.
- **Pay only for what was agreed.** With **Coverage Match**, the published article is compared with the brief before any credit is deducted. The client gets a receipt that quotes the article for each point.
- **Stay covered after publication.** The **Live Coverage Guarantee** keeps checking each verified article for 60 days. If it disappears or loses something the client ordered, and isn't put right within 10 working days, the full charge returns to the wallet automatically.
- **Ask instead of searching.** The **Wallet Assistant** explains any charge, shows what a balance can buy and prepares a request for the client to review. It never books or spends anything itself.
- **Follow each story** from requested to pitching, secured and live, with a link to the article.
- **Earn rewards.** Silver, Gold and Platinum unlock discounts, free placements and priority pitching. Tiers grow with coverage that goes live, not with money loaded.
- **Never hit a dead end.** If a placement costs more than the balance, the wallet shows the exact gap, the top-up that covers it, and similar titles that fit.
- **Stay informed.** In-app and email messages, CSV exports, monthly PDF statements, team invites and automatic top-up.

The client side works in English and Arabic, with a full right-to-left layout, on phones and desktops.

| Rate card | Arabic, on a phone |
|---|---|
| ![Rate card with filters and discounted prices](docs/images/rate-card.png) | <img src="docs/images/wallet-arabic.png" width="260" alt="The wallet home in Arabic on a phone"> |

## What the Coverage IQ team can do

![Admin overview with unused credit, loaded and used amounts, and the effective discount against its ceiling](docs/images/admin.png)

- See unused credit still owed in services, and the real discount being given against the margin ceiling.
- Decide on articles that don't clearly match: accept, accept with partial credit, ask for a correction, or cancel.
- See every guarantee problem with the days left to fix it, and answer questions clients send from the assistant.
- Manage clients, move placements through each stage, and handle refunds, adjustments and cancellation requests.
- Edit the rate card, promo codes, limited-time offers and every business rule without a developer. Rules that could break the margin ceiling can't be saved.
- Trace who changed what in the audit log.

## The rules in one minute

| | |
|---|---|
| Bonus credit | 5% from AED 10,000, 10% from AED 25,000, 15% from AED 50,000 |
| Spending order | Oldest top-up first, and its bonus before its paid credit |
| Deduction | Only after every required point is found in the article, or a person accepts it with a reason |
| Partial credit | Up to half the charge, returned to the credit it came from |
| Guarantee | 60 days, with 10 working days to fix a problem |
| Expiry | 12 months, with warnings beforehand. Reserved credit doesn't expire |
| Discounts | Tier, volume, promo and offer discounts add up, capped at 10% |
| Tiers | Silver at AED 15,000 of live coverage, Gold at 40,000, Platinum at 100,000 |
| VAT | 5%, charged on the top-up. Placements carry no further VAT |

These are the starting values. The full rulebook is in [docs/BUSINESS_RULES.md](docs/BUSINESS_RULES.md), and clients can read a plain-language version at `/how-it-works`.

## Try it

The live demo is at **https://coverage-iq.vercel.app**, with payments in Stripe test mode. You can also run it locally with the steps below.

| Login | What it shows |
|---|---|
| `client@coverageiq.test` | Maha & Moss, AED 2,900 of coverage away from Silver |
| `qirsh@coverageiq.test` | Qirsh, a Gold client with a long history |
| `dune@coverageiq.test` | Dune Roastery, a low balance |
| `admin@coverageiq.test` | The Coverage IQ team |
| `owner@coverageiq.test` | Same as admin, and can also change the margin ceiling |

Ask the owner for the live demo passwords. Locally, you choose them in `.env.local`. To see the guarantee work, sign in as an admin and open **Admin → Guarantee**. The demo articles live on a made-up news site inside the app (`/demo-press/…`). Take one offline with its switch, press **Check now**, then **Expire deadline now**, and the refund arrives in the client's wallet.

To top up, pay with card `4242 4242 4242 4242`, any future date and any CVC. The demo brands are invented.

---

# For developers

## Run it locally

You need Node 20 or newer, pnpm 10 and Docker. From the project folder:

```bash
pnpm install
cp .env.example .env.local
pnpm db:start                # starts Supabase in Docker and applies the migrations
pnpm exec supabase status    # prints the URL and keys for .env.local
pnpm db:seed                 # after filling in .env.local, see below
pnpm dev                     # http://localhost:3000
```

Fill in `.env.local` before seeding:

- **Required:** the Supabase URL, anon key, service role key and database URL, `APP_URL=http://localhost:3000`, a random `CRON_SECRET`, and the three `SEED_*_PASSWORD` values.
- **For card payments:** a Stripe test key (`sk_test_…`) and the webhook secret printed by `stripe listen --all-snapshot --forward-to localhost:3000/api/stripe/webhook`. Without them the Pay button is switched off with a message, and everything else works.
- **For Coverage Match and the assistant:** `AI_API_KEY`. Anthropic and OpenRouter keys work on their own; an OpenAI key also needs `AI_MODEL`. Without a key, articles whose brief includes a key message, person or product wait for a person to check them, and the assistant says it's offline.
- **For real email:** a Resend key, or the SMTP settings of any mail account. Without it, local email arrives in the inbox at http://127.0.0.1:54324.

`pnpm db:seed` deletes all wallet data and rebuilds the demo. It refuses to touch a remote database unless `SEED_CONFIRM=wipe` is set.

## How it fits together

```mermaid
flowchart LR
  B[Browser] --> N["Next.js<br/>pages and server actions"]
  N -->|RPC functions| F["Postgres functions<br/>all money logic"]
  F --> L[("Append-only ledger<br/>and credit lots")]
  N -->|create checkout| S[Stripe]
  S -->|signed webhook| W["/api/stripe/webhook"]
  W -->|credit_topup| F
  C[Scheduled jobs] -->|expiry, nudges, deadlines| F
  C -->|re-check live articles| V
  N -->|published link| V["Coverage Match<br/>fetch, compare, decide"]
  V -->|evidence only| A["AI model"]
  V -->|result| F
  N -->|questions| H["Wallet Assistant<br/>read-only tools"]
  H --> A
  H -->|the user's own access| L
  N --> E["Email<br/>Resend"]
```

Built with Next.js 15, React 19, TypeScript, Tailwind CSS 4, Supabase (Postgres, Auth, Storage), Stripe Checkout, Resend, and the Anthropic or OpenAI SDK.

## Where the money logic lives

**All money changes go through Postgres functions.** Never update a balance, ledger entry, credit lot or placement charge directly, from the app or by hand.

- The functions are in [supabase/migrations/20261225000002_money.sql](supabase/migrations/20261225000002_money.sql). Each one locks the client's row first, so two requests can't spend the same credit.
- Amounts are whole fils (1 AED = 100 fils) and percentages are basis points. There is no decimal arithmetic on money.
- The ledger is append-only. Mistakes are corrected with a new entry, never an edit.
- Only the Stripe webhook credits a card payment. The success page just waits for it.
- Row-level security means a client can read only their own brand's data.

| Folder | Contents |
|---|---|
| `app/` | Client pages, admin pages, API routes |
| `components/` | Interface |
| `lib/` | Money formatting, server actions, Stripe, email, PDFs |
| `lib/verification/` | Coverage Match: fetching, comparing, deciding |
| `lib/ai/` | The model connection and the prompts |
| `lib/assistant/` | The assistant's tools and answer cards |
| `messages/` | English and Arabic text |
| `supabase/` | Migrations, seed, auth email templates |
| `tests/` | Unit, database and browser tests |

## How Coverage Match decides

The AI gathers evidence. Fixed rules decide, and only Postgres functions move money.

1. The server fetches the article, extracts its text and stores a snapshot. Private network addresses are blocked.
2. Code checks the facts: the brand name in English or Arabic, required links and the language.
3. The model reads the article twice for key messages, people and products. For each point it must return an exact quote.
4. Code looks for every quote in the article. A point counts as met only if both readings agree and the quote is really there.
5. If every required point is met, the placement goes live and the credit is deducted. Otherwise it waits in **Admin → Review**, and the credit stays reserved.

The model's answer can't approve an article by itself, and instructions hidden in a page don't change the result. The rule is `passes()` in [lib/verification/decide.ts](lib/verification/decide.ts).

**To add a test article,** add an entry to [tests/fixtures/articles/index.ts](tests/fixtures/articles/index.ts) with the page, the brief, the model's answers and the outcome you expect. `pnpm test:unit` picks it up.

**To change the provider or model,** set the variables below and restart. No code changes are needed.

| Variable | Meaning |
|---|---|
| `AI_API_KEY` | Server only |
| `AI_MODEL` | The provider's model name. Defaults to Claude Opus 5.6 with an Anthropic or OpenRouter key. It must support tool calls and JSON output that follows a schema |
| `AI_PROVIDER` | `anthropic`, `openai` or `openrouter`. Worked out from the key if empty |
| `AI_BASE_URL` | Only for another service that uses the OpenAI format |
| `AI_PRICE_IN`, `AI_PRICE_OUT` | US dollars per million tokens, used to count spending on models the app doesn't know |
| `AI_MONTHLY_SPEND_CAP_USD` | An upper limit on top of the one in Admin → Rules |

**Prompts are versioned** in `lib/ai/prompts/`, and each check stores the version it used. To change one, add a new file such as `coverage-v2.ts` instead of editing the old one.

The number of readings, the monthly spending limit, the assistant's hourly limit, the guarantee length and the feature switches are all in **Admin → Rules**.

## Changing a business rule

Sign in as an admin and open **Admin → Rules**. Every save creates a new version and an audit entry, and shows the highest discount a client could reach. Past top-ups and placements keep the rules they were priced under. Only an owner can change the margin ceiling.

## Tests

```bash
pnpm lint && pnpm typecheck
pnpm test:unit           # money, formatting, English/Arabic parity
pnpm test:integration    # needs the local database running
pnpm test:e2e            # see below
```

The database tests run in transactions that are rolled back. They prove the main scenarios to the fils: a AED 25,000 top-up with bonus and three bookings, a refund after a story went live, the "AED 2,900 to go" nudge, and a request the client can't afford. Three more cover partial credit, a guarantee refund after an article is taken down, and the assistant's limits. The suite also covers expiry, simultaneous requests, access rules and the margin ceiling.

The browser tests repeat the main journeys on desktop and phone sizes. They use a stand-in for the AI model, which starts by itself, and need a build and a stand-in for Stripe, and they leave test clients behind, so seed again afterwards:

```bash
pnpm exec playwright install chromium
docker run -d --rm --name stripe-mock -p 127.0.0.1:12111:12111 stripe/stripe-mock
pnpm build && pnpm test:e2e
docker stop stripe-mock && pnpm db:seed
```

## Deploying

1. **Supabase.** Create a project (Mumbai is the closest match to the region in `vercel.json`). Copy `.env.example` to `.env.online`, which git ignores, and fill it in. Use the **Session pooler** connection string for `SUPABASE_DB_URL`.
2. **Database.** Run `pnpm exec supabase db push --db-url "<the same connection string>"`. To load the demo data, run the seed with `SEED_ENV=.env.online` and `SEED_CONFIRM=wipe` set. It deletes all wallet data first.
3. **Vercel.** Import the repository and add the variables from `.env.online`, except `SUPABASE_DB_URL` and the `SEED_*` passwords, which the website doesn't use. Set `APP_URL` to the site's address and redeploy.
4. **Stripe.** Add a webhook endpoint at `<APP_URL>/api/stripe/webhook`, put its secret in `STRIPE_WEBHOOK_SECRET` and redeploy. The handled events are listed in `app/api/stripe/webhook/route.ts`.
5. **Auth emails.** In Supabase, set the Site URL to `APP_URL`. Supabase's built-in email only reaches your own team, so connect an email provider (custom SMTP) and paste in the templates from `supabase/templates`. Until then, a demo can switch off "Confirm email". Don't launch that way: people could sign up with an address that isn't theirs.
6. **AI.** Add `AI_API_KEY` to Vercel and redeploy. An OpenRouter account also needs credit: with too little, checks wait for a person and the assistant says it is offline.

`vercel.json` runs credit expiry, reminders and article checks once a day, because Vercel's free plan rejects anything more frequent. An article is also checked as soon as its link is added, or when an admin presses **Check now**. Reminders also run after every wallet change. On a paid plan, set `nudges` to `0 * * * *`, `watchdog` to `0 */6 * * *` and `run-jobs` to `* * * * *`. The guarantee is designed for a check every 6 hours in the first two days.

## Known limitations

- Card top-ups, automatic top-ups, declined cards and card refunds have been checked in a Stripe sandbox, but never with live payments.
- Coverage Match and the assistant have been tried with a real AI model on the live site, but only on a few cases. The automated tests use a stand-in model.
- Email is not connected on the live site, so password resets and email notices do not arrive there. In-app notifications work.
- Articles behind a paywall or built entirely in the browser may not be readable. They go to a person, who can paste the text.
- Rate card prices, turnaround times and audience figures are placeholders, as are the seller name, address and tax number on invoices.
- The VAT treatment needs an accountant's confirmation before launch.
- The admin side is in English only.
- There is no WhatsApp channel, and no referral credit because its rules haven't been decided.

## More

- [Full specification](docs/SPEC.md) and the [verified coverage add-on](docs/SPEC-ADDON.md)
- [Business rules](docs/BUSINESS_RULES.md)
- [Build log](docs/BUILD_LOG.md): decisions, and mistakes caught along the way
