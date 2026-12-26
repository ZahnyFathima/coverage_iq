# Build log

Built with Claude Code. Feeds the "AI build log" in the submission.

## Status
- [x] Part 1: foundation, auth, onboarding, money core, seed, scenario tests
- [x] Part 2: top-up, invoices, wallet home, rate card and requests, placements, transactions, rewards
- [x] Part 3: admin app, notification centre, email, scheduled jobs
- [x] Part 4: landing page, how-it-works, Arabic, polish, CI file, README
- [x] A card top-up through a real Stripe sandbox: checkout, webhook, credit, bonus and invoice
- [ ] Deployment (needs accounts)

## Where generated work was wrong, and how it was caught
- Arabic amounts wrapped the currency mark onto its own line on mobile. Found by looking at the 375px screenshot; every automated test had passed.
- A browser test matched a balance that is hidden on mobile. The test was wrong, not the app.

- Saving a profile failed with a permission error, because a timestamp trigger used a clock function that signed-in users couldn't run. Auto top-up, preferences and invites had the same fault. Found by the browser tests; the database tests had only used the money functions. Fixed in migration 6 with a regression test.
- The "Confirming your payment" page could stay stuck after the payment was credited, because it asked for a refresh only once. It failed in one test run out of several, and the trace showed why. It now retries until the page changes.
- The Arabic countdown read "223:36:21" instead of "2 days 23:36:21", and Arabic minus signs sat on the wrong side. Found by looking at screenshots.

- Invoice PDFs worked locally but returned an error on Vercel. The build left out parts of the PDF library, which only showed up once the site was live. Reproduced by running the PDF code with only the files the build traces; fixed with `.npmrc` and `next.config.ts`.

## Checks on the tests themselves
- The integration suite passed first time, so two rules were broken on purpose. Spending paid credit before bonus failed 3 tests; removing the wallet lock failed the concurrency test.

## Decisions that differ from or add to the spec
- Muted text is #5C5C5C, not #8C8C8C, which fails WCAG AA on the canvas (section 12.5 asks for this).
- `offers` has a `language` column: the seeded offer targets Arabic-language titles, which `pub_tier` alone cannot express.
- `lot_movements` records which lots each ledger entry touched, so refunds return to their exact lots.
- Maha & Moss's two live placements use admin-lowered prices, because no two list prices add up to AED 12,100.
- Reminders run daily on Vercel, not hourly as in the spec, because the free plan refuses to deploy hourly jobs. They still run after every wallet change.
