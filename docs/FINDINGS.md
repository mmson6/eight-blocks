# Findings

What reviews have found and nobody has repaired yet. `pnpm sound` counts both lists. One line each: what happens, for whom, and the file.

## Important

Nothing goes to a customer while something stands here.

## Nits

At most 30. They are repaired once a month, or when somebody works on the same file anyway. A new one takes the place of the least useful.

- On the last of the seven days on which a shop keeps a bag that nobody came for, its page says “until today”, and the server takes “By mail instead” only until the hour at which the seven days had begun (`withinDays` in `transitions.ts`)
- Somebody begins anew while the bank still works on their first payment, and that one goes through after all: the $3.00 and the points are used twice (`closeOne` in `packages/core/src/use-cases/close-checkout.ts`)
- A change is announced and taken back in the same night: a phone has shown the notice already, and nobody says there that it does not come (`hadLetter` asks for emails only)
- `pnpm said` masks the last digits of a card and codes of four signs, so a wrong one does not show. And about 7 of 4,700 looks differ between two runs of the same code: what has the same minute stands in any order, and a slow machine can look before the page is there (`scripts/said.mjs`, `apps/e2e/src/said.ts`)
- The first page of the website says “Roasted” with a day that is still to come about a gift that waits for an address (`apps/web/app/page.tsx`)
- The giver of a gift reads “do not drink it” on the first page and in the bar of the app, and “tell Min” in the list (`app/page.tsx`, `live-words.ts`)
- A bag that nobody came for: the page of the shop says “you are paid”, and below it “Probably with the payout on …” (`apps/web/src/work/order.tsx`)
- When we are late with a report, its page still says “Until” with an hour that is over (`SomebodyReadsIt`, `WeRead`). `talkNow` says `isLate` for a conversation, and `reportNow` does not yet
- “Change several” promises “On sale” for a set whose coffee is gone. After the change it is still “Sold out until … is back” (`apps/api/src/routes/shelf.ts`)
- A tablet that stays open without a signal keeps “Orders are open” until the next answer or tap (`apps/roasters/src/roast/day.ts` works it out anew only then)
- The label of a second try after a closed door is booked on the order, and the list of problems does not count it as a cost of the shop (`costsOf` in `packages/adapters/src/postgres/read/work-problems.ts`)
- The page of a bad batch leaves out the bags for the shop’s own website as long as nobody has pressed “All roasted” for that roast. A roast that is only planned must never come first there (`packages/adapters/src/postgres/read/work-batch.ts`)
- “It turned up” after a no and a second look: our page says “Answered, nothing given” where one of us had said no (`Decided` in `apps/web/src/ours/problem.tsx`)
- Another bag that went out by mail, got lost, and whose money went back: the shop reads that it costs the label, and not the bag as well (`gotNewBag` asks whether it arrived, `packages/adapters/src/postgres/report-now.ts`)
- A guest types the address of another customer of the same shop and corrects it: the right address gets that other person's link to the shop along, for good (`changeEmail` in `packages/adapters/src/postgres/stores/guests.ts`)
- Somebody takes the change of their email back: the guest orders of the other address stay in the account (`account_is_a_customer`)
- One of two coffees is stopped while USPS still makes the label: neither page asks again, the label does not print by itself, and the app says “1 label is ready” (`labelNow`, `apps/roasters/src/orders/ship.tsx`, `apps/web/src/work/labels.tsx`)
- “All roasted” is said the evening before: a café reads “Roasted Fri, Apr 23” on Thursday, and its roaster no longer reads until when it can change the order (`businessOrderNow`)
- A shop is away without a date, and the card of a regular order has failed: the page says only “If they are back by then”, and not that another card would help (`regular-now.ts`)
- A shop has left at midnight, and until the job of the early morning its page still says “Stay after all”, which the server refuses (`leave-form.tsx` asks `hasEnded`, `makeStay` asks `hasLeft`)
- The dates of a plan that we change again: the owner can read that the first change “does not” come although the fees do change on that day for another reason, does not hear that the end of a running trial moved to a later day, and gets a letter twice when Early partner begins the day after a trial, or when we save a plan “from today” twice (`feesStay` in `packages/backend/src/mail/news-mails.ts`)
- A tablet that had no signal takes “All roasted” back late: what somebody else had said in the ten minutes before goes with it (`makeUndoRoasted` in `packages/core/src/use-cases/orders/shop.ts`)
- Two answers of ours within the minute before the first email has left: only the second one is emailed, and the page shows both (`talkMail` in `packages/backend/src/mail/problem-mails.ts`)
- Credits of a café: one cent can stay open when two invoices share one, and no card takes that. One from the year with 10% that is larger than the next invoice with 5% leaves the roaster a few dollars short. The letter about two credits names one (`packages/core/src/use-cases/wholesale/`)
- A café pauses its weekly order while our invoice is late: when the pause ends, the day from which it wanted to begin again is forgotten (`notBefore` in `plan-regular.ts`)
- Somebody from the team bought the roastery: until we have compared the license, the website takes them to the last page of claiming, where they cannot send it (`pageOfClaim` in `apps/web/src/server/claim.ts`)
- A new sales tax whose day was typed wrong: when its town had none before, its orders have none until the right day. And a shop that has told its register the first day already hears of the right one only three weeks before it (`packages/core/src/use-cases/ours/cities.ts`, `taxRate` in `find-steps.ts`)
- We take our notice to a shop back while its orders are on hold: the letter says “Orders go on as before” (`packages/emails/src/joining.ts`)
- After a stop by hand, “Payouts stay off until every day is” is not the whole truth: they wait for whoever stopped them (`apps/web/src/ours/money/differ.tsx`)
- “In the next roast” for a coffee that only a café gets says “0 customers get a new date” (`apps/web/src/work/roasted.tsx`)
