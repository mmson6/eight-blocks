# Tools of the overhaul

This folder goes with its last step (`docs/OVERHAUL.md`).

- `made-up.ts` makes orders, shops and everything else in any mixture that the contract allows. The same number makes the same thing again.
- `side-by-side.test.ts` asks the code of before and the code of now the same about 200,000 of them, and shows each answer that differs. "Before" is the second folder of `pnpm said`. Run it with `pnpm --filter @eightblocks/web exec vitest run --root ../../overhaul`.
