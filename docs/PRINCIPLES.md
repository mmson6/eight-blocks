# Eight Blocks: design principles for the code

Status: in force since December 25, 2026, brought to the code on December 26. `ARCHITECTURE.md` says what the system is made of. This file says by which principles we write it, and what stops us when we break one.

A principle that nothing checks is gone after the first busy week. So each one has a check that runs by itself. The column “Today” says how that check stands.

| # | Principle | In this code | What stops us | Today |
| --- | --- | --- | --- | --- |
| 1 | **Rules in the middle, tools at the edge** (ports and adapters) | `apps → adapters → core`. `core` knows no framework, database, vendor or clock | `scripts/check-boundaries.mjs` | Works |
| 2 | **What a piece of code needs is handed to it** (dependency injection) | A use case is a function that receives its tools: `makeHandOver({ unit, clock })`. Awilix joins them in one file, `packages/backend/src/container.ts` | The compiler, and a server that refuses to start | Works |
| 3 | **One use case, one transaction** | The new state, the ledger entry and the outgoing message are saved together, or nothing is | What writes exists only inside `UnitOfWork.run`. In `UnitOfWork.look` the database refuses every change | Works |
| 4 | **One backend, in modules with walls** (modular monolith) | `orders`, `pricing`, `business` and the others never import each other. They are released together | `scripts/check-boundaries.mjs`: a folder of `core` is a module with a wall | Works, for twelve modules |
| 5 | **One API for every client** (contract first) | One Zod schema makes the check, the types, the OpenAPI document and the client. The website uses the same calls the phone app will use | CI fails if `openapi.json`, `CALLS.md` or the light list of calls is old, or if a change would break an app that is already installed (`scripts/check-api-changes.mjs`) | Works |
| 6 | **Each thing has one home** | What is true about an order, a roast or a shop is decided by one function in `core`. How we say it stands in `packages/words`. A screen decides nothing | The compiler: the state of a thing is sealed in what the API sends, and only its function can open it. Words are typed by situation, so a forgotten one does not compile | With the overhaul (`OVERHAUL.md`) |
| 7 | **Anything can happen twice, or stop halfway** (idempotency) | A key for every call that creates something, and the same key again when its answer got lost. An outbox for messages, jobs that may run again | Tests that press twice at the same moment, lose an answer, and run each job twice | Works |
| 8 | **Everything is seen once in a real browser, and every rule is proven once** | Every situation, page, email and call has a Playwright test, and no test only repeats others. Below them, small tests prove each rule for every amount and date (parts 3 and 4) | A full run fails if something has no browser test, or if a test shows nothing of its own (`apps/e2e/src/lists.ts`). Limits for planted faults | Works, in Chromium. WebKit ran on GitHub for the first time on 2026-12-27 and found two faults that Chromium had not shown. Firefox runs there every night |
| 9 | **Closed until somebody opens it** (least privilege) | The database shows each person only their rows. The API asks again | Tests as a stranger for every table and every route | Works |
| 10 | **Measured before it is made faster** | Budgets for pages, calls and queries (part 6) | A test that a list asks the database as often for many rows as for a few. Each line of the log says how long a call took and how often it asked | Works. Numbers from real visitors come with them |
| 11 | **Small steps that could go live any day** | One change does one thing. The database grows first and shrinks later | All checks in under 10 minutes | The workflows are written. They have never run, because the repository is not on GitHub yet |
| 12 | **We can see what happened** | One word from the tap to the email. What breaks is on a list (10.30), and rings. No personal data in a log or on that list | A test on the log lines, one on the word, one on what an error may say, alarms on what matters | Works |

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

**The wiring,** once for the API and the worker (`packages/backend/src/container.ts`):

```ts
const container = createContainer<App>({ injectionMode: InjectionMode.PROXY, strict: true });
for (const [name, value] of Object.entries(outside)) container.register(name, asValue(value));
for (const [name, make] of Object.entries(USE_CASES)) container.register(name, asFunction(make).singleton());
// Build everything once, here. A mistake becomes a server that does not start, not an order that fails.
for (const name of names) container.resolve(name);
```

`outside` is the list of the companies and the clock. Production hands in the real ones (`production.ts`), every test the fakes of `packages/core/src/testing`. Nothing else differs between the two.

**The app** is drawn for a browser as well, only to be tested: `pnpm --filter @eightblocks/e2e app` walks through it, once as an iPhone and once as an Android phone. A list of all its screens fails a full run with a gap, like the lists above. Why this way, and what it cannot see: `decisions/0036`.

**The rules**

1. Only `packages/backend/src/container.ts` imports Awilix. No other file resolves anything by name.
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

The usual advice is to keep browser tests [few](https://martinfowler.com/articles/practical-test-pyramid.html), because they are slow and break for many reasons. Mike wants everything seen in one, so part 4 also says how they stay fast and steady. Every test is also something that somebody has to read, run and change. So nothing is seen twice, and a rule is tested at the lowest level that can show the mistake. Which test is worth having stands in `.claude/rules/tests.md`.

| Level | Proves | With | How many | When |
| --- | --- | --- | --- | --- |
| Compiler and lint | Wiring, walls, no forgotten `await` | TypeScript, Biome, our own checks | | Every change |
| Rules | Every rule and every edge | Vitest. For money also thousands of made-up orders (fast-check) | 792 | Every change |
| Use cases | Order of steps, who may, all or nothing | Over HTTP, through the real API and a real PostgreSQL. Only the companies outside are fakes (`apps/stage`, `decisions/0007`) | 610 | Every change |
| Adapters | SQL, constraints, who sees which row, two people at once, and what the companies send us | Vitest on a real PostgreSQL, and with their own examples | 354 | Every change |
| A stranger at every door | Nobody gets in where nobody opened, and whoever may come in is let in | Each call of the API as nobody, as another customer, as staff of another shop, and each page that a role has, opened by that role (`doors.test.ts`) | Every call | Every change |
| Every link | Nobody is sent to a page that is not there, or not for them | Fourteen kinds of people, from a guest to one of us, follow every link that they find (`every-link.spec.ts`) | Up to 160 pages each | Every change |
| A busy month | That orders, invoices and money still come to a right end when everybody presses at once | A crowd that throws dice: customers, shops, cafés, banks, the mail and we, against the real API and a real PostgreSQL (`busy.test.ts`) | One month on every change. More of them, and larger ones, by hand | Every change |
| The kit | Each piece in each state, contrast, keyboard | Playwright on `/gallery` | Every piece. A test compares the page with the kit | Every change |
| Situations | The real website, API and database, as a person sees them | Playwright, on three screens | 347 on a computer, 330 on each phone, for all 109 situations with website pages | Every change |
| Outside services | That Stripe, Resend and EasyPost still behave like our fakes | Their test modes | Not yet: it needs our accounts (`NEEDS_MIKE.md`) | Every week, then |

**The rules**

1. **Fakes, not mocks.** A fake is a small working version in memory. A mock only checks which functions were called, and such tests [break easily](https://abseil.io/resources/swe-book/html/ch13.html). `vi.mock` on our own code is not allowed.
2. **The same tests run against the fake and against the real one.** Otherwise the fake drifts away and every test above it lies. For what talks to a company this waits for our accounts. Until then each adapter is tested with the examples in that company's own documents, and `NEEDS_MIKE.md` lists what nobody has seen yet.
3. **A real database.** SQL, constraints and row-level security are half of our safety, so no test pretends to be PostgreSQL. Each test file makes its own database. That works already, so we do not need Testcontainers.
4. **Time is given, never read.** Nearly every rule here depends on a day or an hour.
5. **Tests share nothing and wait for nothing.** Each makes its own shop and its own customer. No fixed pauses.
6. **A mistake is shown before it is repaired,** and brings at most one test (`CLAUDE.md`, “A bug”).
7. **A test that sometimes fails** has a week to be repaired, or it goes. [Fowler](https://martinfowler.com/articles/nonDeterminism.html) gives the reason: people stop looking at a red light that is often wrong.

**Coverage is a smoke alarm, not a goal.** It shows what no test touched. It does not show whether a test would notice a mistake. So there are two kinds of numbers:

| What | Limit | Today |
| --- | --- | --- |
| Lines that a change adds or touches. Pages do not count here, part 4 covers them | 90%, which Google calls [a good lower threshold](https://testing.googleblog.com/2020/08/code-coverage-best-practices.html) | Not measured yet |
| The rules in `core` | 98% of lines and 89% of branches. Many of the branches that are left are the second half of `list[0] ?? 0`, which the compiler asks for and nobody can reach | 99.2% and 90.5% |
| Faults planted on purpose in the code for prices, tax, points, refunds and the books | 90% noticed. The rest is read | 881 of 897, 98% |

The last line is called mutation testing. A tool (Stryker) changes the code a little, for example `<` to `<=`, and runs the tests. On its first run 30 of 274 faults in `pricing` went unnoticed, in code with 99% coverage. One of them: a shop without a plan of its own pays the standard fee, and if the code simply took the first plan in the list instead, no test noticed. Later it found that nothing checked what points do in the books. Both are closed. The 16 that are left change nothing that anybody could see, such as which of two equal days comes first.

Made-up orders found nothing wrong. 20,000 random orders, given back bag by bag: every refund added up to the cent.

**The crowd found the most.** Every other test asks one question that somebody thought of. In `busy.test.ts` twelve customers, five shops, four cafés, the banks, the mail and one of us press what the API offers, at the same moment and also in the wrong moment. Shops raise prices, change what they sell, when they are open and who works there, close for some days or leave for good. People mistype an address, take another card or another email, turn out to have two accounts, bring friends along, and delete their accounts. We change fees, points and the rules of the city, and switch payments off for an hour. Then everybody goes home, a hundred days pass, and it has to be true that every order is over, every refund has arrived, nobody got two things for one bag, no money of a shop lies around, each statement adds up, and our books say the same as Stripe's list to the cent. At last everybody deletes their account, and no table may know a name, an email or a street of theirs.

It led to more than forty mistakes that all other tests had missed. Four of the worst: somebody pressed “Pay” in two windows while the last bag was sold to another customer, and the card was charged $83.66 for an order of $60.90. One customer cancelled, the owner saved the opening hours, and next Tuesday's roast was gone without a word. A shop cancelled a label because the weight was wrong, printed another one, and paid $5.50 for a box whose postage the customer had paid already. Whoever had ever paid with points could not delete their account.

**What stands in two places is compared by a program.** We read the documents against the code once, sentence by sentence, and that found another kind of mistake: a promise that nobody kept. Three pages said that everybody can see a warning about unsafe coffee, and no page showed one. A switch stood on the page of a team for an email that did not exist. Whoever changed the days a city gives to report a problem changed the words, and not the rule. No test fails for something that nobody wrote. So these are compared on every change:

| What must fit together | Who looks |
| --- | --- |
| A link, and a page at its other end | `scripts/check-addresses.mjs` |
| What a file hands out, and somebody in the product who uses it | `scripts/check-unused.mjs` |
| A number in a sentence of the website, of our two apps, of an email or a notice, and the number in the rule: 54 rules, 188 sentences | `scripts/check-sentences.mjs` |
| The name of a style, and one meaning for it on every page | `scripts/check-styles.mjs` |
| What a button of the website and of our two apps says when it did not work | `scripts/check-buttons.mjs` |
| A page that is made on the server, and only components from what runs in a browser | `scripts/check-client-functions.mjs` |
| A column of the database, and a program that reads it | `packages/adapters/test/columns.test.ts` |
| A switch for a message, the message behind it, and who may hear it | `packages/backend/src/words-and-rules.test.ts` |
| Every message, timed job and alarm, and its line in `JOBS_AND_MESSAGES.md` | The same file |

A run of the crowd is repeated with its number, though not to the letter, because the database decides who comes first: `BUSY_SEED=31 BUSY_ROUNDS=60 BUSY_PEOPLE=20 BUSY_TELL=1 pnpm vitest run test/busy.test.ts` in `apps/stage`. Every change plays the same month, and on the first day of a month three others are played (`weekly.yml`).

## 4. In a real browser: Playwright

**Full coverage, and how we know.** `FLOWS.md` lists 135 situations, step by step. 128 of them have pages on the website, and each has at least one test. The others exist only in our two apps and are tested there. What a phone draws by itself, such as a widget, is in no browser: small tests look at its words, and a simulated phone takes a picture of it. A test says with a tag which situations it goes through (`@s13`), and notes each page of the designs that it sees.

A test of one of our apps also fails when a page asks our server for something that its reader may not see. Nobody would notice that before the page needs the answer.

At its end a full run compares five lists and fails if one has a gap (`apps/e2e/src/lists.ts`):

1. Every situation has a test.
2. Every page and every screen of the designs was opened by one.
3. Every email that the code can send went out in one.
4. Every call of the API was used by one.
5. Every test touched something that no other one did, or says in a line what only it shows.

**Which browsers.** Chromium alone would miss more than half of the phones: Safari had [51% of mobile visits in the US](https://gs.statcounter.com/browser-market-share/mobile/united-states-of-america) (January 2026), and most of our customers will come from a QR code on a counter. So the iPhone counts as much as Chromium.

| Setting | Engine | Runs |
| --- | --- | --- |
| Computer (`Desktop Chrome`) | Chromium, also the engine of Edge | Every change, all situations |
| iPhone (`iPhone 15`) | WebKit, the engine of Safari | Every change, all situations |
| Android phone (`Pixel 7`), Firefox, and Safari's engine on a computer | Chromium, Firefox, WebKit | Every night on which something has changed, and before a release, all situations |
| Safari's engine on a real Mac | WebKit on macOS, [the closest to Safari](https://playwright.dev/docs/browsers) | Before each release. A Mac minute costs [ten times](https://docs.github.com/en/billing/reference/actions-runner-pricing) a Linux minute |

**The rules**

1. **Like a person.** A test finds things by their name and role (“the button Hand over”), as a screen reader does. Never by a CSS class. That tests accessibility a little each time.
2. **Both sides in one test.** Dana buys in one browser window, Sam at Blue Door hands over in another, and Dana's page changes. Most of our faults would sit between two people.
3. **Only the outside world is fake.** Real website, real API, real PostgreSQL. Stripe, mail and labels are fakes on the server, so also the webhook and the email are tested. They are in a start file of their own, which production does not contain.
4. **The clock can be set, and the worker takes its time.** “Nobody pressed All roasted by 6:00 pm” is tested in seconds. But what follows a press, such as an email or a refund, comes up to two seconds later, as on the internet. So each page is also seen before it has happened.
5. **Signing in once.** The session comes from [a helper of Better Auth](https://better-auth.com/docs/plugins/test-utils) that stays out of production. The situations about signing in use the real one.
6. **Every page a test opens** is also checked with axe and for anything that runs off a 390-pixel screen. Axe finds [about 57%](https://www.deque.com/blog/deque-stakes-claim-as-undisputed-leader-in-automated-accessibility-testing-coverage-with-new-report/) of accessibility problems by its maker's own count, so somebody also goes through with the keyboard and a screen reader before opening.
7. **Nothing is missing on it.** Every link on such a page leads to a page, every picture, font and script is there, and the browser has nothing to complain about. In an email the same, asked for by somebody without our cookies, the way a mail program looks at links before anybody has pressed one. The day this check came it found a dead link on the page of a stopped roast, and that no email had a logo.
8. **When a test fails in CI,** it leaves a recording of every step.

**How so many stay fast and steady**

- A test starts where its situation starts. What came before is made through the API, not by clicking through checkout once more.
- Each has its own shop, customer and orders, so eight can run at once.
- Nobody waits: the clock is set, and Playwright waits for what it expects to see.
- A screen is tested once for each layout: a computer and a phone. An Android phone has the layout of an iPhone and the engine of the computer, so it waits for the night. The apps the same: an iPhone for customers, an iPhone and an iPad for roasteries.

**What stays with the small tests**

- Every amount and date. 20,000 random refunds took about a second. In a browser, at five seconds each, more than a day.
- Two people in the same moment. A browser cannot press that exactly.
- The second lock. The API refuses first, so nobody ever reaches the database's own refusal by clicking.

**The gallery.** One page, not public, shows every component in every state. Tests, contrast checks and the keyboard run on it (`/gallery`, `gallery.spec.ts`), and you can look at it too while you develop. On its first day it found a panel that lost the focus when it closed, and words that left a phone's screen. Comparing pictures waits for GitHub, because each machine draws letters a little differently. Playwright [supports this directly](https://playwright.dev/docs/test-components) since it dropped its older, experimental way, so we need no Storybook.

**What it cannot prove.** Apple Pay needs a real iPhone with a real card. In test mode Stripe [turns it into a test card](https://support.stripe.com/questions/testing-apple-pay-with-stripe). That is done by hand before a release that touches checkout. Our apps are walked through in a version for a browser (`apps/e2e/app`, `apps/e2e/roasters`), and what only a phone has with [Maestro](https://docs.maestro.dev/get-started/supported-platform/react-native) in simulated phones and tablets (`MOBILE.md`, parts 3 and 5). The rules, the API and their tests are the same for all of them.

**Here** only Chromium is installed, so the iPhone runs in it with the size and the touch of an iPhone. WebKit and Firefox run on GitHub only. What is red there can be looked at here in WebKitGTK, the same engine (`webkit2gtk-driver` of Ubuntu), without Playwright.

**What Safari does differently.** It cuts off what is still on its way when somebody leaves a page, and the page takes that for a broken line. So a test waits for a quiet moment before it leaves by the address (`leavesInPeace` in `apps/e2e/src/test.ts`), and what a page has asked for ahead may be cut off. It also answers with a place of the device that is ten minutes old.

## 5. When things go wrong

- **A message is a row before it is an email.** It is saved with the change and sent by the worker ([outbox](https://microservices.io/patterns/data/transactional-outbox.html)). So nothing is lost, and nothing is sent about a change that was undone. It may be sent twice, so every receiver has to cope with that.
- **Stripe's messages** are checked by signature, stored by their id, answered at once and worked on afterwards. They can come [twice and in any order](https://docs.stripe.com/webhooks), so we ask Stripe how the payment stands.
- **The database has the last word.** Two people press in the same second, and a constraint lets one win. Money entries are never changed. A mistake is corrected by a new entry.
- **Errors come in two kinds.** One that a person can do something about has a code and words (`WORDS.md`). Every other gets one sentence for the person and an alarm for us.
- **A page never says that something is done** before it is.
- **One word goes all the way,** from the tap through the API and the outbox to the email (`x-request-id`, `packages/adapters/src/trace.ts`). It stands in each line of the log, in `outbox.trace` and in `message_sent.trace`. When a customer writes “I got no mail”, one search shows where it stopped. Alarms ring for what costs money or trust: payments fail, messages wait, an order is stuck, our books and Stripe differ (`JOBS_AND_MESSAGES.md`).

## 6. The website, and growing

- **The website is a client like any other.** For a new project Next.js [suggests](https://nextjs.org/docs/app/guides/data-security) a data layer inside the website, and a separate API for larger ones. We take the separate API, because the phone app needs the same rules. The website asks it with the visitor's own session, never with a master key.
- **Built on the server, small in the browser.** A component runs in the browser only if somebody touches it. A Server Action can be called by anybody, so it does nothing except pass the call on to the API.
- **Nothing is cached unless we say so,** with a lifetime and a name. Today one thing is, the menu of a city, for ten seconds ([0028](decisions/0028-the-menu-of-a-city-is-kept.md)). Every page asks the API, and the answers are fast enough. When that changes, it will be like this: When a shop changes a price, everything with that shop's name is thrown away. This is [how Next.js 16 works](https://nextjs.org/docs/app/getting-started/caching) when Cache Components are on.
- **Any number of servers.** The API keeps nothing in memory between two calls that another one would miss. Slow work goes to the worker. Lists are read by key, never “page 400”.
- **A city is a row,** so is a fee and a limit. No name of a city in the code.

| Budget (proposed) | Limit | Measured |
| --- | --- | --- |
| A page shows its main part, answers a tap, does not jump | 2.5 s, 200 ms, 0.1, for 75% of visits ([Google's “good”](https://web.dev/articles/vitals)) | From real visitors, once there are some |
| A call to the API | 95% under 300 ms | In production |
| Many people at once: 50 who look at a page each second | 95 of 100 pages under 800 ms, no error | 60 people: 616 ms, with the database and the visitors on the same two small cores. `pnpm load` measures it, on staging before the opening (`DEPLOY.md`, part 7) |
| Queries for one call | As many for a long list as for a short one | `watch.test.ts` counts them. 10 to 30 for most pages, 60 for the first page of a shop, about 100 where an owner’s numbers are opened. So the API and the database stand in the same region (`DEPLOY.md`) |
| One query with 600,000 orders in the database | 50 ms | 1 to 6 ms by hand (`ARCHITECTURE.md`) |
| All checks for one change, with all situations in three browsers | 10 minutes, [DORA's upper limit](https://dora.dev/capabilities/continuous-integration/) | 44 minutes on GitHub (2026-12-27): code 1, database 26, the slowest browser 43. Four machines for each screen would bring it down to about 26, at the same price |

## 7. Security

- **Two locks.** The API asks who may, and the database shows only the rows of that person. A query outside `withActor` fails. When the two disagree, because somebody was taken off the team while they pressed, the door is asked once more (`apps/api/src/open.ts`). If it still lets them in, a policy is wrong, and we hear of it.
- **A stranger at every door.** One test reads the OpenAPI document and calls every route as nobody, as another customer and as staff of another shop. A new route is in it by itself. Broken access control is [first on the OWASP list](https://owasp.org/Top10/2025/).
- **Other people's code.** Supply chain failures are third on that list. pnpm 12 [by default](https://pnpm.io/supply-chain-security) runs no install scripts unless we allow them, takes nothing from odd addresses, and refuses a version that is less than a day old. When I tried it here, it stopped three packages that were less than a day old. Once a week `pnpm audit` asks whether somebody has found a hole in one we ship, and once a month one pull request brings the small updates, a week after they came out (`.github/dependabot.yml`).
- **A foreign script does not run.** Each page names a word that only its own scripts carry, and the addresses it may load from (`apps/web/src/content-policy.ts`). No page of ours stands in a frame of somebody else. The browser tests fail if one of our own pages breaks this rule.
- **Secrets** come from the environment, are checked when the server starts, and never stand in the code.
- **A log line** holds no name, address, IP or key. A test reads the log.

## 8. How a change travels

1. One change does one thing and lives for a day or two. `main` could go live at any time.
2. CI runs lint and types, then the fast tests, then the database, then the browsers. The first red one stops it. One full run takes about 125 minutes of machine time, and GitHub's free plan has [$12 of it](https://docs.github.com/en/billing/concepts/product-billing/github-actions) a month, about 2,000 minutes. So changes are pushed together, a few times a week, and tried here before.
3. A page that is not finished hides behind a switch, a row in the database. The switch has a last day.
4. The database changes [in two steps](https://www.prisma.io/dataguide/types/relational/expand-and-contract-pattern): first add the new, move the data and use it, later remove the old. Old and new code work at the same time, so nothing has to stand still. A migration that has run is never edited.
5. A decision that is hard to undo gets [one page](https://www.martinfowler.com/bliki/ArchitectureDecisionRecord.html) in `docs/decisions`: what, why, what else we looked at. It is never rewritten, only replaced by a newer one.

**With AI tools.** They write most of this code, and they [amplify](https://services.google.com/fh/files/misc/2025_dora_ai_capabilities_model.pdf) whatever is there, good or bad. So: small changes, one home for each thing, no limit that goes up without a word from Mike, and a question whenever a rule is missing. `CLAUDE.md` tells them, the compiler and the linter stop them, and a review ends (`REVIEW.md`).

## 9. What we leave out

| Not | Because | We think again when |
| --- | --- | --- |
| Microservices, Kubernetes | One person builds this | A part has to grow or be released alone |
| An ORM such as Prisma | Our safety is in SQL. Kysely gives types and stays out of the way | Writing queries slows us down |
| GraphQL, tRPC | An app from last year must still work. Plain REST with a document does that best | Other companies build on our API |
| Event sourcing | We keep a history of orders and a ledger. State stays in normal tables | Somebody needs the past of everything |
| 100% of all lines of code | Full coverage here means every situation, page and route. Some lines cannot be reached by clicking, and that is their purpose, like the database's second lock | Never |
| Import checkers such as dependency-cruiser | A script of our own (`scripts/check-boundaries.mjs`) reads every import in a second, and a new module of `core` has its wall by being a folder | We need more than walls and cycles |

## 10. What is still open

| What | Why it waits |
| --- | --- |
| The first run of CI, with WebKit and Firefox | The repository has to be on GitHub |
| The shared tests of fake and real for Stripe, Resend, EasyPost, Shopify and Square | They need our accounts |
| Comparing pictures of `/gallery` | It needs one machine that always draws the same |
| The budgets for real visitors | There are none yet |

Everything else that stood here on December 24 is done: the newest tools, a complete container, walls between modules, limits for coverage and for planted faults, made-up orders, `UnitOfWork` and outbox, a start file with fakes and a clock, a stranger at every door, a check for changes that would break an app, the gallery, and one page for each decision.
