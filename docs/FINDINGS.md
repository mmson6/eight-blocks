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
