# 0029 A browser and a phone get a light list of calls

December 2026. Accepted.

**What.** A call is still described once, with everything that goes in and comes out ([0002](0002-one-description-for-each-call.md)). Whoever only calls needs three words of it: name, method, address. `pnpm openapi` writes them into `packages/contracts/src/light.ts`, and `exports` in its `package.json` gives that file to every browser and to the mobile app in place of `index.ts`. No import changes, and the types still come from the full description.

**Why.** The website had said “it takes types” and in fact sent the checks of all 524 calls and Zod to every visitor: 91 of 311 KB of scripts. In the engine of the phones they take a tenth of a second at every start on a fast computer, and several times that on a phone. The light list takes 0.2 ms.

**We also looked at**

- *Another import for everybody who only calls* (`@eightblocks/contracts/calls`). 400 files change, and the next one forgets it.
- *A part of the compiler that cuts the checks out.* Two of them, for Turbopack and for Metro, and nobody sees what is left.
- *An address list by hand, and the descriptions built on it.* Then a call stands in two places.

**What follows.** This file is generated, the first of that kind that runs. CI writes it again and compares, like `openapi.json`. A browser that asks for a check (`SomeSchema.parse`) gets an error when the website is built, not when somebody opens it. A list of words, such as the ways to brew, still says whether a word is in it (`parse`, `safeParse`). Whatever else a page asks of one, `light.test.ts` finds. The server of the website still has the full description, and so do all tests.
