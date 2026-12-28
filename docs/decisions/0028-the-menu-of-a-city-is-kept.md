# 0028 The menu of a city is kept for ten seconds

December 2026. Accepted.

**What.** Nearly every public call needs what all shops of a city sell now: the first page, the lists, the search, “other coffees” on the page of one. Each API reads that once and keeps it for ten seconds (`packages/adapters/src/postgres/city-menu.ts`, `KEEP_MENU_SECONDS`). If a roast closes earlier, it is kept only until then.

**Why.** Before, each call read it anew and worked it out anew, so every shop that joined made every call slower. Measured with one API and its database on two small cores: 103 calls a second with 3 open shops, 24 with 50, 12 with 103, 4 with 303. Now it is 147 with 100 and 73 with 300. The mobile app makes this urgent: a notice at 8:00 am brings a thousand people at once.

**What is never old.** The page of a coffee reads that coffee, the page of a shop reads that shop, and the bag and the checkout read what is in them. So an owner who has just changed a price sees it on their page, and nobody pays or orders by an old one. Only the lists can be ten seconds behind.

**We also looked at**

- *Throwing the menu away whenever a shop changes something.* Then a list would never be old. But each API keeps its own menu, so they would have to tell each other, through the database or a fourth program. Ten seconds are not worth that.
- *The cache of the website* (Cache Components of Next). It would help the website and not the app.
- *One query that lists and counts.* The rules about what can be bought (`canBeBought`, `nextRoastOf`, `inOrder`) would stand a second time in SQL.

**What follows.** The menu is the same for everybody, so nothing about a person may ever be put into it. A test that changes a price and looks at a list at once has it switched off (`fakeOutside`), and `city-menu.test.ts` switches it on. `pnpm --filter @eightblocks/stage measure 100` measures it again.
