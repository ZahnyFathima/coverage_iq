# Build log

Built with Claude Code. Feeds the "AI build log" in the submission.

## Status
- [x] Part 1: foundation, auth, onboarding, money core, seed, scenario tests
- [x] Part 2: top-up, invoices, wallet home, rate card and requests, placements, transactions, rewards
- [x] Part 3: admin app, notification centre, email, scheduled jobs
- [x] Part 4: landing page, how-it-works, Arabic, polish, CI file, README
- [x] A card top-up through a real Stripe sandbox: checkout, webhook, credit, bonus and invoice
- [x] Deployment of the core product to Vercel and Supabase
- [x] Add-on built: Coverage Match, Live Coverage Guarantee, Wallet Assistant, opening animation
- [x] Add-on online
- [x] A check with a real AI model: the assistant and one article check on the live site
- [x] Page layouts redesigned, then a full review of the code and every page
- [x] Automatic top-up, a declined card and a card refund against the real Stripe sandbox
- [ ] Email on the live site (the code now accepts any mail account; it needs one to send from)

## Where generated work was wrong, and how it was caught
- Arabic amounts wrapped the currency mark onto its own line on mobile. Found by looking at the 375px screenshot; every automated test had passed.
- A browser test matched a balance that is hidden on mobile. The test was wrong, not the app.

- Saving a profile failed with a permission error, because a timestamp trigger used a clock function that signed-in users couldn't run. Auto top-up, preferences and invites had the same fault. Found by the browser tests; the database tests had only used the money functions. Fixed in migration 6 with a regression test.
- The "Confirming your payment" page could stay stuck after the payment was credited, because it asked for a refresh only once. It failed in one test run out of several, and the trace showed why. It now retries until the page changes.
- The Arabic countdown read "223:36:21" instead of "2 days 23:36:21", and Arabic minus signs sat on the wrong side. Found by looking at screenshots.

- Invoice PDFs worked locally but returned an error on Vercel. The build left out parts of the PDF library, which only showed up once the site was live. Reproduced by running the PDF code with only the files the build traces; fixed with `.npmrc` and `next.config.ts`.

- Under load, the landing page and "How your wallet works" were sometimes drawn twice, with a React error in the console. It looked like a flaky test, and two guesses at the cause (screenshots, then the button component) were wrong. Recording the moment of the error showed the page starting before all its data had arrived. A loading boundary fixed it: 11 errors in 30 loads of the landing page before, none in 155 loads across four pages with a first version, and none in 35 with the `loading.tsx` files used now.
- After an article check finished, the admin review page sometimes kept showing "Verifying" until it was reloaded: the server sent the new status, but the browser didn't show it. The page now asks a small endpoint whether the check is done, and reloads itself once if it still shows the old status. The first version of this could start a new reload every 3 seconds and never finish on a slow connection, so it now stops its timers first.
- A partial-credit test passed or failed depending on speed. An open dialog hides the page behind it from the test, so "the card is gone" was true before the save had finished. The test now waits for the dialog to close.

- The first real AI calls were refused for lack of credit although the account had some. No answer limit was set, so the AI service reserved credit for the longest possible answer. Answers now have a limit.
- The final review found that an automatic top-up which failed for a reason other than the card stayed "pending" and blocked every later one. Found by reading the code; it is now always closed.
- After a partial credit, the "Cancel and refund" window showed the full price instead of what was left. The refund itself was right; only the window was wrong. Found in the same review and checked on a real case.
- The top bar kept the old balance and tier after the team changed something, while the page below showed the new ones. Found by rehearsing the demo with two windows open. The wallet now updates when someone comes back to it.
- Eleven known security problems in outside libraries were cleared by updating them.

## Checks on the tests themselves
- The integration suite passed first time, so two rules were broken on purpose. Spending paid credit before bonus failed 3 tests; removing the wallet lock failed the concurrency test.

## Decisions that differ from or add to the spec
- Muted text is #5C5C5C, not #8C8C8C, which fails WCAG AA on the canvas (section 12.5 asks for this).
- `offers` has a `language` column: the seeded offer targets Arabic-language titles, which `pub_tier` alone cannot express.
- `lot_movements` records which lots each ledger entry touched, so refunds return to their exact lots.
- Maha & Moss's two live placements use admin-lowered prices, because no two list prices add up to AED 12,100.
- Reminders run daily on Vercel, not hourly as in the spec, because the free plan refuses to deploy hourly jobs. They still run after every wallet change.
- Add-on: briefs can be edited while *requested* or *pitching*. The add-on spec says both this and *requested* only (section 10).
- Add-on: clearing an assistant conversation hides it rather than deleting it, so clearing can't reset the hourly limit.
- Add-on: the number of readings, the assistant limit and the feature switches are in Admin → Rules, not environment variables, so they can change without a deployment and are audited.
- Add-on: receipts in the demo data were written by hand and are stored with the model name "seed". They are not AI output.
- Add-on: the first key message is required on new requests, because a brief without one gives nothing to verify beyond the brand name.
- Add-on: a staff version of the assistant is included, which the spec lists as optional.
