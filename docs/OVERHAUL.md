# The overhaul

Status: January 1, 2027: steps 1 to 7 are done in the branch `overhaul`, and step 8 is under way. Why: `decisions/0047`. This file goes when its last step is done.

**What it is for** (Mike, December 31): roasteries use Eight Blocks instead of their own Shopify website. What is missing for that comes right after: goods for sale besides coffee, a page with a look of its own, an address of its own, mail to other states, gift cards and codes (`PRODUCT.md`). Nothing that is built goes, wholesale and gifts included.

The product stays as it is: same features, same designs, same rules. Its inside gets one shape. It is done in one go, in small pieces, and the product works after each of them. Until step 8 is done nobody builds a feature and nobody starts another reading of the code. A mistake that somebody finds on the way is noted, and repaired where its new home is made.

## Done means

| What | December 31 | After |
| --- | --- | --- |
| Places in pages, emails and notices that read the state of a thing | 822 in 224 files | 0, because the server sends the answer and not the facts |
| Functions over 400 lines and files over 1,000, outside of tests | 10 and 6 | 0, and the linter keeps it so |
| Emails that no browser test sends | 21 of 155 | 0 |
| Browser tests that show nothing of their own | 160 of 593 | 0 |
| Numbers of a rule typed into a sentence | 187 | 0 |
| Files that make the database | 84 | 1 |
| Links between two tables without an index for every row | 125 of 324 | 0, and `schema.test.ts` keeps it so |
| Pages that take longer than a second with 100,000 orders | 3 of 57, and the emails in the morning | 0, and `pnpm size` keeps it so |
| Minutes for the tests below the browser | 18 | 13 on GitHub, beside everything else. The goal was under 10 |

The plan had two sharper goals: no function over the linter's limit for complexity (15 for what people see, 25 for the rest), and no file over 500 lines. Looked at on January 1: most of these 515 functions are pages and forms that show one thing or another, and cut by a number they become more pieces and not clearer ones. So the linter only refuses what is more tangled than the worst one today (70), and a reader of step 8 who gets lost in one says so.

Nor do the tests below the browser stay under ten minutes. Most of that time is 780 tests over HTTP with a real database, and what was left of them on January 1 is money, privacy and two at once. Nobody waits for them: the browser runs beside them and takes twice as long.

There is no goal for the number of lines. What counts is that a repair touches one place. Half of the 169 changes before the overhaul touched 13 files or more of the product code.

## How each piece goes in

1. Make it by the rules of `CLAUDE.md`, in a copy of the repository of its own, on a branch that begins at `overhaul`. The limit of 400 lines counts here, too.
2. `pnpm lint && pnpm typecheck && pnpm test && pnpm sound --change origin/overhaul`, and the browser tests of what it touches.
3. Old and new side by side, then `pnpm said`: nothing that people read has changed, except what the pull request names.
4. One reviewer, two where `quality.json` says so. Repairs, one second look.
5. A pull request into `overhaul`. Everything runs on GitHub, which costs nothing as long as the repository is public. When it is green, the session that leads puts it in, and the next piece begins from there.

**After each step** there is a pull request from `overhaul` into `main`, and everything runs once more. Mike looks at the demo and merges it. Nobody else changes `main`.

**When the same mistake comes up twice,** the rule is not clear. Write it anew, and make the piece once more by it. Do not repair the pieces by hand.

## 1. One starting point

- [x] The branch `overhaul` begins at `mobile-next` (`4bc4bce2`, the last commit before it), and these rules go onto it.
- [x] Everything on GitHub is green: on January 1, 2027, for the first time, with steps 1 to 4 and the roles of step 5 in it (`53590777`).
- [ ] Mike merges it into `main`. Then the branches `mobile-next`, `mobile-app` and `pictures/*` are deleted, and `begun/order-situation` after step 4.
- [ ] Mike protects `main` on GitHub: nothing goes in without a pull request and green checks. In a public repository that is free.
- [x] The indexes that were missing go in (with a test). They were found on December 31: every table was filled, and the 3,275 different questions of the server tests were asked again.
- [x] Every change runs on a computer and an iPhone. Android, Firefox and Safari on a computer run each night on which something has changed.

## 2. A judge that knows every word

- [x] **Side by side.** The old code that says something stays beside the new one until its step is over. Both are asked about 200,000 made-up things in every mixture, and each sentence that differs shows. The same number makes the same thing again. What draws and decides at once is drawn to text first. Tried on December 31 with the headline of an order: it took seven seconds and noticed all twelve planted faults. The browser tests about orders noticed four of them.
- [x] **Along the way.** `pnpm said`: the browser tests and the server tests write down what every page, screen, email, notice and lock screen says, once with the code of before and once with the code of now, and each difference shows. GitHub does the same with every push. This proves that the parts are joined as before. The worker stands right behind the server in these runs (`WORKER_MS=0`), and a look waits until it has nothing left to do, so nothing depends on the moment. Ids and the code for the counter are masked.
- [x] Every email is on the list of what a browser test must have touched again. 21 have had no test there since December 31.
- [ ] Two runs of the same code show no difference. A test that depends on the speed of the machine is repaired.
- [ ] The judge is judged: thirty small faults are planted, one after the other, and each one shows.

## 3. The list of situations

- [x] For each kind of thing below: its situations, the facts that each of them carries, and who reads it. It begins with what the website, the apps, the emails and the notices decide today. Where they differ, `FLOWS.md` is right. What `FLOWS.md` does not answer goes to Mike, all of it in one list.
- [x] No situation takes for granted that an order belongs to a roast. After the overhaul one can hold only a mug.
- [x] A rehearsal with one kind, on every surface, by somebody who has only these rules. The result is thrown away. What was unclear is written into the rules. Done on January 1 with conversations: the one thing that had to be settled was what `state` looks like when one word is enough (step 5). Its code was right, so it is not thrown away but brought into the new form.

## 4. Orders

The largest one, and where most mistakes were. It sets the pattern, so nothing else runs beside it. The four findings in `FINDINGS.md` are repaired here.

**The server asks `orderNow` and sends its answer as `state`.** The plan had been to send the facts under a seal. Why not, stands in `decisions/0047`.

- [x] `orderNow` in `packages/core/src/orders/order-now.ts`. Facts and the day in, one situation with its facts out. `ordersNow` in `packages/adapters` reads the facts, for one order or for many with one question.
- [x] `status`, `late`, `isReplaced` and whatever else a page decided by is gone from `packages/contracts`, so the compiler lists every place that has to change. `contracts`, `words` and `emails` may take from `@eightblocks/core/live` from now on, and `check-boundaries.mjs` knows that.
- [x] Emails and notices (`packages/backend/src/mail`) ask the same function in the moment in which they leave.
- [x] Whoever gets a gift, the friend who picks up and a card in a wallet may know less. Each of them has a function of its own in `core` (`giftNow`, `codeNow`, `walletShows`).
- [x] The words, typed by situation, for the customer, the shop and us.
- [x] The website, the two apps, emails, notices, the lock screen, widgets and the wallet only put it in its place. What they worked out by themselves is deleted, with its tests.

## 5. Everything else that has a state

The same for each. Up to four run side by side. Orders show how it looks: `order-now.ts` in `core`, `state` in the contract, and `say` with a table of words.

- **`state` is always an object:** `{ is, … }`, with the facts that belong to that situation and to no other. So `say` and `Says` work for every kind, and a page never finds a day that means nothing. An answer that we owe is in `{ is: "open", answerBy }`, and not beside it.
- **Several facts decide** (a roast: its day, its status, whether it is closing; a conversation: its status, whether it is settled, what they said to that): one function in `core` beside the rules of that thing, such as `roastNow`, with one table as its test. Reading it in SQL is fine where a list is counted or sorted by it, and then the same file says so.
- **One column is the situation** (a refund, a payout, a paper): the reading code writes `{ is: row.status }`, and no function is made for it.
- **A question about several of them** (“is this report over?”) is one function in `core`, next to the type, and the server, the website and the apps ask the same one.
- **They say different things today.** `FLOWS.md` decides. If it says nothing, take the answer that harms nobody, write it there as **(proposed)** and add a line to “What the overhaul has decided meanwhile” in `NEEDS_MIKE.md`. Do not stop for it.
- **A mistake on the way** is repaired if the state decides it, and named in the pull request. Any other goes to `FINDINGS.md`.
- **No contract has a field `status`.** Only the answer to a press on “Pay” and the health of a server keep theirs.

- [x] Roasts and coffees
- [x] Shops, pages in the list, claims and licenses
- [x] Problems, refunds, payouts, disputes and conversations
- [x] Boxes and labels
- [x] Regular orders
- [x] Cafés and offices: accounts, orders, invoices
- [x] Who on a team may do what: the server sends it (`can`), no screen asks for a role

## 6. Below

- [x] One file makes the database, and each table stands there with its constraints, indexes and policies. `schema.ts` and `TABLES.md` come out the same as before. Tried on December 31 with `pg_dump`: it makes the same database, only two triggers are written in another form.
- [x] **One row for each customer.** No table says who a customer is: 22 files work it out from an account or an email, in five ways, and no index helps. `customer` gets one row for each, with the email, and the account if there is one. `checkout`, `roastery_follow`, `email_follow` and `customer_roastery_link` point to it, and a guest who signs in is joined in one place. Tried on December 31 with made-up orders: the same answers as before. With 1,000,000 orders the News page (13.2) takes 0.04 seconds instead of an error, the emails in the morning five seconds.
- [x] `notify_request` goes into `waitlist`, `phone_alert` into `roastery_alert`. Each pair keeps the same thing twice.
- [x] Questions that no index can help are asked in another way. The list of payments (10.2) takes the newest thirty before it looks anything up. The books ask for a month by its first and its last day, not by its name (`to_char`). What counts something for each shop (10.7, 10.29) counts once for all of them.
- [x] Two limits go that nobody notices today. A sum of money over $21,474,836 is refused, because about 45 of them are forced into 32 bits (`sum(…)::int`), and our page about quality (10.24) stops there. A list of more than 65,535 ids is refused, too, because `in (…)` sends each one by itself (the payouts of one shop). A list that can grow goes as one array.
- [x] `pnpm size`, each night: a database with 100,000 orders and something in every table, each page opened once, each timed job run once. A page that takes longer than a second fails, and so does a job that takes longer than ten.
- [x] The page of a shop is cut into the parts that an owner would name (picture, story, coffees, hours), and one function makes the address of every page. So a shop can later move its parts and have an address of its own.
- [x] Each sentence takes its numbers from the rule (`packages/core/src/shared/limits.ts`). `scripts/check-sentences.mjs` is gone.
- [x] What nobody uses goes: exports, options, and whatever only served versions of the apps that nobody has. Looked for on January 1 with `knip` and by asking for every column, table and function of the database in the code: one dependency, four exports and one table were left.
- [x] The functions and files that are still too long are cut by what they are about. Then both limits of the linter are switched on: 400 lines for a function and 1,000 for a file, outside of tests.

## 7. Tests and documents

- [x] In the browser: every test that only repeats others goes into another one or says what only it shows. Then the run fails for it.
- [x] Below: the three questions of `.claude/rules/tests.md`, file by file. At least 90% of the faults planted in the code for money are still noticed: 91% of 1,624.
- [x] `WORDS.md` and `API.md` are gone: the words stand in `packages/words`, the calls in `CALLS.md`. `BUILD_PLAN.md` and `PROGRESS.md` are one page. `ARCHITECTURE.md` and `PRINCIPLES.md` say how it is now, in two thirds and half of the words.

## 8. One audit, and the rules take over

- [ ] One reviewer for each journey follows it through the code, from the first tap to the books, by `REVIEW.md`: finding and buying, picking up, a box, something is wrong, unsafe coffee, regular orders, gifts, joining, a day in the shop, a tablet without a signal, the numbers of an owner, cafés, money and payouts, signing in and accounts, our own pages. Important findings are repaired and looked at once.
- [ ] `lastAudit` in `quality.json` gets the commit, and `pnpm sound` says SOUND. Mike walks through the demo.
- [ ] This file goes, and with it the branch `overhaul` and the line in `ci.yml` that knows it.
