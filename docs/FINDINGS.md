# Findings

What reviews have found and nobody has repaired yet. `pnpm sound` counts both lists. One line each: what happens, for whom, and the file.

## Important

Nothing goes to a customer while something stands here. All four were shown on a running server on December 31. They are of the kind that the overhaul takes away, so they are repaired there (`OVERHAUL.md`, step 4).

- Somebody feels ill, and that stops a roast for everybody. Until one of us has written to the others, their list and the first page of the app say “Ready for pickup”, and the page of the order says “This bag stays in the shop” (`pillOf`, `cardOfOrder`)
- In the same hours the list says “Please do not drink it” about a box on its way, and the page of the order says “Arrives Friday” without that warning (`starOf`, on the website and in the app)
- The widget says “Arrives Friday” about that box, also after everybody was warned (`orderAt` in `apps/mobile/src/out/turns.ts`)
- A customer stood at a closed door and has the bag mailed, and the shop pays the postage. A letter to the shop that leaves after the customer has answered says “It costs you nothing.” (`shopProblem` in `packages/emails/src/problems.ts`)

## Nits

At most 30. They are repaired once a month, or when somebody works on the same file anyway. A new one takes the place of the least useful.

- Somebody begins anew while the bank still works on their first payment, and that one goes through after all: the $3.00 and the points are used twice (`closeOne` in `packages/core/src/use-cases/close-checkout.ts`)
- A change is announced and taken back in the same night: a phone has shown the notice already, and nobody says there that it does not come (`hadLetter` asks for emails only)
- `pnpm said` masks the last digits of a card and codes of four signs, so a wrong one does not show (`plain` in `scripts/said.mjs`)
