# 0036 The tests of the app run in a browser

December 2026. Part of the mobile app that Mike accepted on December 28.

**What.** React Native can also draw for a browser. We use that for one thing: to test. `pnpm --filter @eightblocks/mobile browser` makes such a version, and Playwright walks through every situation in it, once as an iPhone and once as an Android phone (`apps/e2e/app`). It asks the real API with the same pretend companies as the tests of the website, and each test can move the clock.

At every screen that a test says it has seen, two more things are looked at: whether everything fits, and whether somebody with a screen reader would find a barrier (axe, WCAG 2.2 AA). A list of all drawn screens (`lists/screens.ts`) fails a full run that has not seen one of them.

What a browser cannot show stands in two other places: a short list for a hand and a real phone (`MOBILE.md`, part 7), and flows for a simulator (`apps/mobile/flows`). The words in those flows are played in the browser, too (`app/flows.spec.ts`), so they stay true when a page changes.

**Why.** Simulators are slow: half an hour on a Mac of GitHub costs about $2, and a handful of flows fits into it. The run in the browser takes a quarter of an hour for almost ninety tests in both looks and costs cents. On its first day it found a card sheet that opened twice, an amount that was the old one, words that did not fit, and signs without a name.

**We also looked at**

- *Tests of single components in Node.* They would say that a button calls a function. They would not say that somebody can buy a coffee.
- *Only simulators.* See above. And the workspace in which this was built has none.
- *Putting the browser version on the internet as the website for phones.* No: the website is quicker there, is found by Google, and works without scripts.

**What follows.** Each file of `src/platform` needs its stand-in for a browser. What looks right there can still be wrong on a phone: letters are a little wider or narrower, a sheet has another height, a keyboard covers a field. So nothing replaces the list for a hand.

**Added the same day: the code of the phone, too.** Each file of `src/platform` exists twice, and the browser only ever ran the second one. The first ones, the tabs and the sheets had been read by the compiler and by nobody else. Now `pnpm --filter @eightblocks/mobile phone` runs them, in the version for an iPhone and in the one for Android, against the same pretend world. It opens every page, presses every button on it, and fails when anything complains. What Swift and Kotlin would do is played (`test/phone/parts.ts`), with the tools that Expo makes for this. They only exist for Jest, so Jest is here for this one test, and Vitest for all others.

It says nothing about how a page looks or whether an order is right. That is the work of the browser.
