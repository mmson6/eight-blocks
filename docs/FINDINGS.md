# Findings

What reviews have found and nobody has repaired yet. `pnpm sound` counts both lists. One line each: what happens, for whom, and the file.

## Important

Nothing goes to a customer while something stands here.

## Nits

At most 30. They are repaired once a month, or when somebody works on the same file anyway. A new one takes the place of the least useful.

- On the last of the seven days on which a shop keeps a bag that nobody came for, its page says “until today”, and the server takes “By mail instead” only until the hour at which the seven days had begun (`withinDays` in `transitions.ts`)
- If the clock of a phone is a minute behind, “Handed over” can stand above “Ready” in the story of an order (`shopHistory`)
- The coffees of an order have no order of their own, so two pages can name them the other way round (`order_item` has no position)
- Somebody begins anew while the bank still works on their first payment, and that one goes through after all: the $3.00 and the points are used twice (`closeOne` in `packages/core/src/use-cases/close-checkout.ts`)
- A change is announced and taken back in the same night: a phone has shown the notice already, and nobody says there that it does not come (`hadLetter` asks for emails only)
- `pnpm said` masks the last digits of a card and codes of four signs, so a wrong one does not show (`plain` in `scripts/said.mjs`)
- The first page of the website says “Roasted” with a day that is still to come about a gift that waits for an address (`apps/web/app/page.tsx`)
- The giver of a gift reads “do not drink it” on the first page and in the bar of the app, and “tell Min” in the list (`app/page.tsx`, `live-words.ts`)
- A bag that nobody came for: the page of the shop says “you are paid”, and below it “Probably with the payout on …” (`apps/web/src/work/order.tsx`)
- When we are late with a report, its page still says “Until” with an hour that is over (`SomebodyReadsIt`, `WeRead`). `talkNow` says `isLate` for a conversation, and `reportNow` does not yet
- The busy month, two things that need several presses in the same moment: “swap” as an answer ends with an error (`orders_new_bag_is_free`, seed 418, round 23), and “at the counter” is refused because of its `itemId` (seed 415, round 26)
- Our page of a shop: `held` says once more what `state` says, and only who and when is new in it (`getOurShop`)
- “Change several” promises “On sale” for a set whose coffee is gone. After the change it is still “Sold out until … is back” (`apps/api/src/routes/shelf.ts`)
- A tablet that stays open without a signal keeps “Orders are open” until the next answer or tap (`apps/roasters/src/roast/day.ts` works it out anew only then)
- `next.on` and `after` stand beside the state of a coffee, which has `next` already. With `after` in it, too, `STEPS`, `WAYS` and `coffeeAfter` would read only the state
- The label of a second try after a closed door is booked on the order, and the list of problems does not count it as a cost of the shop (`costsOf` in `packages/adapters/src/postgres/read/work-problems.ts`)
- “The money still waits” stands in two screens as a list of situations (`problem-forms.tsx` of the website, `payment.tsx` of the app). It wants a helper beside `refundNow`
- “It turned up” after a no and a second look: our page says “Answered, nothing given” where one of us had said no (`Decided` in `apps/web/src/ours/problem.tsx`)
- Nothing writes `waits_for_customer` anymore (`busy.test.ts`, the check in the database)
- Another bag that went out by mail, got lost, and whose money went back: the shop reads that it costs the label, and not the bag as well (`gotNewBag` asks whether it arrived, `packages/adapters/src/postgres/report-now.ts`)
- A guest types the address of another customer of the same shop and corrects it: the right address gets that other person's link to the shop along, for good (`changeEmail` in `packages/adapters/src/postgres/stores/guests.ts`)
- Somebody takes the change of their email back: the guest orders of the other address stay in the account (`account_is_a_customer`)
- One of two coffees is stopped while USPS still makes the label: neither page asks again, the label does not print by itself, and the app says “1 label is ready” (`labelNow`, `apps/roasters/src/orders/ship.tsx`, `apps/web/src/work/labels.tsx`)
- “All roasted” is said the evening before: a café reads “Roasted Fri, Apr 23” on Thursday, and its roaster no longer reads until when it can change the order (`businessOrderNow`)
- A test label that is two days old asks “USPS has not seen it. Did it leave?” (`apps/web/src/work/labels.tsx`). Before, it said that no carrier takes it
- A shop is away without a date, and the card of a regular order has failed: the page says only “If they are back by then”, and not that another card would help (`regular-now.ts`)
- `stopsOrders`, `byNeed` and `stoppedIn` work out once more what the state of an invoice and of an order says (`packages/core/src/wholesale/bill.ts`, `use-cases/wholesale/sheet.ts`, `stopped.ts`)
- A shop has left at midnight, and until the job of the early morning its page still says “Stay after all”, which the server refuses (`leave-form.tsx` asks `hasEnded`, `makeStay` asks `hasLeft`)
