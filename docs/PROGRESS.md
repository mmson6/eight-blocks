# Progress

For whoever opens this code next, a person or a tool. `BUILD_PLAN.md` has the milestones, `NEEDS_MIKE.md` what only the product owner can do. This page says where the code stands and how to go on.

## Where it stands, December 31, 2026

The name is Eight Blocks since December 27 (`decisions/0027`).

Built and tried here, on one machine without internet accounts:

- Every page of the website, for customers, roasteries, businesses and ourselves. Every timed job, every email, every call.
- Versions 1.1 and 1.2: points, taste, regular orders, gifts, invitations, wholesale, a second city, the numbers of an owner with Shopify, Square and the bank.
- The app for customers, on iPhone and Android: every screen of version 1.0 and of 1.1. That is the order on the lock screen, “I am here”, widgets, Siri, the menu on the icon, a card in the wallet and passkeys. `MOBILE.md` says where it stands and what a real phone still has to show.
- The app for roasteries, on phones and tablets: the day of a shop, from the bag at the counter to the week on Monday. It keeps what somebody taps without a signal, and it rings when a customer is there.
- The way online: a database on a login without special rights, image folders for the API and the website, a rehearsal of the first day from an empty database to an open city.

Not there:

- **The apps on a real phone or tablet.** They ran in simulated ones on GitHub's machines, and nobody has held them in the hand.
- **Anything with a real company behind it.** Stripe, EasyPost, Resend, Shopify, Square, Google and Apple were never called from here. Each adapter follows their documents and is tested with their own examples.
- **Docker, Fly.io, Neon.** The `Dockerfile`, the two `fly.*.toml` and the workflow for a release were written by their documents and never ran there. The tests ran on GitHub for the first time on 2026-12-27, also in Safari's engine.

## Paused here, December 31, 2026

Everything is on the branch `mobile-next`, and nothing in it is half done.

**Checked on this version:** the tests that need no server and no browser, the types, and `pnpm lint`.

**Not run yet since the code was made simpler that day:** the whole of `apps/stage`, and all browser tests. On the code from before, every test over HTTP that is left had passed. Both apps were built and ran in simulated Android phones at GitHub, a little earlier. One step of the app for customers failed there, because the phone swallowed the first tap. `walk.mjs` tries it twice now, and that has not run again. Nothing of this version ran on a simulated iPhone or iPad.

**Next, in this order:**

1. Run everything once: `apps/stage`, the browser tests of both apps, and the website on its three screens.
2. One place for what is true about an order. It is begun on the branch `begun/order-situation`: `packages/core/src/orders/situation.ts` names twenty situations. The server writes the one that is true on every order that it sends, as `is`. Each page, list and widget then has one text for each of them, in a `Record`, so a new one does not compile until all of them know what to say. Begin with `order-words.ts` of the website and `star.ts` and `brief.ts` of the app.
3. Three places that it has to put right. They were found by reading, and nobody has tried them. When a roast is stopped and we have not written to anybody yet, the list of orders and the first page still say that the bag is ready, while its own page says that it stays in the shop. In the same hours the list says “Please do not drink it” about a box that is on its way, and its page does not. And the widget never says it.
4. Limits for long and tangled functions and for long files, in `biome.json`.
5. What tablets ask every ten seconds and what the clock does every minute, measured with many orders.
6. The iPhone and iPad builds at GitHub, four a month at most.
7. One review by the rules in `CLAUDE.md`, one look at its repairs, and then the hand-over.

**Waits for Mike:** the longer set of rules from December 31, with its four questions. Nothing of it is in the code before his yes.

## How to go on

1. Read `CLAUDE.md`. Its rules are short, and the tests hold most of them.
2. `pnpm demo` shows the whole product with a clock that can be moved. Its desk is `/test/demo`.
3. A change starts with its situation in `FLOWS.md` and a test that fails. Then the rule in `packages/core`, the use case, the SQL in `packages/adapters/src/postgres/stores`, the call in `packages/contracts`, the page.
4. Before a commit: `pnpm lint && pnpm typecheck && pnpm test`, `pnpm openapi` if a call changed, `pnpm --filter @eightblocks/adapters schema` after a migration, and the browser test of the situation on one screen.
5. Before a release: all three screens, `pnpm e2e`. The run fails if a situation, a page, an email or a call has no test.

## Where things are

| Where | What |
| --- | --- |
| `packages/core/src/<module>` | Rules, pure functions. Modules never import each other, only `shared` |
| `packages/core/src/ports` | What stands outside: payments, email, labels, secrets, `UnitOfWork` |
| `packages/core/src/use-cases` | Joins rules, ports and `Tx` (`tx.ts`: what a use case may read and write) |
| `packages/core/src/testing` | Working fakes of the ports |
| `packages/adapters/src/postgres/stores` | The SQL behind `Tx`. `asSystem` for rows that only our own code may write |
| `packages/adapters/src/postgres/menu.ts` | What shops sell now. Lists, coffee page, bag and checkout all read this |
| `packages/adapters/src/<company>` | One folder for each company outside |
| `packages/contracts` | `endpoint({...})`: one description for check, types, OpenAPI, client and the stranger test |
| `packages/backend` | Awilix container, settings, jobs, emails. Used by `apps/api` and `apps/worker` |
| `apps/mobile`, `apps/roasters` | The two apps. How they are made of parts: `MOBILE.md`, part 2 |
| `packages/phone` | What both of them need |
| `apps/web/src/frames` | The frames of the pages: site, bare, shop, ours |
| `apps/web/src/server` | How a page asks the API, and who is asking |
| `apps/stage/src/given*.ts` | What a test can make: a shop, an order, a week, a letter |

## What was learned on the way

- Two browser runs at once on a small machine make each other fail. One at a time.
- A test that types into a field before the page is ready loses the letters. `open(page, …)` and `press` wait for it.
- In a browser test the worker comes up to two seconds after a press, as on the internet. Whoever expects an email or a refund waits for it (`given.mail`), and a page that shows something on its way looks again by itself (`apps/web/src/browser/look-soon.tsx`).
- A new city, a new shop, an empty list: the first day of everything was where the faults were. `day-one.spec.ts` walks through it.
- `pnpm` in an image wants to install before it runs a script. The images start `node` directly.
- What Next calls `reset` on its error page shows the answer that failed once more. Only a new load asks again (`app/error.tsx`).
- A switch that counts at once must not use `useCall`: that one drops a second press while the first is on its way. `useAtOnce` keeps them in a line.
- A call that must happen once goes through `useCall` and takes the key that `run` hands it. A key made on the spot (`crypto.randomUUID()`) is another one for the next press, and then an order whose answer got lost is ordered twice.
- What a browser lays out right a phone may not. A view that gets `flex` only when a tablet is turned keeps its old height as its width there (`share` in `packages/phone/kit/box.tsx`). So the runs on simulated devices turn a tablet while a page is open.
- The words of a notice or a widget count people, bags or boxes. The rows behind them are orders, and somebody can have two. `heads` in the app and `people` in `team-mails.ts` do it right.
- An adapter from memory is a guess. The first one for EasyPost was one, and half of it was wrong: a lost answer would have bought two labels. Open the company's page for each call, and write its address beside the code.
- A company says what is possible in its manual, and what is allowed in the rules of its store. Shopify's manual had everything for our button, and its rules forbade it (`decisions/0026`).
- One press in many thousands said that our server cannot be reached, and it was there. Next passes calls on over lines that it keeps open, and does not notice when the other side closes a quiet one. So `apps/web/proxy.ts` asks for a line of its own for each call. When a browser test fails once and never again, read `test-results/logs` first: “Failed to proxy” stood there.
- A policy of the database refuses a row (42501) when somebody is taken off the team while they press. That is no mistake, and the door is asked once more (`apps/api/src/open.ts`). If it still opens, the policy is wrong.
- A set is no roast. Whatever stops, follows or tells about beans has to take the coffees in it, one by one (`coffeesIn`).
- The busy month (`busy.test.ts`) finds what nobody would think of testing. When it fails, its seed plays the same month again: `BUSY_SEED=311 BUSY_ROUNDS=40 BUSY_PEOPLE=14 BUSY_TELL=1`.
