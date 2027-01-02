# 0034 A page never lies over a sheet

December 2026. Part of the mobile app that Mike accepted on December 28.

**What.** The app has two kinds of places. A *page* lies over the tabs and has an address. A *sheet* comes up from below for one small thing: the bag, a size, a yes. Sheets are the phone's own (`formSheet`), and they stand in one list, `src/sheets.ts`. Three rules hold, and one file keeps them, `src/kit/go.ts`:

1. Whoever goes from a sheet to a page closes the sheet first. The page below it is then the one that “Back” leads to.
2. A sheet may open another sheet. Before a page opens, all of them close.
3. What has to be chosen inside a sheet unfolds in place. A menu of ours would lie below it, because a phone draws its sheets over everything that an app draws.

No file calls the router with an address by itself, and a test looks (`src/paths.test.ts`, `src/sheets.test.ts`).

**Why.** On an iPhone a page that opens while a sheet is up comes *behind* the sheet, and nobody sees that anything happened. And “Back” from a page should lead to a page, never to a sheet that somebody had left behind.

**We also looked at**

- *Our own sheets, drawn in JavaScript.* They could lie wherever we like. But they would not feel like those of the phone: the height that follows the finger, the edge that a screen reader knows, the glass of iOS 26.
- *Everything as pages.* Simpler, and it loses what the drawings are about: the bag comes up over whatever somebody looks at, and goes down again.

**What follows.** A new sheet is one line in `src/sheets.ts` and one file in `app/`. In the browser version and on a tablet with Android sheets are drawn by us (`packages/phone/kit/sheet-over.tsx`), so rule 3 is seen there, and rule 1 only on a phone. The sheet of Android itself goes from the left edge of a tablet to the right one, which nobody can read.
