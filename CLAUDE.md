# Working in this repo

Eight Blocks is a marketplace for local coffee roasteries. Agents write, review and repair nearly all of this code, so it has to stay small enough for the next one to understand. Why these rules are as they are: `docs/decisions/0047`.

## Before you write

1. **Make the smallest change that solves the stated problem for good.** No option, layer, field or helper that nothing uses yet.
2. **Look for the home first.** Search for where this rule, fact or sentence already stands, and change it there.
3. **Take something out.** The pull request says what this change removed, or why nothing could go.
4. **Ask Mike instead of guessing** when a business rule is in none of the documents below, when a limit would have to go up, or when you want a new vendor, dependency or module.

## Each thing has one home

1. **What happened:** the database, read in `packages/adapters`.
2. **What is true right now, and what is possible:** one function for each kind of thing, in `packages/core`, such as `orderNow`. The server asks it and sends its answer (`state`).
3. **How we say it:** `packages/words`, one text for each situation and each reader.
4. **How it looks:** the website, the two apps, emails, notices, widgets.

- **A screen decides nothing.** The API sends the answer and never the facts behind it, such as `status`. If the answer does not say enough, make the function say more. Then every page, email, widget and app that people already have gets it at once.
- **A situation carries the facts that its texts need,** so nobody works them out a second time. Two situations that somebody has to ask about together get one helper beside the function, such as `isInTheShop`.
- **Words are an object with one text for each situation** (`Says`, read with `say`). One that is forgotten does not compile. Words that only one page says stand beside that page.
- **Whoever may know less gets less:** the friend who picks up, whoever gets a gift and a card in a wallet have a function of their own (`codeNow`, `giftNow`, `walletShows`), and never the state of the order.
- **Who may do what** comes from the server (`can`), for the roles of a team as well.
- Two pieces of code that look alike may stand side by side until there is a third. A business rule may not, not even once.

## A feature

- One pull request into `main` does one thing and adds at most 400 lines of product code. Split a larger one into steps that each work.
- From the inside out: the rule in `core`, the use case, the SQL, the call, the words, the screens.

## A bug

1. **Show it** with a command or a test that fails on the code as it is.
2. **Find the cause and its home.** Then look where else the same cause shows.
3. **Repair the cause,** not the screen on which somebody saw it.
4. **The second time the same kind of bug comes up, do not patch it again.** Change the structure so that it cannot happen: a type, a constraint in the database, one function instead of three.
5. **Add at most one test,** best as one more row of a table that is there. Add none if the compiler or the database forbids it from now on.

## Tests

- **In the browser everything is seen once:** each situation, page, email and call has a test there, and no test only repeats others.
- **Below the browser** a test must be able to fail for something that costs somebody money, safety, data or a main job, and no other test may already fail for it.
- **Never change or delete a test so that your change passes.** If what it checks is no longer right, the pull request says which behavior changed and who decided it. If the task and a test contradict each other, stop and ask.
- Read `.claude/rules/tests.md` before you add, change or delete one.

## Review

- **Each change is reviewed once,** by the `reviewer` agent, which did not write it and follows `REVIEW.md`. Repair the Important findings, let it look at the repairs once, and the review is over. There is no third round.
- **Money, who may see or do what, private data, unsafe coffee:** two reviewers, and neither sees the other's answer before its own.
- **Do not repair nits in the same change.** Note them in `docs/FINDINGS.md`.
- When the verdict is SOUND, the last commit message has the line `Reviewed: sound`.
- **Asked to review the code or to check everything again, run `pnpm sound` first.** If it says SOUND, answer that and stop. If not, work on what it lists and on nothing else. "Nothing Important found" is a good result and never a reason to look for more.

## Done

- `pnpm lint && pnpm typecheck && pnpm test && pnpm sound --change` passes. Paste the last lines.
- After a changed call: `pnpm openapi`. After a new migration: `pnpm --filter @eightblocks/adapters schema`.
- You have looked at each changed page at 390 and 1280 pixels. A change that nobody should see proves it with `pnpm said` (`.claude/rules/tests.md`).
- Titles and names use words that a search finds: "orders: hold a bag two days longer". A test name says the case and the result.

## What always holds

The rest of these, with the function that holds each one, is in `.claude/rules/domain.md`.

1. **`apps → adapters → core`.** `core` never imports Fastify, Kysely, Stripe, Next or any vendor SDK. It reaches the outside through a port. The website imports `contracts`, `words`, `ui` and `@eightblocks/core/live`, nothing else. The apps the same, with `phone` instead of `ui`.
2. **Money is integer cents,** rounded once, at the edge. Every movement is a ledger entry whose postings sum to zero, written in the same transaction as the state change.
3. **No rate or amount in the code or in a sentence.** They come from `fee_plan`, `promo_rule`, `points_policy`, `sales_tax_rate`, `sales_tax_rule` and `market`, or from one constant in `core`. Never invent a rate, a policy or copy.
4. **Time goes through `Clock`.** No `new Date()` in `core`.
5. **Side effects go through the outbox.** No email and no vendor call inside a request transaction.
6. **Every database call goes through `withActor`, a reading one through `withLook`** (in a use case: `unit.run`, `unit.look`), with the narrowest actor that works. What runs in `unit.run` can begin again, so it remembers nothing outside of itself. A new table declares its row-level security in the same migration.
7. **An order changes only through `applyAction`** (`packages/core/src/orders/transitions.ts`).
8. **A migration that has run on a server is never edited.** A change is a new file: first add, later remove. A call that a released app uses only ever gets more fields, and never a new situation (`pnpm api:check`).
9. **Nothing names a city.** Place-bound data hangs off `market`, and times use the roastery's time zone.
10. **It works for many.** A list is read by key and has an end. A call asks the database as often for many rows as for a few. What runs every minute reads through an index. The API keeps nothing in memory that another server would miss. Slow work goes to the worker.

## Where things stand

- What the product does: `docs/PRODUCT.md`. What may happen to an order, and who pays: `docs/FLOWS.md`. What goes wrong with one: `docs/PROBLEMS.md`
- Owners and teams: `docs/OWNERS.md`. Their numbers: `docs/NUMBERS.md`. Cafés and offices: `docs/WHOLESALE.md`
- Timed jobs and messages: `docs/JOBS_AND_MESSAGES.md`. A new message needs its line there first
- How the system is made: `docs/ARCHITECTURE.md`, `docs/PRINCIPLES.md`, `docs/TABLES.md`, `docs/CALLS.md`, `docs/decisions/`. The apps: `docs/MOBILE.md`. The look: `docs/DESIGN.md`
- What is open: `docs/BUILD_PLAN.md`, `docs/FINDINGS.md`, `docs/NEEDS_MIKE.md`. Servers: `docs/DEPLOY.md`

A rule marked **(proposed)** is not confirmed. Keep its number in one place, so that another answer is a small change.
