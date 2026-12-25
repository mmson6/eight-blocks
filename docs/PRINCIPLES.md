# Hereabouts: design principles for the code

Status: proposed on December 24, 2026. Waiting for Mike's yes. `ARCHITECTURE.md` says what the system is made of. This file says by which principles we write it, and what stops us when we break one.

A principle that nothing checks is gone after the first busy week. So each one has a check that runs by itself. The column “Today” says whether that check exists already.

| # | Principle | In this code | What stops us | Today |
| --- | --- | --- | --- | --- |
| 1 | **Rules in the middle, tools at the edge** (ports and adapters) | `apps → adapters → core`. `core` knows no framework, database, vendor or clock | `scripts/check-boundaries.mjs` | Works |
| 2 | **What a piece of code needs is handed to it** (dependency injection) | A use case is a function that receives its tools: `makeHandOver({ unit, clock })`. Awilix joins them in one file per app | The compiler, and a server that refuses to start | Half, see part 2 |
| 3 | **One use case, one transaction** | The new state, the ledger entry and the outgoing message are saved together, or nothing is | Repositories exist only inside `UnitOfWork.run` | Tried in a copy, comes with M1 |
| 4 | **One backend, in modules with walls** (modular monolith) | `orders`, `pricing`, `business` and the others never import each other. They are released together | A lint rule for each module | True today, the rule was tried in a copy |
| 5 | **One API for every client** (contract first) | One Zod schema makes the check, the types, the OpenAPI document and the client. The website uses the same calls the phone app will use | CI fails if the document is old, or if a change would break an app that is already installed | First half works |
| 6 | **Every rule has one home** | Amounts are rows, steps are one table, screens ask the server what is possible | Types such as `Cents`, the tested table of order steps, constraints in the database | Works |
| 7 | **Anything can happen twice, or stop halfway** (idempotency) | A key for every call that creates something, an outbox for messages, jobs that may run again | Tests that press twice at the same moment and run each job twice | Works in the database, comes with each job |
| 8 | **Everything works in a real browser, and every rule is proven on its own** | Every situation and every page has a Playwright test. Below them, small tests prove each rule for every amount and date (parts 3 and 4) | CI fails if a situation, a page or an API route has no browser test. Limits for coverage and for planted faults | The small tests exist. No limits and no browser tests yet |
| 9 | **Closed until somebody opens it** (least privilege) | The database shows each person only their rows. The API asks again | Tests as a stranger for every table and every route | Tables yes, routes to build |
| 10 | **Measured before it is made faster** | Budgets for pages, calls and queries (part 6) | Tests that count queries, numbers from real visitors | Queries were measured by hand |
| 11 | **Small steps that could go live any day** | One change does one thing. The database grows first and shrinks later | All checks in under 10 minutes | 22 seconds today, but no repository yet |
| 12 | **We can see what happened** | One id from the tap to the email. No personal data in a log | A test on the log lines, alarms on what matters | The log test works |

## 1. How the code is cut

- **`core` decides, the rest does.** A rule is a pure function: facts in, decision out (`applyAction`, `refundFor`, `decideProblem`). A use case loads the facts, lets the rule decide, and saves the result. The idea is old and has a name, [ports and adapters](https://alistaircockburn.com/Bio/Hexagonal-Architecture-for-Programmers): an application should run the same for a user, a program or a test, and without its real database.
- **One repository, one backend, three things that are released.** The repository holds all code (a monorepo). The website, the API and the worker are released separately, and later the phone app. The modules are not: they are folders inside the backend, and the API and the worker both contain all of them. They call each other as functions, not over the network.
- **Why no service for each module.** One order touches the order, the fee, the ledger and the message to the customer. In one backend all of it is saved in one transaction. As four services each would save alone, and one could fail. [Fowler's advice](https://martinfowler.com/bliki/MonolithFirst.html) is to start as one, because the right borders show only later. The walls keep the way open: a module that ever has to leave has no strings attached.
- **Modules talk through use cases and events.** `business` (an owner's numbers) and `pricing` (our fees) must never meet, because we promise owners that fees do not depend on their numbers.
- **One word for one thing.** The code uses the words of the documents: roast, bag, hand over, kept. Whoever reads a rule in `PRODUCT.md` finds it in the code by the same name.
- **Written when the first page needs it.** No port, table helper or component “for later”. Two similar pieces of code may stand side by side. A rule may not: it has one home.

## 2. Dependency injection

**The pattern.** A factory receives what the use case needs and returns the use case. It asks for nothing else, reads no global and knows no container.

```ts
export function makeHandOver({ unit, clock }: HandOverDeps): HandOver {
  return (who, orderId) =>
    unit.run(who, async ({ orders, outbox }) => {
      const order = await orders.get(orderId);
      const at = clock.now();
      const to = applyAction(order, "hand_over", "roastery", at); // the rule decides, or throws
      await orders.move(orderId, { from: order.status, to, at });
      await outbox.add({ type: "order.handed_over", orderId, at }); // “Picked up. Not you?”
      return to;
    });
}
```

**The wiring,** once for each app:

```ts
/** The only place that knows Awilix. A forgotten line is an error of the compiler: the types must meet `App`. */
export function wire(outside: Outside): AwilixContainer<App> {
  const container: AwilixContainer<App> = createContainer({ injectionMode: InjectionMode.PROXY, strict: true })
    .register({ clock: asValue(outside.clock), feePlans: asValue(outside.feePlans) })
    .register({ quoteCommission: asFunction((app: App) => makeQuoteCommission(app)).singleton() });

  // Build everything once, here. A mistake becomes a server that does not start, not an order that fails.
  for (const name of Object.keys(container.registrations)) container.resolve(name as keyof App);
  return container;
}
```

**A test needs no container, no database and no mock library.**

```ts
const shop = fakeShop({ "HB-1042-A": bag("ready") }, { outboxIsDown: true });
await expect(makeHandOver({ unit: shop.unit, clock })(staff, "HB-1042-A")).rejects.toThrow("no room");
expect(shop.status("HB-1042-A")).toBe("ready"); // the message failed, so nothing was saved
```

**The rules**

1. Only `container.ts` of an app imports Awilix. No other file resolves anything by name.
2. The container holds what lives as long as the server: clock, database, Stripe, use cases. Who is asking and the open transaction are arguments. State that is hidden in a container and changes with each request is hard to test and easy to get wrong.
3. A forgotten dependency is an error of the compiler. The container's type grows with what is registered and has to match the list of what the app needs.
4. Everything is built once when the server starts. If something is missing, it does not start.
5. The end-to-end tests start the same app with another list: fake Stripe, fake mail, a clock we can set, and the real database.

**Why Awilix**

| Choice | For | Against |
| --- | --- | --- |
| **Awilix 14** | Plain functions, joined by name. Closes connections in order. [Medusa](https://github.com/medusajs/medusa/releases/tag/v2.24.0), an open-source shop system, runs on it | Looks for a dependency only when it is first used. Rules 3 and 4 close that |
| InversifyJS, TSyringe | More people use them | Need decorators and `reflect-metadata` ([comparison](https://www.pkgpulse.com/guides/inversifyjs-vs-awilix-vs-tsyringe-dependency-injection-2026)), so `core` would have to know them |
| NestJS | A complete frame with its own injection | We would take the whole frame for one part of it, and its decorators would stand on our classes |
| No tool, joined by hand | Nothing to learn, and the compiler checks all of it | One long file that grows with each use case. Still our way out: the factories would not change |

**What I found while checking.** The comment in `container.ts` said that a missing dependency “fails at start-up”. It did not. Awilix, also in strict mode, notices it at the first use, so a customer would have been the first to know. Rules 3 and 4 come from that. I tried both with Awilix 14: the compiler names the forgotten one, and all tests of the API pass.

## 3. Tests

Two questions need two kinds of tests. **Does it work for a person?** Playwright answers that, for every situation (part 4). **Is the rule right for every amount, every date and two people at once?** Small tests answer that in milliseconds. One does not replace the other.

The usual advice is to keep browser tests [few](https://martinfowler.com/articles/practical-test-pyramid.html), because they are slow and break for many reasons. We want all situations covered, so part 4 also says how they stay fast and steady.

| Level | Proves | With | How many | When |
| --- | --- | --- | --- | --- |
| Compiler and lint | Wiring, walls, no forgotten `await` | TypeScript, Biome | | Every change |
| Rules | Every rule and every edge | Vitest. For money also thousands of made-up orders (fast-check) | Most. 302 today | Every change |
| Use cases | Order of steps, who may, all or nothing | Vitest with fakes | Several for each | Every change |
| Adapters | SQL, constraints, who sees which row, two people at once | Vitest on a real PostgreSQL | 179 today | Every change |
| API | Wiring, checks, answers, a stranger at every door | Fastify's `inject` | A few for each route | Every change |
| Components | Each one in each state, contrast, keyboard | Playwright on a gallery page | One for each state | Every change |
| Situations | The real website, API and database, as a person sees them | Playwright | All of them: 89 at launch, and 9 single pages | Every change |
| Outside services | That Stripe, Resend and EasyPost still behave like our fakes | Their test modes | A handful | Every night |

**The rules**

1. **Fakes, not mocks.** A fake is a small working version in memory. A mock only checks which functions were called, and such tests [break easily](https://abseil.io/resources/swe-book/html/ch13.html). `vi.mock` on our own code is not allowed.
2. **The same tests run against the fake and against the real one.** Otherwise the fake drifts away and every test above it lies. Every port comes with three things: the interface, the fake, and these shared tests.
3. **A real database.** SQL, constraints and row-level security are half of our safety, so no test pretends to be PostgreSQL. Each test file makes its own database. That works already, so we do not need Testcontainers.
4. **Time is given, never read.** Nearly every rule here depends on a day or an hour.
5. **Tests share nothing and wait for nothing.** Each makes its own shop and its own customer. No fixed pauses.
6. **A fault gets a test before it gets a fix.**
7. **A test that sometimes fails** has a week to be repaired, or it goes. [Fowler](https://martinfowler.com/articles/nonDeterminism.html) gives the reason: people stop looking at a red light that is often wrong.

**Coverage is a smoke alarm, not a goal.** It shows what no test touched. It does not show whether a test would notice a mistake. So there are two kinds of numbers:

| What | Limit | Today |
| --- | --- | --- |
| Lines that a change adds or touches. Pages do not count here, part 4 covers them | 90%, which Google calls [a good lower threshold](https://testing.googleblog.com/2020/08/code-coverage-best-practices.html) | Not measured yet |
| All of `core` | 95% of lines and of branches | 99.7% and 95.2% |
| Faults planted on purpose in the code for money, tax, points and refunds | 90% noticed. The rest is read and explained | 244 of 274 in `pricing`, 89% |

The last line is called mutation testing. A tool (Stryker) changes the code a little, for example `<` to `<=`, and runs the tests. I ran it on `pricing`: it took 26 seconds, and 30 planted faults went unnoticed in code with 99% coverage. One of them: a shop without a plan of its own pays the standard fee, and if the code simply took the first plan in the list instead, no test of the rules would notice. These gaps are closed first.

Made-up orders found nothing wrong. 20,000 random orders, given back bag by bag: every refund added up to the cent.

## 4. In a real browser: Playwright

**Full coverage, and how we know.** `FLOWS.md` lists 100 situations, step by step. 89 of them have website pages at launch, and each becomes one test. They pass through 309 of the 318 pages and emails. The other nine (menus on a phone, an empty list, the policy pages) get a small test each, so nothing is left. Three situations exist only in the app, and eight need pages of a later version. Their tests come with them.

CI compares three lists and fails if one has a gap:

1. Every situation has a test.
2. Every page and every email was opened by one.
3. Every route of the API was called by one.

Only what is built counts, so the lists grow with each step. We also measure how many lines of our code the browser tests reach by themselves, and look at what they never touch.

**Which browsers.** Chromium alone would miss more than half of the phones: Safari had [51% of mobile visits in the US](https://gs.statcounter.com/browser-market-share/mobile/united-states-of-america) (January 2026), and most of our customers will come from a QR code on a counter. So the iPhone counts as much as Chromium.

| Setting | Engine | Runs |
| --- | --- | --- |
| Computer (`Desktop Chrome`) | Chromium, also the engine of Edge | Every change, all situations |
| Android phone (`Pixel 7`) | Chromium | Every change, all situations |
| iPhone (`iPhone 15`) | WebKit, the engine of Safari | Every change, all situations |
| Firefox, and Safari's engine on a computer | Firefox, WebKit | Every night, all situations |
| Safari's engine on a real Mac | WebKit on macOS, [the closest to Safari](https://playwright.dev/docs/browsers) | Before each release. A Mac minute costs [ten times](https://docs.github.com/en/billing/reference/actions-runner-pricing) a Linux minute |

**The rules**

1. **Like a person.** A test finds things by their name and role (“the button Hand over”), as a screen reader does. Never by a CSS class. That tests accessibility a little each time.
2. **Both sides in one test.** Dana buys in one browser window, Sam at Blue Door hands over in another, and Dana's page changes. Most of our faults would sit between two people.
3. **Only the outside world is fake.** Real website, real API, real PostgreSQL. Stripe, mail and labels are fakes on the server, so also the webhook and the email are tested. They are in a start file of their own, which production does not contain.
4. **The clock can be set.** “Nobody pressed All roasted by 6:00 pm” is tested in seconds.
5. **Signing in once.** The session comes from [a helper of Better Auth](https://better-auth.com/docs/plugins/test-utils) that stays out of production. The situations about signing in use the real one.
6. **Every page a test opens** is also checked with axe and for anything that runs off a 390-pixel screen. Axe finds [about 57%](https://www.deque.com/blog/deque-stakes-claim-as-undisputed-leader-in-automated-accessibility-testing-coverage-with-new-report/) of accessibility problems by its maker's own count, so somebody also goes through with the keyboard and a screen reader before opening.
7. **When a test fails in CI,** it leaves a recording of every step.

**How so many stay fast and steady**

- A test starts where its situation starts. What came before is made through the API, not by clicking through checkout once more.
- Each has its own shop, customer and orders, so eight can run at once.
- Nobody waits: the clock is set, and Playwright waits for what it expects to see.
- 89 situations have 419 steps. On three screens that is about 1,250. If a step takes a second, it is 21 minutes for one browser and about 3 for eight, on four machines. With the start of each machine about 5 minutes and 12 cents for a change. That is an estimate. GitHub's free minutes cover about 100 such runs a month.

**What stays with the small tests**

- Every amount and date. 20,000 random refunds took about a second. In a browser, at five seconds each, more than a day.
- Two people in the same moment. A browser cannot press that exactly.
- The second lock. The API refuses first, so nobody ever reaches the database's own refusal by clicking.

**The gallery.** One page, not public, shows every component in every state. Tests, contrast checks and picture comparisons run on it, and you can look at it too. Playwright [supports this directly](https://playwright.dev/docs/test-components) since it dropped its older, experimental way, so we need no Storybook.

**What it cannot prove.** Apple Pay needs a real iPhone with a real card. In test mode Stripe [turns it into a test card](https://support.stripe.com/questions/testing-apple-pay-with-stripe). That is done by hand before a release that touches checkout. The phone app later needs another tool, because Playwright drives browsers: [Maestro](https://docs.maestro.dev/get-started/supported-platform/react-native) covers React Native on both phones. The rules, the API and their tests stay the same for it.

**Tried here:** a test that opens the page, reaches the API and through it the database, in Chromium on a computer and on a phone screen. Four tests, 5 seconds. WebKit and Firefox could not be tried in this place. They run first in CI.

## 5. When things go wrong

- **A message is a row before it is an email.** It is saved with the change and sent by the worker ([outbox](https://microservices.io/patterns/data/transactional-outbox.html)). So nothing is lost, and nothing is sent about a change that was undone. It may be sent twice, so every receiver has to cope with that.
- **Stripe's messages** are checked by signature, stored by their id, answered at once and worked on afterwards. They can come [twice and in any order](https://docs.stripe.com/webhooks), so we ask Stripe how the payment stands.
- **The database has the last word.** Two people press in the same second, and a constraint lets one win. Money entries are never changed. A mistake is corrected by a new entry.
- **Errors come in two kinds.** One that a person can do something about has a code and words (`WORDS.md`). Every other gets one sentence for the person and an alarm for us.
- **A page never says that something is done** before it is.
- **One id goes all the way,** from the tap through the API and the outbox to the email ([OpenTelemetry for Fastify](https://github.com/fastify/otel)). When a customer writes “I got no mail”, one search shows where it stopped. Alarms ring for what costs money or trust: payments fail, messages wait, an order is stuck, our books and Stripe differ (`JOBS_AND_MESSAGES.md`).

## 6. The website, and growing

- **The website is a client like any other.** For a new project Next.js [suggests](https://nextjs.org/docs/app/guides/data-security) a data layer inside the website, and a separate API for larger ones. We take the separate API, because the phone app needs the same rules. The website asks it with the visitor's own session, never with a master key.
- **Built on the server, small in the browser.** A component runs in the browser only if somebody touches it. A Server Action can be called by anybody, so it does nothing except pass the call on to the API.
- **Nothing is cached unless we say so,** with a lifetime and a name. When a shop changes a price, everything with that shop's name is thrown away. This is [how Next.js 16 works](https://nextjs.org/docs/app/getting-started/caching) when Cache Components are on.
- **Any number of servers.** The API keeps nothing in memory between two calls. Slow work goes to the worker. Lists are read by key, never “page 400”.
- **A city is a row,** so is a fee and a limit. No name of a city in the code.

| Budget (proposed) | Limit | Measured |
| --- | --- | --- |
| A page shows its main part, answers a tap, does not jump | 2.5 s, 200 ms, 0.1, for 75% of visits ([Google's “good”](https://web.dev/articles/vitals)) | From real visitors, once there are some |
| A call to the API | 95% under 300 ms | In production |
| Queries for one call | 10 at most | A test counts them |
| One query with 600,000 orders in the database | 50 ms | 1 to 6 ms by hand (`ARCHITECTURE.md`) |
| All checks for one change, with all situations in three browsers | 10 minutes, [DORA's upper limit](https://dora.dev/capabilities/continuous-integration/) | 22 seconds today, without browsers |

## 7. Security

- **Two locks.** The API asks who may, and the database shows only the rows of that person. A query outside `withActor` fails.
- **A stranger at every door.** One test reads the OpenAPI document and calls every route as nobody, as another customer and as staff of another shop. A new route is in it by itself. Broken access control is [first on the OWASP list](https://owasp.org/Top10/2025/).
- **Other people's code.** Supply chain failures are third on that list. pnpm 12 [by default](https://pnpm.io/supply-chain-security) runs no install scripts unless we allow them, takes nothing from odd addresses, and refuses a version that is less than a day old. When I tried it here, it stopped three packages that were less than a day old.
- **Secrets** come from the environment, are checked when the server starts, and never stand in the code.
- **A log line** holds no name, address, IP or key. A test reads the log.

## 8. How a change travels

1. One change does one thing and lives for a day or two. `main` could go live at any time.
2. CI runs lint and types, then the fast tests, then the database, then the browsers. The first red one stops it. GitHub's free plan has [2,000 minutes](https://docs.github.com/en/billing/reference/product-usage-included) a month.
3. A page that is not finished hides behind a switch, a row in the database. The switch has a last day.
4. The database changes [in two steps](https://www.prisma.io/dataguide/types/relational/expand-and-contract-pattern): first add the new, move the data and use it, later remove the old. Old and new code work at the same time, so nothing has to stand still. A migration that has run is never edited.
5. A decision that is hard to undo gets [one page](https://www.martinfowler.com/bliki/ArchitectureDecisionRecord.html) in `docs/decisions`: what, why, what else we looked at. It is never rewritten, only replaced by a newer one.

**With AI tools.** They write most of this code, and they [amplify](https://services.google.com/fh/files/misc/2025_dora_ai_capabilities_model.pdf) whatever is there, good or bad. So: small changes, the test before the rule, no lowering of a limit without a word to Mike, and a question whenever a rule is missing. `CLAUDE.md` tells them.

## 9. What we leave out

| Not | Because | We think again when |
| --- | --- | --- |
| Microservices, Kubernetes | One person builds this | A part has to grow or be released alone |
| An ORM such as Prisma | Our safety is in SQL. Kysely gives types and stays out of the way | Writing queries slows us down |
| GraphQL, tRPC | An app from last year must still work. Plain REST with a document does that best | Other companies build on our API |
| Event sourcing | We keep a history of orders and a ledger. State stays in normal tables | Somebody needs the past of everything |
| 100% of all lines of code | Full coverage here means every situation, page and route. Some lines cannot be reached by clicking, and that is their purpose, like the database's second lock | Never |
| Import checkers such as dependency-cruiser | A script of our own (`scripts/check-boundaries.mjs`) reads every import in a second, and a new module of `core` has its wall by being a folder | We need more than walls and cycles |

## 10. The first job

Before the first page, the checks. In this order:

| | What | Tried in a copy |
| --- | --- | --- |
| 1 | Private repository, first run of CI | |
| 2 | pnpm 12, TypeScript 7.1, Awilix 14 | Yes, all 515 tests pass |
| 3 | The container: complete by type, built once at the start | Yes |
| 4 | Lint rules: walls between modules, no circles, no forgotten `await` | Yes, each caught a planted fault |
| 5 | Limits for coverage and planted faults. Close the 30 gaps | Measured |
| 6 | Made-up orders for refunds, fees and shown totals | Yes, 4 tests |
| 7 | `UnitOfWork`, outbox, and shared tests for fake and real | The pattern, with 3 tests |
| 8 | The start file with fakes, a clock we can set, Playwright with its browsers, and the three lists of part 4 | Chromium only |
| 9 | A stranger at every door, and the check for breaking API changes ([oasdiff](https://github.com/oasdiff/oasdiff)) | |
| 10 | The gallery page with axe | |
| 11 | `docs/decisions` with the choices of this file | |
