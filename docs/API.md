# API: every call, and the screens that need it

Written 2026-12-24 from the designs, looked through on 2026-12-26. **The exact list is [`CALLS.md`](CALLS.md)**, made from the code, with who may call what. What goes in and out stands in `apps/api/openapi.json`. This page says which screens need a call, and is what the phone app is built from. Where an address here differs from `CALLS.md`, that one is right.

House rules (see ARCHITECTURE.md): versioned under `/v1`, inside a version we only add fields. Money is cents plus currency. Times are UTC plus the roastery's time zone. Lists are paged by cursor. Anything that creates an order, a payment, a refund or a label needs an `Idempotency-Key`. Errors carry a stable code. **The server sends `allowedActions`; a screen never works out by itself what is possible.**

## When it does not work

Every other answer has the shape `{ error: { code, message } }`. The codes stand in `packages/contracts/src/errors.ts` with their HTTP status. A page goes by the code and shows its own words (WORDS.md). `message` is for us and is never shown. An app that does not know a code shows “Something did not load”.

| Code | Means | The page does | Website | App |
| --- | --- | --- | --- | --- |
| `invalid_request` | A field is missing or wrong | The field is marked, with a sentence under it |  |  |
| `sign_in` | Nobody is signed in, or somewhere else “sign out everywhere” was pressed | Sign in, then back to the same page | 4.1 | 1.24 |
| `card_declined` | The bank said no. The answer carries only a reason we may show | Its own page | 2.4 | 4.18 |
| `bank_check` | The bank wants to ask the customer first | Its own page | 2.11 | 4.28 |
| `not_yours`, `not_found` | It is not there, or it belongs to somebody else. Both look the same, so nobody learns what exists | Its own page | 11.4 | 10.9 |
| `too_late` | The step is not possible anymore. The answer carries `allowedActions` as they are now | The buttons change, with one sentence why |  | 5.21 |
| `changed_meanwhile` | Somebody else was faster, for example a colleague at the same counter | The page loads again and says what changed |  |  |
| `roast_closed`, `roast_full` | The time or the room is over. The answer carries the next roast | Its own page | 2.6, 1.23 | 4.20, 3.33 |
| `sold_out` | Nothing left, and no roast planned | Its own page | 11.5 | 3.22 |
| `shop_paused` | The shop takes no orders right now | Its own page | 1.24 | 3.35 |
| `total_changed` | The total is higher than on the button. The answer carries it, and why | Its own page | 2.5 | 4.19 |
| `address_unclear`, `does_not_ship_there` | What USPS says about the address | Its own page | 2.10, 11.7 | 4.27, 4.15 |
| `code_wrong`, `code_ended` | The code from the email | Its own page | 4.8, 4.11 | 1.18, 1.22 |
| `too_often` | Too many tries. The answer says how long to wait | “Please wait a minute, then try again.” | 4.11 | 1.22 |
| `helper_silent` | Stripe, the label service or another helper does not answer (FLOWS.md, part 6) | Never “it worked” and never “it failed” before we know | 2.12 | 4.29 |
| `closed_for_a_moment` | A switch is off (10.22), or we are down | Its own page | 11.6 | 10.3 |
| `update_needed` | The app is too old to order | Its own page |  | 10.5 |
| `internal`, `pricing_config` | Our mistake | “This did not load. Again.” We get an alarm |  | 10.4 |

## Everybody: `/v1/shop`

| Call | What for | Website | App |
| --- | --- | --- | --- |
| `GET /cities, /cities?q=` | Every city that is open or opens soon, with its roasters, and which one is near a town or a ZIP code | 12.11 |  |
| `GET /areas, /areas?q=` | Find a neighborhood or ZIP by its name. Answers “none” outside the 40 miles. Without a question: the middle of every one, so the device finds the closest itself and never sends its position | 1.19, 1.25 | 1.7, 1.21 |
| `GET /home` | Next roasts (three), ready bags, this week. Personal when signed in | 1.27, 1.1, 1.2 | 2.1, 2.2, 2.3, 2.4, 2.5, 2.6 |
| `GET /coffees` | List with filters `ready`, `week`, `taste`, `miles`, `decaf`, cursor paging. The order is always `inOrder` | 1.3, 1.4, 1.5, 1.6, 1.7 | 3.1, 3.3, 3.4, 3.5 |
| `GET /coffees/{id}` | One coffee, its next possible roast, ready bags, what is allowed now | 1.13, 1.22, 1.23, 11.5 | 3.15, 3.32, 3.33, 3.22 |
| `GET /roasters, /roasters/{slug}` | List, map box, one page with schedule and legal facts | 1.8, 1.9, 1.11, 1.24, 1.10 | 3.10, 3.8, 3.11, 3.34, 3.35, 3.12 |
| `GET /listings/{slug}, POST /listings/{slug}/events` | A roastery that has not joined. Every view and click is stored | 1.15 | 3.24 |
| `POST /listings/{slug}/reports` | Something on a page is wrong, or the owner wants it gone | 6.23 |  |
| `GET /search?q=` | Coffees, roasters, closest in taste (`searchCoffees`, `closeInTaste`) | 1.17, 1.18 | 3.26, 3.28, 3.29 |
| `POST /waitlist` | “Tell me when”: back in stock, back open, area, state, search | 1.16, 1.26, 11.5, 11.7, 1.24 | 3.23, 3.25, 1.21 |
| `POST /roasters/{slug}/follow` | “Hear before each roast”, with only an email and no account (`roastery_follow`) | 1.12 |  |
| `POST /mistakes` | A page of ours broke. The website and the browser tell us by themselves: the pattern of the page and what the program said | Every page |  |
| `POST /concerns` | Report a roastery. Who calls instead is typed in by one of us (`came_by`) | 11.8, 11.12 | 3.36 |
| `POST, DELETE /stop/{token}` | “Stop these emails”: stop, and take it back. Opened as a page it leads to the page. No sign-in, and the link never runs out. The “Unsubscribe” button of the mail program calls it too | 4.12 |  |
| `GET /addresses` | Every page that a search engine may show | – |  |
| `GET /status` | Whether orders are stopped, the line on every page, the oldest app version allowed, from when our terms count and what comes next, and for each city the numbers it promises (`CityPromises`) | 11.6, 11.2, 11.9 | 10.3, 10.5 |

## Bag and paying: `/v1/shop`

| Call | What for | Website | App |
| --- | --- | --- | --- |
| `PUT /bag` | Whole bag in, checked bag out: prices, dates, what changed | 2.1, 2.9, 2.8, 2.2 | 4.1, 4.25, 4.24, 4.26 |
| `POST /addresses/check` | USPS check: ok, apartment missing, not shippable | 2.10, 11.7, 4.9 | 4.27, 4.15, 4.14 |
| `POST /checkouts` | Makes draft orders, tax, discount, points. Needs an idempotency key | 2.3, 12.2, 2.5, 2.6 | 4.7, 4.9, 4.8, 4.19, 4.20 |
| `POST /checkouts/{id}/confirm` | Checks card and address for the discount again, then hands over to Stripe | 2.4, 2.11 | 4.18, 4.28, 4.16, 4.17 |
| `GET /checkouts/{id}` | What happened to this payment | 2.12, 2.7 | 4.29, 4.21, 4.22 |
| `POST /checkouts/{id}/email` | The receipt goes out again. If a guest typed the wrong address, to the right one, and the first link stops | 2.7, 3.5 | 4.22 |
| `POST /webhooks/stripe` | Paid, failed, refunded, a refund that came back, disputed. The only place that marks a checkout or later postage paid. The same event twice, or in another order, changes nothing (FLOWS.md, part 2) |  |  |

## Orders: `/v1/shop`

| Call | What for | Website | App |
| --- | --- | --- | --- |
| `GET /orders, /orders/{number}` | With `allowedActions`, so screens never decide | 3.7, 3.2, 3.1, 3.40, 3.43, 3.41, 3.42, 3.3, 3.4, 3.5 | 5.1, 5.4, 5.5, 5.45, 5.6, 5.14, 5.13, 5.15, 5.17, 5.18 |
| `PATCH /orders/{number}` | Grind, name, pickup or shipping, address. Before the order-by time. If it costs postage, the answer is a small payment, and the change counts when Stripe says it is paid | 3.18 | 5.30 |
| `POST /orders/{number}/cancel` | Full refund in the same minute | 3.9, 3.22 | 5.19, 5.20, 5.34 |
| `POST /orders/{number}/choice` | Answer to: moved, cannot make, box came back, three days late, not ready after a day, shop closed | 3.19, 3.15, 3.20, 3.37, 3.43, 3.21 | 5.31, 5.22, 5.32, 5.16, 5.45, 5.33 |
| `POST /orders/{number}/ship` | Ship a pickup order for the postage: a small payment, as above | 3.10, 3.39, 3.42 | 5.11, 5.13, 5.12 |
| `GET /orders/{number}/apple-pass`, `POST …/google-pass` | The pickup as a card in the wallet of the phone ([0042](decisions/0042-a-pickup-in-the-wallet.md)) | 3.2 | 5.10 |
| `POST, DELETE /orders/{number}/friend`<br>`GET /pickup/{token}, POST …/here` | A link for somebody else who picks it up, and the page behind it | 3.6, 3.46 | 5.9 |
| `POST /orders/{number}/reports` | Something is wrong. Answers “solved” or “a person looks” | 3.11, 3.12, 3.23, 3.24, 3.29, 3.30, 3.31, 3.32, 3.33, 3.13, 3.26, 3.25 | 5.23, 5.44, 5.24, 5.25, 5.35, 5.36, 5.39, 5.40, 5.41, 5.26, 5.38, 5.37 |
| `GET /batch-stops/{id}`<br>`POST /batch-stops/{id}/choice` | “Please do not drink it”: a new bag or the money. A safety stop can be read by everybody | 3.34, 3.36 | 5.42 |
| `POST /reports/{id}/second-look` | Ask us to read it again | 3.16 |  |
| `POST /orders/{number}/again` | Would you buy it again, why not, and a note | 3.14, 3.38 | 5.28, 5.29, 5.43 |
| `POST /orders/find` | Guest order by email. Same answer whether or not one exists | 3.17, 3.27, 3.28 | 8.37 |

## Me: `/v1/shop/me`

| Call | What for | Website | App |
| --- | --- | --- | --- |
| `POST /auth/* (Better Auth)` | Email code, Apple, Google, passkey, sessions | 4.1, 4.2, 4.8, 4.11, 4.10 | 1.14, 1.16, 1.17, 1.18, 1.22, 1.23, 1.15, 1.19, 1.24 |
| `GET, PATCH /me`<br>`POST /me/email, /me/email/undo` | Name, email change with a code to the new address. The old one can take it back for 7 days | 4.3 | 8.1, 8.3, 8.4, 1.20 |
| `/me/addresses, /me/cards` | Cards through Stripe only | 4.4, 4.9 | 8.12, 8.13, 8.14, 4.11, 8.15 |
| `/me/following, /me/following/{shop}/about, /me/messages-settings` | Follow, what to hear about from one roaster, and one switch per kind of message | 4.6, 4.5 | 8.7, 3.13, 8.17 |
| `GET, PUT /me/taste`, `PUT /me/taste/from-orders` | The three answers, how long each bar is, whether what they buy counts | 12.3, 12.4, 4.3 | 1.8 to 1.10, 8.8, 8.22 |
| `GET /taste-matches` | Three coffees of a taste, each from another roaster | 12.4 | 1.11 |
| `GET /me/points` | Balance and its worth, on the way, the last day, history, the rules of today | 12.1 | 8.5, 8.6 |
| `/me/threads` | Questions and answers | 11.2, 3.35 | 8.26, 8.38, 5.27 |
| `POST /me/export, DELETE /me`<br>`POST /me/sessions/end-others` | A copy of my data; delete the account; sign out everywhere else | 4.3, 4.7 | 8.23, 8.33, 8.35, 8.36, 8.21 |
| `GET /regular?variantId=` | Before anybody signs in: the rhythms, the first days, what it costs each time. It starts with `POST /checkouts` and `everyWeeks` | 12.6 | 7.3 |
| `GET /me/regular`, `GET /me/regular/{id}`<br>`PUT, DELETE …/skipped/{day}`<br>`GET …/choices`, `POST …/look`, `PUT …`<br>`PUT …/card`<br>`PUT, DELETE …/pause`, `DELETE …` | All of them, one with its next days, skip and take after all, what it can be changed to and what that costs, another card, pause, stop. `PUT` has to name the amount that stood on the button | 12.5, 3.7, 12.7 | 7.1, 7.5, 7.6, 7.7, 7.8, 7.9, 7.11 |
| `POST /me/cards` | Keeps a card without charging it | 4.4, 12.7 | 8.14 |
| `GET, POST /me/shelf`, `PATCH /me/shelf/{bag}`<br>`POST /me/brews` | App only: the coffee at home with its age, what is left and what to order next; a bag from somewhere else; cups, frozen, finished, a note; and what the timer made | | 2.1, 2.4, 2.6, 6.1 to 6.15 |
| `PUT, DELETE /me/device`<br>`GET /me/notices`, `GET, PUT /me/notices/topics` | App only: the phone that shows our notices, what we told somebody in the last 90 days, and one switch per kind | | 1.13, 2.7, 8.17 |
| `GET /me/notes` | Every coffee somebody has had, with what they think of it. Answers go to `POST /orders/{number}/again` | 12.8 | 6.16, 6.17 |
| `GET /me/invite`<br>`GET /invites/{word}`, `POST /invites/{word}/open` | Their own link and what came of it. The link of a friend, and that this browser came through it | 12.10 | 8.9, 1.4 |
| `GET /gift-days` | The next three roasts that a gift can be in (v1.2). The gift itself is a checkout with `gift` | 12.9 | 8.10, 8.11 |
| `GET, PUT /gifts/{token}` | The page of whoever gets it: who sends it, and where it goes. No price. The token is signed and stands only in the newest letter (v1.2) | 12.12 |  |
| `POST /orders/{number}/gift` | The letter to the friend once more, maybe to another email (v1.2) | 3.1 |  |

## Claiming a page: `/v1/roaster`

| Call | What for | Website | App |
| --- | --- | --- | --- |
| `GET /claims/search?q=` | Find my roastery, also one that has an owner | 6.3, 6.13, 6.24 |  |
| `POST /claims`<br>`POST /claims/{id}/code, /call, /word, /license` | Prove it is yours. The call answers with the next step from `nextClaimStep` | 6.4, 6.12, 6.16, 6.17, 6.10, 6.11 |  |
| `GET /claims/{id}` | Where the claim stands | 6.14, 6.18, 6.10 |  |
| `GET /v1/shop/prepared/{link}, POST …/no`<br>`POST /v1/auth/sign-in/button`<br>`POST /v1/me/prepared/{link}`<br>`GET /prepared, POST /prepared/lines/{line}, /page, /opening, /no` | What we typed for them. The button lets somebody new in, the first press makes it theirs. Then line by line: right, or change it, and one press that signs and opens, or keeps only the page | 6.20 |  |

## The roastery: page, coffees, roast days: `/v1/roaster/{roasteryId}`

| Call | What for | Website | App |
| --- | --- | --- | --- |
| `GET /v1/roaster/mine` | Which shops this email opens, and as what | 9.8 |  |
| `GET, PATCH /setup`<br>`GET, POST /opening` | Seven steps, the day it should open, our look. Answers with `missingToOpen` | 6.5, 6.6, 6.8, 6.9, 6.21, 7.2 |  |
| `GET, POST /agreement` | The newest version, what is different in it, its first day, the fee plan this shop is offered (`planToOffer`), and signing it. The signature keeps the plan that was on the page | 6.7 |  |
| `GET, POST /details-check` | Once a year: is this still right? The answer carries the owner’s name | 9.9 |  |
| `POST, DELETE /test-order` | The owner sees both sides once. Nothing is charged, nothing counts | 7.2, 7.22 |  |
| `GET, PATCH /page`<br>`/page/photos`<br>`POST /page-changes` | Hours at once. Name, address and phone wait in the first 7 days | 8.8, 6.19 |  |
| `GET, POST /products`<br>`PATCH, DELETE /products/{id}`<br>`POST /products/{id}/publish, /copy, /archive` | Answers with what is missing and what looks odd (`missingToPublish`, `warningsFor`) | 8.1, 8.2, 8.12, 8.11, 8.17 |  |
| `PUT /products/{id}/sizes, /roast-days, /recipes/{method}` | Each size comes back with what it leaves the owner | 8.14, 8.15 |  |
| `POST /products/{id}/photos (signed upload)` | Cut, turn, order. We say why we turn one away | 8.13 |  |
| `POST /products/change-many, with /simulate` | One change to several coffees, shown before it is saved | 8.16 |  |
| `/sets, /counter-items` | Two or three coffees for one price. Mugs that are shown only | 8.21, 8.22 |  |
| `POST /imports`<br>`PUT /imports/{id}/columns`<br>`POST /imports/{id}/finish` | Shop address, file, or a photo of the bag. Always drafts | 8.4, 8.23, 8.24, 8.5 |  |
| `GET, PATCH /store`<br>`GET /store-changes`<br>`POST /store-changes/{id}/take, /not-now` | What changed in their own store last night, whether we look every night, and small price changes we may take by ourselves | 8.20 |  |
| `PUT /ready-stock` | Bags that are already roasted | 8.3 |  |
| `/roast-days, /closures, /pickup, /machine` | Roast days, days off, hours, shipping, the roaster | 8.6, 8.18, 8.10, 8.7, 8.25 |  |
| `POST /pause, /resume` | Stop new orders for a while | 7.16 |  |
| `/qr, /customers/import` | Their short address (`roastery.link_name`, eightblocks.market/bluedoor), the QR code of it, and customers they already have | 8.9 |  |
| `POST /interest` | “Tell me when” and “I would”: how many shops ask for a thing we do not have yet (`feature_interest`) | 18.6, 8.22 |  |

## The roastery: a day: `/v1/roaster/{roasteryId}`

| Call | What for | Website | App |
| --- | --- | --- | --- |
| `GET /today` | One call for the morning screen, asked again every 15 seconds. Starts with what is late, and with the reason if new orders are paused | 7.1, 7.23 |  |
| `GET /roasts/{id}`<br>`POST /roasts/{id}/done, /undo, /move, /cancel`<br>`/extra-lines` | The roast plan. Moving a roast writes to everyone in it. The buttons in the email “Did you roast today?” (5.79) open these pages | 7.3, 7.4, 7.17, 7.5, 8.19, 7.6 |  |
| `GET /roasts/{id}/stickers, /orders/{number}/sticker` | One for each bag, with name and grind, or a single one | 7.21, 7.8 |  |
| `GET /cards` | The cards for the boxes of gifts: of one order, or of all that have not left yet (v1.2) | 7.8, 7.12 |  |
| `GET /orders`<br>`POST /orders/{number}/ready, /hand-over, /undo` | Works without a signal: taps wait in the browser and carry their own time | 7.7, 7.8, 7.10, 7.11, 7.18 |  |
| `POST /orders/{number}/cannot-make, /message` | Tell the customer, through us | 7.9, 7.14 |  |
| `POST /labels, /labels/{id}/cancel, /pickup-by-usps`<br>`GET /labels/{id}` | Shipping: print (with the weight, if the shop corrected it), cancel, let USPS collect, print again. | 7.12, 7.19, 7.20 |  |
| `GET /problems, /problems/{id}, /quality`<br>`POST /problems` | All problems, the pattern, and one from their own counter | 14.1, 7.13, 14.5, 14.6 |  |
| `POST /questions/{id}/answer` | “We mixed them up”, “it is still here”, “it was them, I remember”. 24 hours | 14.2 |  |
| `POST /orders/{number}/from-shelf` | A new bag for one that went wrong: there is a good one on the shelf, so it goes out today | 7.13 |  |
| `POST /problems/{id}/agree, /disagree` | “That is right”, or a second look by a person, with a photo | 7.13, 7.15 |  |
| `POST /batch-stops, /batch-stops/{id}/reopen`<br>`GET /batch-stops/{id}`<br>`PUT /batch-stops/{id}/steps/{step}` | Take one roast off sale, tell the people who bought it, tick off what is left to do | 14.3, 14.4 |  |
| `/team, /invites, /access-requests, /handover`<br>`POST /notice` | People, who asks to get in, selling the roastery, leaving. Notice given before a higher fee starts keeps the old one until the last order | 9.4, 9.7, 6.22, 6.15, 9.6 |  |
| `GET /customers`, `/customers/yours`<br>`GET, POST /news`, `POST /news/test`, `DELETE /news/{id}`<br>`GET /scorecard` | Who bought, with an address only for people the shop brought, and the file of those; a few words to followers, two in 30 days at most, to be taken back until they go out; four goals, counted from 20 orders on. All of it only for owners and managers | 13.1, 13.2, 13.3 |  |
| `GET /payouts, /statements/{week}` | Owner, manager and accountant | 9.1, 9.2 |  |
| `GET /export` | Everything of this shop as one file, for an owner. Put together while they wait and in their name, because our own code cannot read their numbers. Nothing of it stays with us | 18.6 |  |

## The roastery: numbers: `/v1/roaster/{roasteryId}/numbers`

| Call | What for | Website | App |
| --- | --- | --- | --- |
| `GET, PUT /start` | Beans, the shop, last week. Three pages, five minutes | 18.1, 18.2, 18.3, 18.4, 18.5, 18.10 |  |
| `GET /weeks/{monday}`<br>`POST /weeks/{monday}/send`<br>`POST /weeks/{monday}/steps/{id}` | The Monday review; a mail about it to somebody on the team who may see it; “done”, “not now” or “remind me in June” for a thing it says | 15.1, 15.12, 18.11, 15.9, 17.4 |  |
| `GET, PUT /months/{month}`<br>`POST /months/{month}/send` | A month with its two notes, as a page or a PDF, and a mail about it to the accountant | 15.2 |  |
| `GET /sales, /coffees/{id}, /eightblocks` | By place, week, hour and coffee. CSV with `Accept: text/csv` | 15.3, 15.4, 9.3 |  |
| `GET /left-per-bag` | What each bag leaves, by place, and how many pay for the shop | 15.5, 15.6 |  |
| `GET /customers`<br>`POST /customers/{id}/message` | Who comes back, who went quiet, one message. It leaves in the request itself, in the owner’s name, and the database refuses it without a yes, after a stop, and twice in 90 days | 15.7, 15.8 |  |
| `/goal, /notes, /events` | The goal, the timeline, what only the owner knows | 15.10, 15.11, 16.3 |  |
| `GET /ahead, /forecast, /seasons`<br>`/calendar-feed` | Ten weeks, how much to roast, the year | 16.1, 16.2, 16.13 |  |
| `GET /green, /green/{lotId}`<br>`POST /green/purchases, /green/counts` | How long the green lasts, what to order, what arrived | 16.4, 16.5, 16.6, 16.7, 16.8 |  |
| `GET, POST /batches`<br>`POST /batches/file` | Green in, roasted out | 16.9, 16.10 |  |
| `GET /cash`<br>`PUT /cash/balance` | Money in the bank, day by day. The try-outs run in the browser with the same code | 16.11, 16.12 |  |
| `/costs, /regular-costs, /receipts`<br>`POST /receipts/{id}/confirm` | What was paid. A receipt counts after a person says yes | 17.1, 17.2, 17.3, 17.4 |  |
| `GET /tax/sales/{period}`<br>`POST /tax/sales/{period}/filed` | The lines for the state form, and “I filed it” | 17.5, 17.6 |  |
| `/wholesale-buyers`<br>`PUT /wholesale-buyers/{id}/taxed/{period}` | Who buys wholesale, who sells it on, whose resale certificate is here and how long it counts, and what went to an office (`wholesaleForTax`) | 17.5 |  |
| `GET /tax/income`<br>`POST /tax/income/aside`<br>`GET /tax/years/{year}/folder` | Money put aside, and the folder for the accountant | 17.7, 17.8 |  |
| `/sources, /sales-totals, POST /sales-files, PUT /sales-files/{id}/columns` | Where the numbers come from: typed, or a file. A typed total can be coffee, drinks and food, or goods. “We were closed” is a typed zero | 18.6, 18.8, 18.7, 18.11, 17.5 |  |
| `POST /connections/shopify`, `POST /connections/square`, `DELETE /connections/{id}`<br>`POST /v1/me/connections/square`<br>`POST /bank/window`, `GET, POST /bank`<br>`PUT /bank/payments/{id}` | Shopify, Square and the bank by themselves: the key of a store, the page of Square and the way back from there, the window of the bank, and what a payment was for | 18.6, 18.13, 17.9 |  |
| `POST /own-customers/known`<br>`POST /own-customers/forget` | A customer of the shop's own store asks what it knows about them, or wants to be forgotten | 15.7 |  |
| `GET, PUT /places/{place}/rates`<br>`PUT /drinks` | What a sale costs at their own register and website (card fee, box, postage). What milk, cups and pastries take of each dollar | 18.6, 18.12 |  |
| `/coffee-not-sold` | Bags nobody paid for: tastings, gifts, burnt, too old | 18.8, 18.11 |  |
| `/alerts`<br>`POST, DELETE /support-access` | What to tell whom; letting us look for a day | 18.9, 9.4, 18.6 |  |

## Between the customer and the counter: `/v1/shop` (App 1.1)

“C.” are the drawings of the customer app for version 1.1.

| Call | What for | Website | App |
| --- | --- | --- | --- |
| `GET, POST /orders/{number}/here` | “I am here”, what the shop knows of it, “Nobody finds it”, “I am not there yet” | 3.2 | C.2 to C.6, C.11, C.12 |
| `POST, DELETE /orders/{number}/have-it` | “I have my coffee”, also when nobody has pressed “Hand over” | 3.2 | C.5, C.6 |
| `PUT /orders/{number}/counter-name` | The name in letters that the counter can read | | C.13 |
| `GET /lock-screen`, `PUT /orders/{number}/lock-screen`<br>`PUT /lock-screen/address`, `POST /lock-screen/taps` | The order on the lock screen: which one, “I am coming today”, the address that an iPhone gives a card, and a tap on it while the app is closed. The last two carry a signed key in the place of a sign-in | | C.1, C.7, 9.4 to 9.6 |
| `PUT /checkouts/{id}/phone` | A guest’s phone hears of this order, too | | 1.13 |
| `POST /me/its-me/{id}` | “Is it you, at the counter?” Yes or no, from their own phone | | Roasters 8.15 |

**Raw addresses for iPhones.** A card in Apple Wallet asks for news by itself, at addresses that Apple has laid down: `/v1/wallet/v1/…` (`apps/api/src/routes/wallet.ts`). They are in no contract, because no program of ours calls them. The website passes them on like every other call under `/v1`.

## The app for roasteries: `/v1/roaster/{roasteryId}` and beside it

It uses the calls above, and these. The numbers are those of its own design (`apps/e2e/lists/roaster-screens.ts`).

| Call | What for | App for roasteries |
| --- | --- | --- |
| `POST /pulse` | Asked every ten to twenty seconds while the app is open: is something new, who is at the counter, is this device still welcome. Everything else is only asked again when the answer says so | All |
| `POST /here/{id}` | “I am coming”: ends the ring on every device | 12.5, 9.3, 2.14 |
| `POST /taps` | What was tapped without a signal, the oldest first, each with its own time and number | 10.1, 10.2 |
| `POST /shown-code`, `/bags/hand-over`, `/ready/undo`<br>`/orders/{number}/hide-name, /off-shelf` | A code or four numbers, several bags at once, a wrong tap, an insult in the place of a name, a bag that is nobody’s anymore | 3.3 to 3.7, 3.18, 3.19 |
| `POST /new-time`, `/ask-later`, `/roasts/{id}/early`<br>`GET, PUT, DELETE /other-days/{day}`, `PUT /off-today` | Ready later than promised, “ask me tonight”, a day early, other hours on one day, quiet until tomorrow | 2.4, 2.9, 2.12, 8.7, 8.16 |
| `PUT /packed, /roast-order, /shelf-count, /printer`<br>`PATCH /habits` | What every device of the shop has to know: which bag is packed, in which order they roast, what lies on the shelf, what is in the printer, when the mail comes | 2.9, 4.1, 4.8, 4.9, 3.10, 5.11 |
| `PUT, DELETE /roasts/{id}/batches`<br>`GET, PUT /numbers/batches/{id}` | A batch is weighed, before and after | 4.2, 4.4, 4.5, 4.14, 4.17, 4.20 |
| `PUT, DELETE /coffees/{id}/without`<br>`GET, POST /green/here` | None of it in the next roast. A sack has come, without its price | 5.2, 5.3, 5.12 |
| `POST /v1/roaster-devices, /v1/roaster-devices/{id}`<br>`GET, POST /devices`, `PATCH, DELETE /devices/{id}`, `POST …/ring`<br>`PATCH /device` | A tablet that belongs to the shop: it shows a code, somebody who leads the shop lets it in, it rings once, it can be thrown out from anywhere | 12.1 to 12.4, 8.10, 8.14, 1.7 |
| `GET /device/people`<br>`POST, GET, DELETE /device/its-me`, `POST …/email, …/code` | Ten minutes as oneself on a tablet of the shop | 12.17, 8.15 |
| `PUT, DELETE /v1/roaster-phone`<br>`GET, PATCH /phone-alerts`, `PUT /v1/roaster-vacation` | Which phone hears what, and nothing while on vacation | 1.6, 8.7, 8.8 |
| `GET /notes`, `/numbers/so-far`, `/code` | What happened in two weeks, the week so far, the QR code of the shop | 2.8, 6.1, 8.12 |
| `POST /web-link`, `/send-to-me` | A page of the website inside the app, signed in once and for a minute. From a tablet of the shop it goes to one’s own phone instead | 8.9 |

## You: `/v1/admin`

| Call | What for | Website | App |
| --- | --- | --- | --- |
| `GET /overview` | What needs you today | 10.1 |  |
| `GET /mistakes, POST /mistakes/{id}/fixed` | What our own programs could not do in 30 days: where, what they said, how often, and the word to look for in the log | 10.30 |  |
| `GET /how-it-goes` | Whether Eight Blocks works: orders and new people of eight weeks, and five shares with the marks where good begins and where a warning does. Of all cities or of one | 10.29 |  |
| `/orders, /customers, /threads` | Find, answer, refund | 10.2, 10.3, 10.4, 10.20, 10.21 |  |
| `POST /customers/{id}/points, /join, /sign-out, /export, /delete, /stop, /resume` | One account: points by hand, two accounts into one, sign out everywhere, the data or its end, a stop. Each asks why, and the log keeps it | 10.20 |  |
| `/reports, /disputes` | Decide, or send the proof | 10.5, 10.6 |  |
| `/quality, /batch-stops, /carrier-claims, /answers`<br>`PUT, DELETE /quality/excused/{city}/{day}` | The whole picture with the scorecard of each shop, a dangerous batch, lost boxes, ready answers. A day that is in no scorecard: a storm, or our own servers were down | 10.24, 10.25, 10.27, 10.26 |  |
| `POST /prepared, GET, PUT /prepared/{shop}`<br>`POST /prepared/{shop}/send, /forget` | Type a shop in for its owner, who checks and signs. The typing itself goes through the owner’s own calls, those with `weType` in their contract | 10.23 |  |
| `/roasteries, /listings, /claims`<br>`POST /roasteries/{id}/opening/answer, /hold, /release, /notice` | Say yes or what to change, plan, our own pause, and the 30 days’ notice when we stop working with a shop | 10.7, 10.8, 10.9, 10.10 |  |
| `/listing-activity`<br>`POST /listings/{id}/contacts` | Who to call next (most asked for first, then most viewed), and when we last wrote, called or came by | 10.11, 10.12 |  |
| `GET /fees, GET /fees/try`<br>`POST /fee-plans, PUT, DELETE /fee-plans/{family}, POST /fee-plans/{family}/take-back` | Every plan with what is coming, and one order as a shop would sell it on a day. Other rates are the next version with a first day: a higher one writes to the shops first, and starts 30 days later at the earliest (`firstDayOf`) | 10.13 |  |
| `POST /agreements/text, POST /agreements, POST /agreements/{version}/take-back` | The full text as a PDF, then the version with what is different and its first day | 10.13 |  |
| `GET, PUT /discount, POST /discount/stop` | The first-order discount: what counts now, what comes, and what it cost in 30 days | 10.14 |  |
| `GET, PUT /points, POST /points/stay` | What points bring, what they are worth and when they end: now, what comes, 30 days of numbers, and what is out there | 10.14 |  |
| `GET /money, POST /money/days/{day}/settle, GET /ledger` | What we hold, what goes out, what is ours, every entry of the books, a day on which the payment company says something else, and one month for the accountant | 10.15 |  |
| `GET, POST /cities, PUT /cities/{slug}, PUT /cities/{slug}/rules/{rule}, POST /cities/{slug}/open` | Cities with the rules of each (the number columns of `market`), and what a planned one still lacks | 10.16 |  |
| `POST /tax-towns, POST /mail-holidays, DELETE /mail-holidays/{day}` | A town looked up at its state: the same rates, or others from a day on. Days without mail | 10.16 |  |
| `POST /terms, POST /terms/take-back` | The letter to everybody with an account, 30 days before our terms change | 10.13 |  |
| `GET, POST /staff, PUT, DELETE /staff/{email}, POST /staff/{email}/forget-passkey, GET /log` | Our own people, and who changed what | 10.17 |  |
| `GET /switches, PUT /switches/{key}, PUT /banner, PUT /oldest-app` | What is off on a bad day, by whom and why, one line on every page, and the oldest app that may order | 10.22 |  |

## Businesses: `/v1/wholesale` (version 1.2)

What a café or an office does (`WHOLESALE.md`). Everybody who orders for a business may call all of it; for a stranger there is no such business.

| Call | What for | Website |
| --- | --- | --- |
| `GET /start` | Before an account: a good start for so many people, from which price, and what the state calls the resale certificate | 13.9 |
| `GET, POST /companies` | The businesses somebody orders for, and a new one | 13.8, 13.9 |
| `GET, PUT /{company}, POST /{company}/certificate`<br>`POST, DELETE /{company}/people` | Name, address, at the door, grind, the certificate, who else may order | 13.22 |
| `GET, POST /invitations/{token}` | The link in the email of a roaster or a colleague. `into`: it is the business they order for already | 13.23 |
| `GET /{company}/roasters, POST /{company}/samples` | Roasters nearby with prices, how the bags get there, one free sample | 13.10 |
| `GET /{company}/sheet, POST /{company}/price, POST /{company}/orders` | The order sheet, what it costs with tax, and the button with that amount | 13.11 |
| `GET, PUT, DELETE /{company}/orders/{number}` | One order: look, other bags, call it off or skip it | 13.20 |
| `GET, POST /{company}/event` | What we suggest for so many guests on a day, and asking the roaster | 13.13 |
| `GET, POST /{company}/regular, PUT, POST /{company}/regular/{id}` | The same bags again and again: begin, change, pause, go on, stop | 13.12, 13.24 |
| `GET /{company}/invoices, GET /{company}/invoices/{number}`<br>`POST …/pay, POST …/sent` | Invoices. Ours is paid here, by card or bank transfer. One of a roaster: “I sent it” | 13.14, 13.21 |

And what the roaster does with it, `/v1/roaster/{shop}/wholesale`:

| Call | What for | Website |
| --- | --- | --- |
| `GET, PUT /` | Its accounts and who waits for an answer. How it supplies businesses, and the yes to what we take | 13.4, 13.15 |
| `GET, PUT /prices, POST /coffees, DELETE /coffees/{id}` | Price list, prices of one account, a blend for one account | 13.5 |
| `POST /accounts, GET, PUT /accounts/{id}`<br>`POST …/answer, …/state, …/orders` | An account it brings along, one account, yes or no, closed or open again, an order that came by phone | 13.16, 13.17 |
| `GET /week, GET /orders/{number}`<br>`POST …/answer, …/call-off, …/take-off` | What goes to businesses, day by day. Yes to an event or a sample, “We cannot make it”, money off | 13.6, 13.18 |
| `POST /out, POST /orders/{number}/not-out` | “It went out”, and back within ten minutes | 7.1, 7.3, 13.18 |
| `GET /invoices, GET, POST /invoices/{number}` | Its invoices and its part of ours. A reminder, “It arrived”, “It did not arrive” | 13.7, 13.19 |

`GET /v1/admin/businesses` is what one of us sees: who has not paid, and whom to call (10.28).
