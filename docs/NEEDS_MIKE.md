# What only Mike can do

Version of January 1, 2027. Everything that could be built without an account, a signature or a shop is built, both apps too. This is the rest, in the order that works. Prices were read on the companies' own pages in that week, where a link stands. It is not legal or tax advice.

**Three rules.**

1. No key and no password goes into a chat, an email or this repository. Each goes straight into the place that the table names.
2. Everything in part 1 to 3 works **without a company** and without real money.
3. If something here is unclear, that is a fault of this page. Ask, and it gets better words.

| Part | How long | When |
| --- | --- | --- |
| 1. Look at it on your own computer | 15 minutes | Today |
| 2. A home for the code, the web address, the accounts | 2 hours | This week |
| 3. The test site, and trying the real companies in their test modes | 1 day | Right after |
| 4. Decide six things | 30 minutes | Before the first shop sees it |
| 5. The company around it | Weeks, mostly waiting | Start in January |
| 6. The lawyer and the accountant | Weeks, mostly waiting | Accountant by February, lawyer by April |
| 7. Fill it | 2 days for the list, then each shop | From March on |
| 8. Approvals that take weeks | Waiting | As soon as the company exists |
| 9. The opening | A day | July 18, 2027 in the plan. The code would allow earlier |
| 11. The two apps | An evening on your own iPhone. The stores: a day of work, weeks of waiting | The evening: any time. The stores: once the company exists |

## 1. Look at it on your own computer

You need Node 26, pnpm (`npm i -g pnpm@12.30.1`) and Docker for the database. The code is in the folder `eight-blocks` on your computer, with every step of its history. In that folder:

```bash
git fetch && git switch overhaul     # once it is merged: git switch main && git pull
pnpm install && docker compose up -d
pnpm demo
```

It prints two addresses. With `pnpm demo:app` or `pnpm demo:roasters` there is a third one: the app for customers, or the one for roasteries. The second is a desk, and there you can be anybody: Dana who buys, Ana who owns a roastery, one of us. You can move the clock, and read every email that would have gone out. Nothing in it is real: no money, no mail.

- [ ] Buy a bag as Dana. Then be Ana, press “All roasted” and hand it over
- [ ] Press “Two years of numbers for Blue Door” on the desk, be Ana, and open “Review”. Write down every word that you have to read twice. You know no business words, and neither do most owners
- [ ] Press “The very first day”, be Mike, and open the city. This is what you will do for real in part 7

## 2. A home for the code, the web address, the accounts

**The name is Eight Blocks.** You decided it on December 27, 2026, and nothing waits for it anymore: buy the address, make the accounts, print. *A trademark is the right to be the only one who sells a kind of thing under a name.* You know the one risk, and you take it: the owner of EIGHT O’CLOCK coffee went against the name EIGHT50 COFFEE on December 22, and could write to us too. Two habits cost nothing and keep the names apart: never write “Eight Blocks Coffee”, and no digit 8. If a letter from a lawyer ever comes, do not answer it alone. What we found stands in `brand-name.md` of the project.

- [x] **GitHub.** The repository is there: `mmson6/eight-blocks`, public since December 31, so its tests cost nothing. They start there by themselves for each pull request (“Actions”), also in Safari's engine, and at night in Firefox and on Android. If something is red there, tell me. When it is private again (before launch), GitHub gives it [$12 of machine time a month](https://docs.github.com/en/billing/concepts/product-billing/github-actions), about 2,000 minutes. One full run takes about 125, and up to 110 more when something has changed that both apps are made of. A minute on a Mac counts ten times, so one build for an iPhone and an iPad takes 200 to 450. The runs at night (`weekly.yml`) then have to go back to once a month.
- [ ] **The overhaul goes in.** Look at the demo first (part 1). Then open [pull request 2](https://github.com/mmson6/eight-blocks/pull/2), press the arrow beside the green button, choose “Create a merge commit” and press it. Not “Squash”: then each step keeps its story. From then on everybody works on `main`.
- [ ] **Protect `main`,** right after that, so that nobody, and no agent, puts anything there without green tests. In a public repository it is free: [Settings › Rules › Rulesets](https://github.com/mmson6/eight-blocks/settings/rules) › “New branch ruleset”. Name it `main`, set “Enforcement status” to Active, under “Target branches” add the default branch. Switch on “Require a pull request before merging” (0 approvals, because nobody can approve their own) and “Require status checks to pass”, and add `code`, `tests`, `browser (computer)` and `browser (iphone)` there.
- [ ] **Its address on the internet.** The code says `eightblocks.market`, [$44 a year](https://www.namesilo.com/tld/market). `eightblocks.app` is [$17](https://www.namesilo.com/tld/app). Both were free on December 26, and both leave out the word coffee, so that nobody thinks of EIGHT O’CLOCK COFFEE. If you take another one, tell me: it is one command. Then let Cloudflare look after it (free plan, “Add a domain”, and type their two name servers at the shop where you bought it). Email, files and the site itself need it.
- [ ] **A mailbox** for `help@` and `hello@eightblocks.market`: Cloudflare › Email Routing forwards them to your Gmail [for free](https://developers.cloudflare.com/email-service/platform/pricing/).
- [ ] **The accounts.** Use the new email address and an app for the second step of signing in. None needs a company.

| Company | What for | What to make there | Where the values go |
| --- | --- | --- | --- |
| [Fly.io](https://fly.io) | Runs the website, the API and the worker. $11 a month | An organization of its own, in it two apps each for the test site and the real one (`DEPLOY.md`, 3.3). One token: `fly tokens create org` | GitHub secret `FLY_API_TOKEN` |
| [Neon](https://neon.com) | The database. About $20 a month for the real one. The free plan is enough for the test site: it runs about 16 days a month without a break, so stop its worker when nobody tests | Two projects (`DEPLOY.md`, 3.1) | `DATABASE_URL` at Fly.io, the owner's login as GitHub secret |
| Cloudflare R2 | Photos and papers. Free up to 10 GB | Two buckets each, a token for them (`DEPLOY.md`, 3.2) | `R2_…`, `FILES_URL` |
| [Resend](https://resend.com) | Sends and receives email. Free up to 100 a day, [what comes in counted too](https://resend.com/docs/knowledge-base/account-quotas-and-limits), then $20 a month | Two domains there: `eightblocks.market` to send, `costs.eightblocks.market` to receive (roasters forward their invoices to it). Copy the records it shows into Cloudflare, and add one more, without which Gmail trusts nobody: type TXT, name `_dmarc`, text `v=DMARC1; p=none` | `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `MAIL_COSTS_DOMAIN` |
| [Stripe](https://stripe.com) | Cards, and the money of the shops | A sandbox with **Connect** switched on. Three webhooks (`DEPLOY.md`, 3.5) | `STRIPE_…` |
| [EasyPost](https://www.easypost.com) | Shipping labels, USPS | The test key, one webhook with a secret | `EASYPOST_…` |
| [Google Cloud](https://console.cloud.google.com) | “Continue with Google” | A project, its consent screen (“In production”, or only people on a list can sign in), an “OAuth client” for a web application. Back to: `https://…/v1/auth/callback/google` for both sites | `GOOGLE_…` |
| [ntfy](https://ntfy.sh) | Rings your phone when something burns. $6 a month | The app on your phone, one topic with a name nobody can guess | `ALARM_URL` (`DEPLOY.md`, 3.6) |
| [UptimeRobot](https://uptimerobot.com) | Looks from outside whether we are there. Free | Two monitors (`DEPLOY.md`, 3.6) | – |
| [Stadia Maps](https://stadiamaps.com/pricing/) | The ground under the pins. $20 a month, because the free plan is not for businesses. Without it the map shows a quiet pattern, so it can wait until the opening | Add the domain there, then no key is needed | GitHub variables `NEXT_PUBLIC_MAP_TILES_URL` = `https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}.png`, `NEXT_PUBLIC_MAP_CREDIT` = `© Stadia Maps © OpenMapTiles © OpenStreetMap` |

These can wait. Until each is there, its button is not on the site:

| Company | What for | |
| --- | --- | --- |
| [Claude API](https://platform.claude.com) | Reads a photo of a bag or a receipt, so nobody types | `ANTHROPIC_API_KEY`. A few cents a day |
| [Twilio](https://www.twilio.com) | Calls a shop to prove that a page is theirs | `TWILIO_…`. Three other ways to prove it work without |
| [Apple Developer](https://developer.apple.com/programs/) | “Continue with Apple”. $99 a year, and the app needs it anyway (part 11) | `APPLE_…`, from the Services ID and the `.p8` file |
| The same account, once “Continue with Apple” is on | People may hide their email there. Apple then passes our emails on, but only from an address that we have named before. Without this step these customers never get a confirmation, on the website and in the app | At Apple under Services: “Sign in with Apple for Email Communication”. Name the domain `eightblocks.market` and the address from which we write. Nothing goes into the code |
| [Square](https://developer.squareup.com) | What a shop's register sold comes in by itself. Its manual asks for no approval | One free app. Back to `https://eightblocks.market/connected/square`. `SQUARE_APP_ID`, `SQUARE_APP_SECRET` |
| Bank accounts | A shop's costs find themselves | Part 8 |

## 3. The test site, and trying the real companies

- [ ] `DEPLOY.md`, part 3, from top to bottom, for `staging`
- [ ] Set the GitHub variable `RELEASES` to `on`. From then on everything green goes there by itself
- [ ] The checks in `DEPLOY.md`, part 7

**What no document of these companies answers.** The code follows their manuals, and a fake that behaves like the manual says passes every test. These points have to be seen once with the real test mode. For each: do it, look whether the page says the right thing, and if not, send me what Stripe's page “Events” shows.

| # | Try this in the sandbox | It should |
| --- | --- | --- |
| 1 | Buy with `4242 4242 4242 4242`, with `4000 0025 0000 3155` (the bank asks first), and with `4000 0000 0000 9995` (no money on it). Then `3155` once more: close the bank's window and pay with `4242` in the same checkout | Paid; paid after a second window; a clear no, and the bag is still there. The last one is paid with the second card, and Stripe shows one payment for it, not two |
| 2 | The same with Link, Apple Pay on an iPhone and Google Pay on an Android phone | Paid. The browser's console names no blocked address |
| 3 | “Send it regularly”, every week, and look again in a week: at 8 in the morning of the day before orders close the money is set aside, and taken when they close | An email the day before with the amount, and at Stripe one payment that was held first and then taken. The card was not asked again |
| 4 | Give that regular order another card: `4000 0000 0000 0341`. It can be saved, and every payment with it fails | The email “Your bank said no”, and another card can be given. Then take that card away on Stripe's own page of the customer: the regular order waits for a card, and no alarm rings |
| 5 | A café pays its invoice from a bank account (Stripe's test bank, once “success”, once “fails later”) | “On its way”, days later paid, or the bill opens again. Stripe's fee is 0.8%, $5 at most |
| 6 | Give back half of an order, then all of it | Both arrive, and our books show the same as Stripe the next morning (`/admin/money`: “Books balance”) |
| 7 | Pay with `4000 0000 0000 0259`: the customer goes to the bank against us. Send an answer | The case stands on our problems page with its last day. Stripe takes $15, and $15 more for the answer |
| 8 | A shop connects its bank (Connect's test data), sells something, hands it over, and Wednesday comes | One payout, to the cent like the statement. The sales tax goes by itself, before the 20th of the month after |
| 9 | `BANK_ACCOUNTS=yes` in the sandbox: a shop shows us its test bank | Money that left the account is a cost, money that came in is not. The other way round is the one thing Stripe's manual does not say |
| 10 | In EasyPost's test mode: print one label and cancel it within a minute (later their test does not give money back). Print three at once and press “Ask USPS to collect them” | EasyPost lists one refund, and one pickup for three boxes. The labels print on a 4×6 label printer and on paper |
| 10b | Once the real key is there: send one real box to yourself, and type a size that is too small. Test labels do not travel, and nobody measures them | Its tracking moves the order to “On its way” and “Delivered”. Some days later USPS takes a little more, and our books say “USPS measured a box” |
| 11 | Send a PDF to `blue-door@costs.…` | It waits on the page of costs |
| 12 | With the first real shop: connect its Shopify store (18.13) and its Square register, and let one week come in | The week is the same as in their own reports there, to the dollar. If not, tell me which day differs |

## 4. Decide six things

Each is built the way the first answer says. Another answer is a small change, most of them on our own pages.

1. **What we take from wholesale.** *Wholesale is a café or an office that buys 5 lb bags every week, instead of a person who buys one.* Built: a café that finds the roaster here costs the roaster 10% in the first 12 months, then 5%. A café that the roaster brings along costs nothing, for good. Why: roasters guard these customers more than any others, and 25% would end the talk.
2. **How many early partners, and for how long.** Built: the first 10 shops pay 20% instead of 25% for 6 months. They will ask.
3. **Who answers customers.** The pages promise an answer within 4 working hours. You have a job. My advice: change it to one working day (`/admin/cities`, “We answer”: 8 hours), and answer mornings and evenings.
4. **What a point is worth.** Built: 1 point for each dollar of coffee, 50 points are $1. That is 2% back. Points are a promise that costs us money later, so begin small. More is easy, less needs a letter 30 days before (`/admin/discounts`).
5. **“I do not like how it tastes.”** Built: one bag back for each customer, once, and we pay it. It is the bravest promise on the site, and the one people tell others about.
6. **When.** The plan opened on July 18, 2027, because building was to take 28 weeks. The code is there now. What is left takes weeks because of people: the lawyer, the accountant, Stripe, the shops. May is possible if part 5 and 6 start in January.

The rest of the rules that nobody has confirmed carry the word **(proposed)** in the documents. They stay as they are unless you object. The guide for owners lists them with the other choice: https://claude.ai/artifact/V5t2636N4CgRczxYbdhHr6 (tab Decisions).

### What the overhaul has decided meanwhile

You said on January 1 that it goes on without waiting for you. Where no document had an answer, the safest one was taken. All of it is **(proposed)**: it stays unless you object, and each is a small change.

**Rules**

| # | The question | What it does now |
| --- | --- | --- |
| 1 | A fee that we have announced is taken back, and a shop has signed for it already. Another of today's rates is higher than what it has signed | It cannot be taken back (`FLOWS.md`, part 7) |
| 2 | Nobody should drink a bag, and at the same time we have asked its customer something else | The warning goes first, everywhere, and the question waits behind it |
| 3 | A card was refused, and the customer begins anew | The $3.00 and the points are free again at once. Before, they were held for thirty minutes, and whoever came back in that time paid $3.00 more |
| 4 | How far ahead can we announce a change of our fees, the agreement, our terms or the points? | 90 days at most. So long we know who had our letter, and whoever had it has to hear it if the change does not come |
| 5 | A set, and one of its coffees is sold out, over for the season or off the page | Its shop reads what its customers read: it is sold out, and until which coffee is back. Before: “On sale” |
| 6 | “Sold out for one roast”, and orders for that roast are closed | The coffee is on sale again from then on. Before, it said “Sold out” until the roast was done, and “There is some” did nothing |
| 7 | Can somebody press “All roasted” while people still order for that roast? The website said yes on its day, the app no | No. Every regular order in it would lose its turn. An owner or a manager closes the orders first, with one press, now also on the day itself. A minute later the regular orders are in it, and then it can be pressed. If our payment company is silent, nobody waits longer than ten minutes on the day itself |
| 8 | Somebody writes to us once more after the shop has found their bag | The page says by when we answer, and asks “Was everything all right?” only after that. The website had asked it at once, and said nothing about an answer |
| 9 | They say “Not yet”, and then the shop finds the bag. Or they said “Yes”, and we write once more | The page asks again. Before, it said “A person reads it now”, and nobody did |
| 10 | One of us settles a conversation with the last answer | Nobody is asked how it was. “Yes” in the letter a week later counts all the same. Before, it said “One of us is on it already” |
| 11 | One of us has only answered a report, or a customer at a closed door took two more days or a box | The page says “Sorted”, and the shop reads “Solved”. Before, the customer read “$41.66 is on its way back”, and the shop “Refunded”, and no money went anywhere |
| 12 | A customer cancels the new bag and takes the money | The page of the report says that the money comes. It went on promising the bag |
| 13 | Somebody could get hurt, the money went back at once, and the shop pays | The shop can disagree from that minute on, as our letter to it says. The page had offered it only after our call |
| 14 | A report came to nothing | The shop is not asked anymore to agree to “your mistake” |
| 15 | A bag turns up while we read a report a second time | “It turned up” closes it. The button was there, and the server refused it |
| 16 | The day on the statement is over, and we have not sent the refund yet | The page says that we are sending it. It had said that the money went back |
| 17 | The card was closed, so the money for a report came back to us | The page of the report says so, and how the customer gets it. It had said that the money is on its way |
| 18 | One of us has answered a bank a moment ago | It leaves the list of the day, the number at “Problems” and the red note on the payment. Before, half of our pages still asked for it |
| 19 | A regular order has a card that did not work, and its coffee is over, too. Or somebody has paused it, and the coffee is over since then | In the first case the page asks for another coffee and not for another card, which would bring nothing. In the second it says “Paused”, and we write when it goes on |
| 20 | The shop sees on “Customers from us” how many “followed you for roast days” | Guests who gave only an email count, too. Until now only people with an account did |
| 21 | Somebody follows a shop with only an email, and opens an account with it later | They hear of its roast days, as they asked for. New coffees and the letters of the shop come only once they switch them on for this shop in the app, or follow it again. Until now both began by themselves |
| 22 | A customer goes to their bank, and also tells us that something was wrong, or the order is late | Nothing goes back from our side while the bank decides, and nothing if it gave them the money. One of us reads the report. Before, they could have it twice |
| 23 | The bank gave them the money for good, and the coffee is not in their hands yet | Once one of us has said who carries it, the order is over. A shop that had not begun to roast is not paid for it. One that had is paid, unless it was at fault |
| 24 | Somebody bought the same twice, and one of the two goes back before its roast | The shop is not paid for it. Before, we paid it for coffee that nobody makes |
| 25 | A bag was wrong, and the new one was wrong or got lost, too | Both wrong by the shop: the whole sale is undone, with the commission that it had got back. The mail lost the second: the shop keeps its money. Before, it paid in the second case, and kept our commission twice in the first |
| 26 | Stripe does not take a payout or a refund | We try every twelve hours until it does, and the phone of one of us rings once a day. Before, it was given up after 15 hours, and no button could send it |
| 27 | A roast is stopped, and nobody had pressed “All roasted” for it | Its bags stay in the shop, everybody who waits for one hears it at once and chooses, and a bag that somebody took home before is warned of like every other one. We take the day on which it was planned, until the shop says another. Before, such a bag was in no list, and nobody was told not to drink it |
| 28 | Somebody is put on the list of our people, or comes back to it, and has a passkey in the account already | It goes, and they are signed out. They sign in with a code and make a new one for our pages. The old one could be from somebody else who had read their mail |
| 29 | A regular order, and the shop does not grind it like that anymore. Or its box goes to a state where nobody mails coffee | It waits, nothing is charged, and we write what has to be picked anew, as when a shop stops mailing. Before, whole beans came without a word, or a box that nobody may send |
| 30 | The price of a regular order goes up, and the one that the letter was about is asked again: another card, or “Skip” and “Undo” | It still costs what the letter said. The higher price counts from the turn after it |
| 31 | They change the address after we have named the amount of the next one | It goes to the new address, and a new letter names the amount anew |
| 32 | A stopped roast, they have not chosen yet, and the shop makes their bag in its next roast | The choice about the stopped bag is over, and the letter about the new day asks instead: wait, or the money. With no answer they wait. Before, no answer would have sent the money back while the new bag was made |
| 33 | A shop that sells moves to a town whose sales tax nobody has looked up | The new address waits for us, as the first day of a shop there does. Our yes needs the rate of the town. Before, the shop sold without any sales tax from there |
| 34 | Somebody says that a page with an owner is theirs, and has sent a proof | Until it is settled a new name, address or phone waits for our look, and nobody can change the bank. OWNERS.md said so, and no code did it. Saying it without a proof holds up nothing |
| 35 | We take a page back from somebody who should not have it | Nobody sees it, and nobody can take it, until one of us has compared what stands on it. Before, it was public at once with everything that they had typed, and they could take it again |
| 36 | A roastery that sells has a new owner | They type their legal name and their account at the tax office before they can sign. Before, it sold without both |
| 37 | Somebody has bought a roastery that had left, and the license shows it | The page is open again, and they open the shop like the first time. Everybody who was on the team before is out, also their tablets, and the name, the tax account and the bank of the owner before are gone. If we had ended the work, the page stays closed until one of us takes that back |
| 38 | A roast day says an hour for the pickup at which the shop is closed, because somebody typed it so, or because the hours of the week are others now | The page names an hour after the door opens, or the next open day. Before, it named the typed hour, and people stood at a closed door |
| 39 | Somebody says “I am the owner” and sends the license, and whoever has the page answers “Yes, as staff” | The license counts, and a person compares it. Without a license they are staff |
| 40 | A roaster raises a price, and a café takes one bag out of an order from before | The bags that stay keep the price that the order says. Before, they cost the new one, and nobody had read that |
| 41 | Our invoice to an office is two weeks late, and it has a regular order | No next turn is planned until it is paid, and nobody begins or changes one. The document said “New orders wait everywhere”, and regular ones went on |
| 42 | A roaster says yes to a new business, and its first coffee has sold out meanwhile | The account opens. The order ends, and the business reads that the coffee is sold out. Before, the yes did not work, and we told the business that the roaster had not answered |
| 43 | A shop has filed its sales tax, and a sale of those months comes in later, for example in a file | The page says how much it is and how much tax, and “Ask your accountant how to tell the state”. Before, it stood nowhere. For the accountant: is it a corrected form, or the next one? |
| 44 | An owner types another rent | It counts from the next day on which it is paid, and in the set-up from today on. Only an amount typed on the same day is a slip, and is written over. Before, a new rent changed what last year had kept |

**Words that nobody had written yet.** Each of them replaces a sentence that was wrong in that moment.

| Where | The words | When |
| --- | --- | --- |
| The list of orders and the app | “It stays in the shop”, “We look at its roast first” | The roast of a bag was stopped, and we have not written to its customer yet. Before: “Ready for pickup” |
| The app, also above its tabs | “Please do not drink it. It is on its way. Open this first” | A box with such a bag is in the mail. Before: “Arrives Friday” |
| The widget | “Please do not drink it”, “Please wait. Blue Door looks at this roast first” | The same two |
| The first page of the website | “Do not drink it”, “Please wait”, each with one sentence | The same two |
| The app for roasteries, a roast on its own day | “Roast it now”, “Close orders and roast now?” | People still order for it. Before: “Roast the coffee of Friday, April 30 today?” |
| “Ship today”, for the shop | “Labels that are being made” | USPS still makes all of them. Before, no button led to the page that waits for them |
| The page of an order, for the shop | “The first box left all the same” | Another bag was to come for it, and somebody had put the first one in a mailbox |
| A letter to the shop | “Dana has it mailed now. The postage comes out of your next payout.” | Somebody stood at a closed door, and wants it mailed. Before: “It costs you nothing” |
| Our own pages | “Stopped”, “Came back”, “was to roast Tue, Apr 20” | One word about an order, for us |
| A letter to a shop about a higher fee that does not come | “But you have given notice, and that still counts: new orders end after May 17. You can take it back until that day.” Or: “The notice that we gave you still counts”. Or: “Another one comes instead, and it has a letter of its own.” | A notice is running, or another change is on its way. Before: “You do not have to do anything” |
| The coffees of a shop | “Sold out until Guji Hambela is back” | A set with a coffee that is gone. Before: “On sale” |
| The same | “On sale, no roast planned” | Nobody can order it, because no roast of it is ahead. Before: “On sale” |
| The roast plan on the website | “Before orders close? You can close the orders now and roast it today.” | The day of a roast, and people still order for it. Before: “All roasted” |
| The page of an order, over a report about taste | “Did our tip help?” | They try a tip first. Before: “We are looking at your report”, and nobody did |
| The problems of a shop | “The customer chooses how it goes on. A box or the money comes out of your next payout. If they come again, it costs you nothing.” | The door was closed, and the customer has not chosen. Before: “Refunded” |
| A conversation with us | “This takes longer than we said. We answer as soon as we can. We email you, so you can close this page.” For a shop: “We have it. It takes longer than we said, and we answer as soon as we can.” | The hour that we had named is over. Before: “A person answers by” that hour |
| The pages of a café and of its roaster | “They did not answer in time”, “You did not answer in time” | Nobody has said yes or no to an order for a week. Before: “They said no”, and the letter said something else |
| The page of an order, for the roaster | “Was due Fri, Apr 23. Did it go out?” | The day is over, and nobody has pressed “It went out”. The list said so already, and the page said “You bring it Fri, Apr 23” |
| The page of an invoice, for both | “Nothing to pay”, “Everything on it was taken off, so nothing is owed.” | The roaster took everything off. Before: “$0.00 arrived. Thank you.” for the café, and “Due May 1” for the roaster |
| Our own pages about fees and terms | “The first day can be Jul 15 at the latest. So long we know who had our letter.” | Somebody of us types a day that is too far away |
| The change of an email address | “Your old email is back.” | “Change it back” in the letter to the old address |
| Every page with a button that gives money back | “A bank looks at this payment already, so it cannot go back here. Write to us, and one of us helps.” | The customer went to their bank |
| The page of an order that is over | “You have $19.33 from your bank, because you asked it about this payment.” | They went to their bank, and it gave them the money. Before: “Your money went back”, as if we had sent it |
| A regular order that waits: the pages and the letter | “Cedar & Sons does not grind it like that anymore”, “Cedar & Sons does not mail to where you live now”. Buttons: “Pick another grind”, “Pick another address”. Below a day: “Only with another grind”, “Only to another address”. When it is possible again: “Cedar & Sons grinds it like that again”, “Cedar & Sons mails to your address” | See row 29 |
| A new name or address that waits for us, on the pages of the shop | “In the first week we check it before it shows, so nobody can take your page over.” “Somebody else says that this roastery is theirs. Until that is settled, we check it first.” “We look up the sales tax of its town first.” “We look at it within one working day.” | See rows 33 and 34 |
| Our page of a change | “Nobody has looked up the sales tax of this town yet. Add the town first.” | See row 33 |
| The page of a stopped roast, and the letter that it was a false alarm | “Your bag does not come from this roast anymore. Your order says how it goes on” | See row 32 |
| The page of the shop, about a bag of a stopped roast | “Dana does not get it from this roast anymore” | See row 32 |
| The letter and the notice about a bag that waits, when a shop has changed its hours | “The shop has new opening hours.” | They were promised this letter, and nobody sent it |
| The letter that the postage for a second way goes back | “USPS brought your box to your door after all, so it does not go out again. This is the postage that you had paid for it.” | Nobody gave it back before |
| The agreement, for a new owner | “First say who sells from now on. We need your legal name and your account at the state’s tax office. Then you can sign, and new orders come in again.” “Until Oct 18 a first order we bring costs 20%, not 25%.” | See row 36 |
| The letter to a new owner | “Three things first. Type your legal name and your account at the state’s tax office. Then sign the agreement, so new orders can come in. And connect your bank, so the money finds you.” | See row 36 |
| The bank of a shop, while somebody else says that it is theirs | “Somebody else says that this roastery is theirs. A person looks at it within one working day. Until then nobody can change the bank.” | See row 34 |
| The page of an order, when the shop has written, and the page behind it | “A line from Blue Door”. “Blue Door reads what you write here, and so do we.” | The shop could read what somebody had written to us about it. Now there are two conversations. Before, this page also said: “Blue Door does not read this” |
| The letter to an owner whose roastery had left, and somebody else shows its license | “Kim Real has shown us the food license of Halsted Street, so the page is theirs now. What you earned here stays yours. If this is wrong, answer this email.” | See row 37 |
| The letter and our own page when we take a page back | “Nobody sees it until one of us has compared what stands on it.” | See row 35. Before: “It shows public facts again” |
| The sheet for the sales tax, its print, the letter and the step before the day | “Thirty website days have no number: Apr 1, Apr 2 and 28 more”, “We sold nothing” as an answer. “…but 57 counter days and 14 website days are missing” | Before, it named only days at the counter, and none from before the shop told us anything |
| The same page after it was filed | “After you filed January to March 2027, $3,000 more came in. The form that you sent does not know it: its tax would be $45 more. Ask your accountant how to tell the state.” | See row 43 |
| Our phones | “A payout does not leave”, “A refund does not leave” | Stripe has said no for 15 hours |
| Three sentences with a number of a rule | “kept it for seven more days” (before: “for one more week”), “the last 60 days” (“the last sixty days”), “We tell you 30 days before any would go” (“a month before”) | The number comes from the rule now, so it is written as the rule has it. “Nobody opened it in its week” is “in time” |

## 5. The company around it

*Why a company at all? If somebody gets sick or a shop sues, they sue whoever sold it. Without a company that is you, with your savings. An LLC is a box: they can take what is in the box.*

| | What | What it is, in plain words | Cost and time |
| --- | --- | --- | --- |
| [ ] | **Register the name** at the [trademark office](https://www.uspto.gov/trademarks). Do this one with a trademark lawyer: how the request is worded decides how close it comes to EIGHT O’CLOCK | The name is yours for a marketplace like this one, everywhere in the country. Without it only where people know you | [$350 for each kind of business](https://www.uspto.gov/trademarks/trademark-fee-information), and they do not give it back. The lawyer has a price of their own for writing it |
| [ ] | **Form the LLC** in Illinois, with the final name | The box | About $150 once and $75 a year ([BizReport](https://www.bizreport.com/how-long-to-start-an-llc-in-illinois), check the state's form), one to two weeks |
| [ ] | **EIN** at [irs.gov](https://www.irs.gov/ein) | The company's own tax number. The bank and Stripe ask for it | Free, ten minutes online |
| [ ] | **A business bank account** | Keeps the company's money apart from yours. If they mix, the box leaks | An hour |
| [ ] | **The town's license for a business at home**, if your town has one | Permission to work from your address | In Chicago [every two years](https://www.chicago.gov/city/en/sites/chicago-business-licensing/home/homebasedbusiness.html) |
| [ ] | **A PO box** in the company's name | Every email that sells something has to show a postal address ([FTC](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business)). Without the box it is your home | At a post office. Then `POSTAL_ADDRESS` |
| [ ] | **A phone number with a machine** | Under every coffee there has to be a way to report something by phone ([FTC](https://www.ftc.gov/business-guidance/resources/INFORMAct)). You listen to the machine every day | A few dollars a month. Then `SUPPORT_PHONE`, written like `+13125550190` |
| [ ] | **Insurance**: general liability, and cyber | Pays when somebody gets hurt, and when data is stolen | Ask two brokers. $40 to $100 a month in our plan |
| [ ] | **Somebody for complaints about pictures** at the [Copyright Office](https://www.copyright.gov/dmca-directory/faq.html) | If a shop uploads a photo that is not theirs, its owner has to find you. With it the shop is responsible, and not you | $6, every three years |
| [ ] | **Stripe in real mode**, with Connect | Until then only test cards work. It wants the LLC, the EIN, the bank account, the website and the policy pages | A form of an hour, days of waiting. Then set the payouts to our own bank to “manual” (`DEPLOY.md`, part 3.5). Otherwise the money of the shops leaves with ours |
| [ ] | **Some money at Stripe** | Refunds and disputes go out of our balance first. Without any, a refund waits | $500 is enough at first |

## 6. The lawyer and the accountant

Take these lists along. The pages are written, and each answers one question of theirs before they ask it.

**The accountant** (by the end of February, an hour or two). *Sales tax is what a customer pays on top and what belongs to the state. Somebody has to add it up and send it in, and the question is who.*

- [ ] **Who files.** A marketplace has to file once its sales in Illinois reach $100,000 in 12 months ([Illinois](https://tax.illinois.gov/research/publications/bulletins/fy-2026-12.html)). Below that each shop puts these sales on its own form ([chart](https://tax.illinois.gov/content/dam/soi/en/web/tax/research/taxinformation/sales/documents/pio-111-il-retailer-flowchart.pdf)), and we hand it the tax before it is due. Is that right, and on which day does it change?
- [ ] **How much.** Groceries carry 1.5% in Cook County and 1% in the other five ([Illinois](https://tax.illinois.gov/research/publications/bulletins/fy-2026-34.html)), and 1% more where a town wants it ([Illinois](https://tax.illinois.gov/research/publications/bulletins/fy-2026-11.html)). Is a bag of beans groceries, whole and ground? And if a shop roasts in one town and hands over in another, which one counts?
- [ ] **Discounts and points.** We pay them, so the tax stays on the full price ([rule](https://ilga.gov/commission/jcar/admincode/086/086001300S21250R.html)). Right?
- [ ] **Postage.** Not taxed, because people could also pick it up ([rule](https://ilga.gov/ftp/JCAR/AdminCode/086/086001300D04150R.html)). Right?
- [ ] **A bag that we buy again.** The mail loses one, and we buy a second one from the shop at its full price and give it away. Who owes tax on it?
- [ ] **Points as a debt.** The books carry points that nobody has used yet as what we owe, 2 cents each. Right?
- [ ] **Wholesale.** A café with a resale certificate pays no tax, an office does. Please read page 17.5 (the sales tax sheet) and the form for the certificate line by line
- [ ] **The numbers for owners** (`NUMBERS.md`, “What we take until somebody says better”): does any of these guesses mislead a shop?
- [ ] **Each shop's own tax account.** We ask for the number and do not check it. Do we have to?
- [ ] **Money that nobody takes**, because a shop never connects a bank or a card is closed. After three years the state wants it ([law](https://ilga.gov/legislation/ilcs/documents/076510260K15-201.htm)). How?
- [ ] **How long** do we keep orders and books? We plan seven years
- [ ] **Chicago's own taxes**: 0.5% of what a “place for eating” sells ([City](https://chicago.gov/city/en/depts/fin/supp_info/revenue/tax_list/restaurant_tax.html)), and 15% on rented software ([EY](https://taxnews.ey.com/news/2026-0384-chicago-fy26-budget-bill-increases-various-taxes-creates-new-social-media-amusement-tax)). Do they touch us or the shops?
- [ ] **Your own taxes** from the first month with income on

**The lawyer** (ask by the end of April, texts by the end of June; $1,500 to $3,000 in our plan)

- [ ] **Terms, privacy, refunds, shipping** (`/terms`, `/privacy`, `/refunds`, `/shipping-and-pickup`). They stand on the site in our words. The numbers in them are what the software really does, and a test compares both. So change words freely, and tell me when a number changes
- [ ] **The agreement with roasteries** (`assets/legal/agreements/2026-12-01.pdf`). Then upload the new one on `/admin/fees`. Without it no shop can open
- [ ] **Regular orders**: Illinois wants the terms before the yes, a message with how to stop, and a way to stop online ([law](https://ilga.gov/legislation/ilcs/documents/081506010K10.htm)). A stricter bill of 2026 [did not pass](https://www.billtrack50.com/billdetail/1964438). Does something like it come back? Our pages 12.6, 12.7 and the email 5.49
- [ ] **Points, gifts and “bring a friend”**: is a point a gift card in the eyes of the law? They run out after 12 months without an order
- [ ] **Unsafe food**: a food facility has to report it within 24 hours ([law](https://codes.findlaw.com/us/title-21-food-and-drugs/21-usc-sect-350f/)). Does that mean a small shop with a counter, or us? And the words we send when a roast is stopped (5.58, 5.73)
- [ ] **Who sells a bag that is shipped**, in the eyes of the [shipping rule](https://www.law.cornell.edu/cfr/text/16/435.2): the roastery, or we? The software does what the rule wants in both cases
- [ ] **What we keep about people, and for how long**: the table in `JOBS_AND_MESSAGES.md`, part 5
- [ ] **What the law asks, and where it is kept**: `FLOWS.md`, part 8. Is that list complete?
- [ ] **When we may stop a shop at once**, and whether we may send a bill to one that has left
- [ ] **Wholesale**: terms of payment, late bills, the certificate for resale
- [ ] **Connected stores, registers and banks** (18.6): we read a shop's other sales in its name, and for Shopify with a key that the shop has made. That makes us its service provider, who may use the orders only to show the shop its own numbers. Does our agreement say so, and is our sentence before the yes enough?
- [ ] **The app.** The part “If you use our app” of the privacy page is new and in my words. It says what stays on the phone, that Google's label reader and map tell Google how well they work, and that small repairs come from Expo. And one question of Google's form: does “somebody felt ill”, in a report about a coffee, count as health data? The answers I propose are in [`STORES.md`](STORES.md), parts 4 to 6
- [ ] **A license for wholesale only**: we do not open such a shop, because a bag to somebody's home is a retail sale ([Illinois](https://dph.illinois.gov/topics-services/food-safety/manufactured-food.html), [Chicago](https://chicago.gov/content/city/en/sites/chicago-business-licensing/home/wholesalefood.html)). Right?

## 7. Fill it

- [ ] **The first of us.** `DEPLOY.md`, part 4, steps 1 and 2
- [ ] **ZIP codes and neighborhoods.** `DEPLOY.md`, part 4, step 5. Read `data/places_chicagoland.csv` once before: I made it from memory, and you live there. “0.8 miles away” and “Logan Square” come from it
- [ ] **The 123 roasteries.** Bring the list in, then compare each with its website and publish it. A minute or two for each, so three evenings. Nobody has checked them yet, and the site says “Checked” with a date. Look twice at the email address: when more than 4% of our emails come back, Resend may stop all of them, the codes to sign in too. The software writes to twenty listings a morning, stops at 2%, and tells you
- [ ] **Sales tax** of each town with a shop, at [MyTax Illinois](https://mytax.illinois.gov/_/), before the shop opens. Two minutes for each on `/admin/cities`. Again on June 1 and December 1
- [ ] **Real photos.** Six pictures on the first pages are computer-made (`apps/web/public/pictures`): `trio`, `cup`, `pour`, `press`, `espresso`, `tray`. Take them at your friend's shop, by a window, in the morning. The same names, and they are in
- [ ] **Your friend's shop**: license, tax number at the state, coffees and photos, roast days, hours, bank. Prepare it for them on `/admin/roasteries`, and let them look through it. One real week of sales and costs, worked out by hand, to put beside our Monday page
- [ ] **Two more shops** that say yes. No code can answer whether roasters want this. Three conversations can
- [ ] **Instagram** with the final name (`@eightblocks.market` is what the pages say today), before somebody else takes it

## 8. An approval that takes weeks

| | What | What they want | Then |
| --- | --- | --- | --- |
| [ ] | **Stripe Financial Connections**, to look at a shop's bank account | A registration in the dashboard, in real mode | `BANK_ACCOUNTS=yes`, and the button appears |

Until then a shop types its costs or takes a photo of a receipt, and the page offers “Tell me when”.

**Shopify needs nothing from you anymore.** I had planned an app in Shopify's App Store. Then I read their rules word by word: they want no marketplaces there without an approval, and the way our page asked for a store is forbidden. So a shop now makes a key in its own Shopify account, five steps on our page, about five minutes (`decisions/0026`). Do it once together with your friend's shop, if they are on Shopify. You will see where people get stuck.

## 9. The opening

- [ ] The policies count from this day: tell me the date, it is one line in the code (`POLICIES_FROM`)
- [ ] 20 real orders at your friend's shop, with nobody fixing anything by hand
- [ ] Switch each of the switches off and on once (`/admin/switches`), stop one roast for real, and restore the database once (`DEPLOY.md`, part 8)
- [ ] One more person on the staff list who can stop a roast, give money back and answer, for the day you are ill or on a plane
- [ ] `PUBLIC_SITE=yes`, the sitemap at Google and Bing, a QR card on each counter
- [ ] “Open Chicagoland”

## 10. After the opening: your day, your week, your year

The software does most of it and reminds you. This is what is left for a person.

**Each working day.** Open the overview (`/admin`). It shows what waits for a decision: a problem, a claim, a license, a letter, and what broke in our own programs (send me such a line as it stands there). If something could make a person ill, your phone rings at any hour.

**Each week.** On Monday open “How it goes” (`/admin/numbers`): eight weeks of orders and five shares, each with the mark where good begins, and what to do about a warning. Before Wednesday, when the money of the shops leaves, look at `/admin/money`: it has to say “Books balance”. And talk to one roastery that has not joined (`/admin/activity`: the ones that people ask for stand first).

**Each month.** Look that the sales tax we set aside has gone to the shops before the 20th. Send the month to your bookkeeper with “Export for the accountant”. On GitHub two pull requests come by themselves, “Packages” and “Workflows”: small updates of the tools we build with. Green: press “Merge”. Red, or a mail that a package has a hole: send it to me.

| In the year | What | Who does it |
| --- | --- | --- |
| First Monday of January | “Is this still right?” goes to every shop. Who has not answered after 20 days takes no new orders | The software writes. You call who is silent |
| End of January | Each shop gets its Form 1099-K, and the tax office by the end of March ([Tax1099](https://www.tax1099.com/blog/1099-k-deadline-2027/)) | Stripe, once you have switched it on there |
| April 15, June 15, September 15, January 15 | Your own income tax in advance, once the company earns money ([IRS](https://www.irs.gov/faqs/estimated-tax)) | You, with the accountant |
| April 30, November 30, December 31 | Food licenses end: in McHenry, in DuPage, in most other suburbs. In December many new papers come at once | The software writes to the shops 30 days before. You look at each paper |
| Before May 1 | Money that nobody has taken for three years goes to the state ([Illinois](https://www.ilga.gov/ftp/JCAR/AdminCode/074/074007600C04200R.html)). For money of 2027 that is 2031 at the earliest | You, with the accountant |
| June 1 and December 1 | Look up the sales tax of each town that has a shop | You. Two minutes for each town |
| September | The other companies change their calls. Shopify keeps a version for one year, and ours is from October 2026. Ask me to look at all of them, and at the large updates of our tools | You ask, I do it |
| December | Type the days without mail for the next year (`/admin/cities`, “Days without mail”) | You. Five minutes |
| Before the first day of the month in which the LLC was founded | Yearly report of the company, $75. More than 60 days late costs $100 more ([BizReport](https://www.bizreport.com/annual-report-illinois)) | You, online |
| Once a year | Insurance, web address, PO box, and later Apple ($99) | You |
| Every 2 years | The city's license for a business at home, if yours needs one | You |
| Every 3 years | The person for complaints about pictures, $6 | You |

## 11. The two apps

Both are built: the one for customers with everything of version 1.1, and the one for roasteries, for iPhone, iPad, Android phones and Android tablets ([`MOBILE.md`](MOBILE.md)). They have run in a browser that looks like each of them, and in simulated phones and tablets on GitHub's machines. Nobody has held them in the hand yet. The first three steps need no company and cost nothing. Everything after them waits for the LLC (part 5). The plan was to release once about 500 people use the site each week.

- [ ] **Look at them**, 15 minutes. `pnpm demo:app` for customers, `pnpm demo:roasters` for roasteries. Each prints its address
- [ ] **On your own iPhone.** Xcode is on your Mac already. Plug the phone in, `pnpm demo` in one window, `pnpm --filter @eightblocks/mobile on iphone` in another, and sign in to Xcode with your normal Apple account when it asks. Cards are only played there. Then go down the list in `MOBILE.md`, part 7. What needs Apple's services comes later: Apple Pay, notices, our links. Write down what is different from what stands there, and send it to me
- [ ] **The other one on an iPad or on the same iPhone:** `pnpm --filter @eightblocks/roasters on iphone`. If you know a roaster, take the iPad along. Ten minutes at a real counter show more than all our tests
- [ ] **The web address has to be bought first** (part 2). The numbers under which both stores know the apps are made of it, `market.eightblocks.app` and `market.eightblocks.roasters`, and can never change after the first upload

**Once the LLC exists:**

| | What | What it is, in plain words | Cost and time |
| --- | --- | --- | --- |
| [ ] | **A D-U-N-S number** ([Apple's page for it](https://developer.apple.com/support/D-U-N-S/)). Ask on the same day as the LLC | A free number that says which company you are, a little like a tax number. Neither store lets a company in without it | Free. [Up to 28 days](https://developer.android.com/developer-verification/guides/faq) |
| [ ] | **Apple's program**, [as the company](https://developer.apple.com/support/enrollment/) and not as yourself | Whoever joins as a person stands as the seller with their own name, and the change to a company later can take months | $99 a year. Days |
| [ ] | **Google Play**, [as a company](https://support.google.com/googleplay/android-developer/answer/13634885) | As a person you would first have to run a test with [12 people for 14 days](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en) | [$25, once](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en). Days |
| [ ] | **Expo**, an organization of its own | Makes the app from the code, for both phones, and brings small repairs to people without the stores | [$0](https://expo.dev/pricing) for 15 builds a month for each phone and repairs for up to 1,000 people. Then $19 a month |
| [ ] | **An Android phone** in your hand for a day | Nobody should release what nobody has held. A borrowed one is enough | – |

**Then these keys, once.** Rule 1 counts here, too: each goes straight into the place in the last column. Which name means what: `MOBILE.md`, part 6.

| | Where | What to make there | Where it goes |
| --- | --- | --- | --- |
| [ ] | Expo | `npx eas-cli@latest init` in the folder `apps/mobile`, and once more in `apps/roasters`. Each prints an id, which is no secret | `app.config.ts` of the same folder, line “project” |
| [ ] | Apple › Keys | One key with “Sign in with Apple” **and** “Apple Push Notifications service”. Apple shows it once | The API: `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, `APPLE_TEAM_ID`, `APPLE_APP_ID`. The website: `APPLE_TEAM_ID` |
| [ ] | Apple › Identifiers | A Merchant ID, `merchant.market.eightblocks`, and for it a certificate made from the request that [Stripe gives you](https://docs.stripe.com/apple-pay?platform=react-native) | Stripe › Settings › iOS certificates |
| [ ] | Google Cloud, the project from part 2 | An “OAuth client” for each app on the iPhone, and for each on Android with the print (SHA-1) of the key that signs it: four of them | The names of all four: `GOOGLE_APP_CLIENT_IDS` at the API. Those of the iPhone: `GOOGLE_IOS_CLIENT_ID` and `GOOGLE_IOS_ROASTERS_CLIENT_ID` at Expo |
| [ ] | Google Cloud | A key for “Maps SDK for Android”, only for our app. [Free, however many people use it](https://developers.google.com/maps/billing-and-pricing/pricing), but Google wants a card on file | Expo: `GOOGLE_MAPS_ANDROID_KEY` |
| [ ] | [Firebase](https://console.firebase.google.com), in the same project | Two Android apps with our two ids. Without it Android gets emails and no notices, and a tablet at a counter would only ring while its app is open. Free | The file `google-services.json` at Expo (one file knows both), the key of the service account at the API: `FIREBASE_KEY` |
| [ ] | Play Console › App integrity | Nothing to make: copy the print (SHA-256) of Google's key, for each app | The website **and** the API: `ANDROID_APP_KEYS` and `ANDROID_ROASTER_APP_KEYS`. Then our links open the app, and passkeys work in it |
| [ ] | Apple › Identifiers | A “Pass Type ID” with its certificate: the card with the pickup in Apple Wallet. Six steps to copy: `MOBILE.md`, part 6. It ends after a year, and an email tells you a month before | The API: `APPLE_PASS_TYPE`, `APPLE_PASS_CERTIFICATE`, `APPLE_PASS_KEY` |
| [ ] | Google Pay and Wallet Console | The same card in Google Wallet: our number there, and a service account that may make cards. Google looks at one before everybody may have it | The API: `GOOGLE_WALLET_ISSUER`, `GOOGLE_WALLET_KEY` |
| [ ] | [Apple](https://developer.apple.com/wallet/add-to-apple-wallet-guidelines/) and [Google](https://developers.google.com/wallet/generic/resources/brand-guidelines) | Download the picture of each “Add to Wallet” button, as SVG. Both let nobody draw one of their own. Ours is a plain button until then, and nobody sees it before the two rows above are done | To me. I put them in |
| [ ] | [Apple](https://developer.apple.com/design/resources/) and [Google](https://developers.google.com/identity/branding-guidelines) | Download their signs for “Continue with Apple” and “Continue with Google”, as SVG. Both want their own sign on these buttons, and nobody may draw it. On an iPhone Apple draws its whole button itself. The one of Google, and both on the website, have only words until then | To me. I put them in |
| [ ] | Your own head | Six digits for the people at Apple and Google who try the apps ([`STORES.md`](STORES.md), part 3) | The API: `APP_REVIEW_CODE`, and the forms of both stores |
| [ ] | Google Pay and Wallet Console | Ask for [real payments](https://developers.google.com/pay/api/android/guides/test-and-deploy/request-prod-access), with pictures of our bag and our card sheet from the test version | – |

**Then the release.**

- [ ] The test version on your phone and those of your friend's shop. The whole list of `MOBILE.md`, part 7
- [ ] The pages in the stores, two for each app: words, pictures, and the forms about privacy. All of it stands ready to copy in [`STORES.md`](STORES.md)
- [ ] The app for roasteries first, and a week with one shop that uses it every day. A customer who presses “I am here” should be heard
- [ ] 20 real orders through the app
- [ ] Send it in, three weeks before the day on which it should be there (proposed). Both stores look at an app first. Apple says [nine of ten within a day](https://developer.apple.com/news/?id=xpkhwg3l), but in the summer of 2026 people wrote in its own forum of [weeks](https://developer.apple.com/forums/thread/841789). Google may take [seven days or longer](https://support.google.com/googleplay/android-developer/answer/9859751?hl=en). In both you can choose that it goes out only when you press “Release”

Coffee is a real thing, so people pay with Apple Pay or a card, and neither store takes a share of it ([Apple](https://developer.apple.com/app-store/review/guidelines/), 3.1.3(e)).

**What it wants from you later.** $99 to Apple each year. Each summer Google asks for the newest Android ([August](https://developer.android.com/blog/posts/google-play-adaptive-quality-standards)), and each spring Apple for the newest Xcode. Ask me once in May for both, and test once before each release.

## What nobody can promise you

- **That every situation is covered.** 135 of them are walked through, and each one with pages on the website has a test in a browser. Still each round of looking found something. The last one let a crowd that throws dice press everything at once, week after week. It found, for example, that a shop paid for the second label when it had cancelled the first, and that nobody could have sold their roastery: the new owner could not sign. So real customers will find more. The rule for those: they write to us, a person decides, and the page of an order can refund or replace anything.
- **That the companies behave like their manuals.** That is what part 3 is for.
- **That roasters want it.** No code can answer that. Three conversations can.
