# Eight Blocks: design principles for the code

`ARCHITECTURE.md` says what the system is made of. This file says by which principles we write it, and what stops us when we break one. A principle that nothing checks is gone after the first busy week, so each one has a check that runs by itself.

| # | Principle | In this code | What stops us |
| --- | --- | --- | --- |
| 1 | **Rules in the middle, tools at the edge** (ports and adapters) | `apps → adapters → core`. `core` knows no framework, database, vendor or clock | `scripts/check-boundaries.mjs` |
| 2 | **What a piece of code needs is handed to it** (dependency injection) | A use case is a function that receives its tools: `makeHandOver({ unit, clock })`. Awilix joins them in one file, `packages/backend/src/container.ts` | The compiler, and a server that refuses to start |
| 3 | **One use case, one transaction** | The new state, the ledger entry and the outgoing message are saved together, or nothing is | What writes exists only inside `UnitOfWork.run`. In `UnitOfWork.look` the database refuses every change |
| 4 | **One backend, in modules with walls** (modular monolith) | `orders`, `pricing`, `business` and the others never import each other. They are released together | `scripts/check-boundaries.mjs`: a folder of `core` is a module with a wall |
| 5 | **One API for every client** (contract first) | One Zod schema makes the check, the types, the document and the client. The website and both apps use the same calls | CI fails if a file made from the schemas is old, or if a change would break an app that somebody has (`scripts/check-api-changes.mjs`) |
| 6 | **Each thing has one home** | One function in `core` decides how a thing stands, and the API sends its answer (`state`). How we say it stands in `packages/words`. A screen decides nothing | No call sends a `status` (`check-boundaries.mjs`). Words are typed by situation, so a forgotten one does not compile. Numbers of a rule stand in `shared/limits.ts`, addresses in `paths.ts` |
| 7 | **Anything can happen twice, or stop halfway** (idempotency) | A key for every call that creates something, and the same key again when its answer got lost. An outbox for messages, jobs that may run again | Tests that press twice at the same moment, lose an answer, and run each job twice |
| 8 | **Everything is seen once in a real browser, and every rule is proven once** | Every situation, page, email and call has a browser test. Below them, small tests prove each rule for every amount and date (parts 3 and 4) | A full run fails if something has no browser test, or if a test shows nothing of its own (`apps/e2e/src/lists.ts`). Limits for planted faults |
| 9 | **Closed until somebody opens it** (least privilege) | The database shows each person only their rows. The API asks again | Tests as a stranger for every table and every call |
| 10 | **Measured before it is made faster** | Budgets for pages, calls and questions (part 6) | `pnpm size` each night, and a test that a list asks as often for many rows as for a few |
| 11 | **Small steps that could go live any day** | One change does one thing and is reviewed once. The database grows first and shrinks later | `pnpm sound --change`, and all checks on GitHub |
| 12 | **We can see what happened** | One word from the tap to the email. What breaks is on a list (10.30), and rings. No personal data in a log or on that list | A test on the log lines, one on the word, one on what an error may say |

## 1. How the code is cut

- **`core` decides, the rest does.** A rule is a pure function: facts in, decision out. A use case loads the facts, lets the rule decide, and saves the result ([ports and adapters](https://alistaircockburn.com/Bio/Hexagonal-Architecture-for-Programmers)).
- **One repository, one backend.** The website, the API, the worker and the apps are released separately. The modules are not: one order touches the order, the fee, the ledger and the message, and here all of it is saved in one transaction. [Fowler's advice](https://martinfowler.com/bliki/MonolithFirst.html) is to start as one, because the right borders show only later. The walls keep the way open.
- **One word for one thing.** The code uses the words of the documents: roast, bag, hand over, kept.
- **Written when the first page needs it.** No port, helper or component “for later”. Two similar pieces of code may stand side by side. A rule may not.

## 2. Dependency injection

A factory receives what the use case needs and returns the use case. It asks for nothing else, reads no global and knows no container.

```ts
export const makeHandOver =
  ({ unit, clock }: ShopDeps) =>
  (m: Member, number: string, o: HandOver): Promise<void> =>
    unit.run(whoIs(m), async (tx) => {
      const now = clock.now();
      const order = await orderAt(tx, m, number);
      // …
      const to = may(order, "hand_over", "roastery", now); // the rule decides, or throws
      await tx.orders.step(order, { to, event: "handed_over", at: now, by: byMember(m) });
      await tx.orders.release(order.id, now); // the money of the shop
      await tx.outbox.add({ kind: "email", email: "picked_up", about: { orderId: order.id } });
    });
```

Once for the API and the worker (`packages/backend/src/container.ts`):

```ts
const container = createContainer<App>({ injectionMode: InjectionMode.PROXY, strict: true });
for (const [name, value] of Object.entries(outside)) container.register(name, asValue(value));
for (const [name, make] of Object.entries(USE_CASES)) container.register(name, asFunction(make).singleton());
// Build everything once, here. A mistake becomes a server that does not start, not an order that fails.
for (const name of names) container.resolve(name);
```

`outside` is the list of the companies and the clock. Production hands in the real ones (`production.ts`), every test the fakes of `packages/core/src/testing`. Nothing else differs between the two.

1. Only `container.ts` imports Awilix. No other file resolves anything by name. If we ever want to join everything by hand, the factories do not change.
2. The container holds what lives as long as the server. Who is asking and the open transaction are arguments.
3. A forgotten dependency is an error of the compiler, and everything is built once when the server starts. Awilix alone would notice it at the first use, so a customer would have been the first to know.

## 3. Tests

Two questions need two kinds of tests. **Does it work for a person?** Playwright answers that, for every situation (part 4). **Is the rule right for every amount, every date and two people at once?** Small tests answer that in milliseconds. Nothing is seen twice, and a rule is tested at the lowest level that can show the mistake. Which test is worth having: `.claude/rules/tests.md`.

| Level | Proves | With |
| --- | --- | --- |
| Compiler and lint | Wiring, walls, no forgotten `await` | TypeScript, Biome, our own checks in `scripts/` |
| Rules | Every rule and every edge | Vitest. For money also thousands of made-up orders (fast-check) |
| Use cases | Order of steps, who may, all or nothing | Over HTTP, through the real API and a real PostgreSQL. Only the companies outside are fakes (`apps/stage`, `decisions/0007`) |
| Adapters | SQL, constraints, who sees which row, two people at once, what the companies send us | A real PostgreSQL, and the companies' own examples |
| A stranger at every door | Nobody gets in where nobody opened, and whoever may come in is let in | Each call as nobody, as another customer, as staff of another shop (`doors.test.ts`) |
| Every link | Nobody is sent to a page that is not there, or not for them | Fourteen kinds of people follow every link that they find (`every-link.spec.ts`) |
| A busy month | That orders, invoices and money come to a right end when everybody presses at once | A crowd that throws dice (`busy.test.ts`) |
| Situations | The real website, both apps, API and database, as a person sees them | Playwright |

1. **Fakes, not mocks.** A fake is a small working version in memory. A mock only checks which functions were called, and such tests [break easily](https://abseil.io/resources/swe-book/html/ch13.html). No `vi.mock` on our own code. Until we have accounts at the companies, each adapter is tested with the examples of its company, and `NEEDS_MIKE.md` lists what nobody has seen yet.
2. **A real database.** SQL, constraints and policies are half of our safety. Each test has a database of its own, copied from a template in a tenth of a second.
3. **Time is given, never read.** Tests share nothing and wait for nothing.
4. **A test that sometimes fails** has a week to be repaired, or it goes: people stop looking at a red light that is often wrong ([Fowler](https://martinfowler.com/articles/nonDeterminism.html)).

**Coverage is a smoke alarm, not a goal.** It shows what no test touched, and not whether a test would notice a mistake. So the code for prices, tax, points, refunds and the books is changed a little in hundreds of places (`pnpm --filter @eightblocks/core faults`), and at least 90% of that has to be noticed.

**The crowd finds the most.** In `busy.test.ts` customers, shops, cafés, banks, the mail and one of us press what the API offers, at the same moment and in the wrong moment. Then a hundred days pass, and it has to be true that every order is over, nobody got two things for one bag, each statement adds up, and our books say the same as Stripe's list to the cent. It led to more than forty mistakes that all other tests had missed. A run is repeated with its number: `BUSY_SEED=31 BUSY_ROUNDS=60 BUSY_PEOPLE=20 BUSY_TELL=1 pnpm vitest run test/busy.test.ts` in `apps/stage`. Every change plays the same month, and at night others are played.

**What stands in two places is compared by a program,** because no test fails for something that nobody wrote:

| What must fit together | Who looks |
| --- | --- |
| A link, and a page at its other end | `scripts/check-addresses.mjs` |
| What a file hands out, and somebody in the product who uses it | `scripts/check-unused.mjs` |
| The name of a style, and one meaning for it on every page | `scripts/check-styles.mjs` |
| What a button of the website and of our two apps says when it did not work | `scripts/check-buttons.mjs` |
| A page that is made on the server, and only components from what runs in a browser | `scripts/check-client-functions.mjs` |
| A column of the database, and a program that reads it | `packages/adapters/test/columns.test.ts` |
| A switch for a message, the message behind it, and who may hear it | `packages/backend/src/words-and-rules.test.ts` |
| Every message, timed job and alarm, and its line in `JOBS_AND_MESSAGES.md` | The same file |

## 4. In a real browser: Playwright

`FLOWS.md` lists every situation. Each has at least one test, and a test says with a tag which ones it goes through (`@s13`). At its end a full run compares five lists and fails if one has a gap (`.claude/rules/tests.md`). Our apps are walked through in a version for a browser (`decisions/0036`), and what only a phone has with [Maestro](https://docs.maestro.dev/get-started/supported-platform/react-native) in simulated phones and tablets (`MOBILE.md`).

| Setting | Engine | Runs |
| --- | --- | --- |
| Computer | Chromium, also the engine of Edge | Every change |
| iPhone | WebKit, the engine of Safari. Half of the phones in the US | Every change |
| Android phone, Firefox, and Safari's engine on a computer | Chromium, Firefox, WebKit | Every night on which something has changed, and before a release |

1. **Like a person.** A test finds things by their name and role, as a screen reader does. Never by a CSS class.
2. **Both sides in one test.** Dana buys in one window, Sam hands over in another, and Dana's page changes.
3. **Only the outside world is fake,** and the fakes stand in a start file that production does not contain. So the webhook and the email are tested, too.
4. **The clock can be set, and the worker takes its time.** What follows a press comes up to two seconds later, as on the internet. So each page is also seen before it has happened, and a test waits for it (`given.mail`).
5. **Every page a test opens** is also checked with axe, for anything that runs off a 390-pixel screen, and for links, pictures and scripts that lead nowhere. In an email the same.
6. **Fast and steady:** a test starts where its situation starts, and what came before is made through the API. Each has its own shop, customer and orders. Nobody waits for a fixed time.
7. **When it fails on GitHub** it leaves a recording of every step. When it fails once and never again, read `test-results/logs` first.

**What stays with the small tests:** every amount and date, two people in the same moment, and the second lock, because the API refuses first. **What no test here proves:** Apple Pay needs a real iPhone with a real card, by hand before a release that touches checkout.

**What Safari does differently.** It cuts off what is still on its way when somebody leaves a page, and the page takes that for a broken line. So a test waits for a quiet moment before it leaves by the address (`leavesInPeace` in `apps/e2e/src/test.ts`).

## 5. When things go wrong

- **A message is a row before it is an email** ([outbox](https://microservices.io/patterns/data/transactional-outbox.html)). Nothing is lost, and nothing is sent about a change that was undone. It may be sent twice, so every receiver has to cope with that.
- **The database has the last word.** Two people press in the same second, and a constraint lets one win. Money entries are never changed. A mistake is corrected by a new entry.
- **Errors come in two kinds.** One that a person can do something about has a code (`packages/contracts/src/errors.ts`) and words of the page. An app that does not know a code says “Something did not load”. Every other gets one sentence for the person and an alarm for us.
- **A page never says that something is done** before it is.
- **One word goes all the way,** from the tap through the API and the outbox to the email (`packages/adapters/src/trace.ts`). When a customer writes “I got no mail”, one search shows where it stopped. Alarms ring for what costs money or trust (`JOBS_AND_MESSAGES.md`).

## 6. The website, and growing

- **The website is a client like any other.** It asks the API with the visitor's own session, never with a master key. A Server Action can be called by anybody, so it does nothing except pass the call on.
- **Built on the server, small in the browser.** A component runs in the browser only if somebody touches it.
- **Nothing is cached unless we say so,** with a lifetime and a name. Today one thing is, the menu of a city (`decisions/0028`).
- **Any number of servers.** The API keeps nothing in memory that another one would miss. Slow work goes to the worker.

| Budget (proposed) | Limit | Measured |
| --- | --- | --- |
| A page shows its main part, answers a tap, does not jump | 2.5 s, 200 ms, 0.1, for 75% of visits ([Google's “good”](https://web.dev/articles/vitals)) | From real visitors, once there are some |
| A call to the API | 95% under 300 ms | In production |
| Fifty people who look at a page each second | 95 of 100 pages under 800 ms, no error | `pnpm load`, on staging before the opening (`DEPLOY.md`, part 7) |
| A page with 100,000 orders, and a timed job | 1 s, 10 s | `pnpm size`, each night |

## 7. Security

- **Two locks.** The API asks who may, and the database shows only the rows of that person. When the two disagree, because somebody was taken off the team while they pressed, the door is asked once more (`apps/api/src/open.ts`). If it still lets them in, a policy is wrong, and we hear of it.
- **A stranger at every door.** One test reads the list of calls and tries every one. A new call is in it by itself.
- **Other people's code.** pnpm [runs no install scripts](https://pnpm.io/supply-chain-security) unless we allow them and refuses a version that is less than a day old. Once a week `pnpm audit` asks whether somebody has found a hole in one we ship, and once a month one pull request brings the small updates.
- **A foreign script does not run** (`ARCHITECTURE.md`, “Headers”).
- **Secrets** come from the environment, are checked when the server starts, and never stand in the code. The repository is public.

## 8. How a change travels

1. One change does one thing (`CLAUDE.md`). `main` could go live at any time.
2. GitHub runs lint and types, then the database, the browsers and both apps at the same time. It costs nothing as long as the repository is public. What a page or an email says differently from before stands in the step “said”.
3. Somebody who did not write it reviews it once (`REVIEW.md`).
4. The database changes [in two steps](https://www.prisma.io/dataguide/types/relational/expand-and-contract-pattern): first add the new, move the data and use it, later remove the old. A migration that has run on a server is never edited.
5. A decision that is hard to undo gets [one page](https://www.martinfowler.com/bliki/ArchitectureDecisionRecord.html) in `decisions/`. It is never rewritten, only replaced by a newer one.

## 9. What we leave out

| Not | Because | We think again when |
| --- | --- | --- |
| Microservices, Kubernetes | One person builds this | A part has to grow or be released alone |
| An ORM such as Prisma | Our safety is in SQL. Kysely gives types and stays out of the way | Writing queries slows us down |
| GraphQL, tRPC | An app from last year must still work. Plain REST with a document does that best | Other companies build on our API |
| Event sourcing | We keep a history of orders and a ledger. State stays in normal tables | Somebody needs the past of everything |
| 100% of all lines of code | Full coverage here means every situation, page and route. Some lines cannot be reached by clicking, and that is their purpose, like the database's second lock | Never |
