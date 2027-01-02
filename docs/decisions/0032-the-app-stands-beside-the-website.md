# 0032 The app stands beside the website

December 2026. Accepted by Mike on December 28 with the plan for the mobile app.

**What.** One app for iPhone and Android, written once in React Native with Expo, in `apps/mobile`. It lives in this repository and is a thing of its own: its own folder, its own packages, its own version, its own builds and its own way out to people. It imports nothing of the website, of `packages/ui`, of the API or of the adapters, and `scripts/check-boundaries.mjs` stops a commit that does. What it shares with the website stands in `packages/`:

| Shared | What it is |
| --- | --- |
| `packages/contracts` | What a call takes and answers. The app loads the light list ([0029](0029-a-light-list-of-calls.md)) |
| `packages/words` | How we write a date, an amount, a taste, a policy |
| `packages/core/live` | The one rule both show while somebody types: is the shop open, how long is this coffee good |

**Why one app for both phones.** One person builds this. Two apps in Swift and in Kotlin would be every screen, every fault and every change twice. Under the hood React Native draws with the parts of each phone: the tabs, the sheets, the switches, the menus and the map are Apple's and Google's own. The look differs where the two differ (`byOs`), and no screen asks for it anywhere else.

**Why in this repository.** A change of a call has three sides: the server, the website and the app. In one repository they change in one commit, and a type error shows a side that was forgotten. In two, the app would learn it from people whose order does not go through. The app that somebody has on their phone is months old, so a call only ever gets more fields (`pnpm api:check`).

**We also looked at**

- *Swift and Kotlin.* The best an app can feel, for about twice the work, for good. Shopify [went back to them](https://shopify.engineering/back-to-native) in September 2026, with people enough for both phones. One person has not. What only Swift can do (a widget, the order on the lock screen) is a small part in Swift inside of this app, and comes with version 1.1.
- *Flutter.* It paints every button itself and only looks like a phone. Dart is a language that nothing else here speaks, so contracts and words would exist twice.
- *The website in a frame.* Apple refuses apps that are only a website (Guideline 4.2), and at a counter in a basement it shows nothing.

**What follows.** What stands in `packages/` has to run on a phone, too: no `node:` there, nothing that needs a browser. The version in a browser (`pnpm --filter @eightblocks/mobile browser`) is for tests and pictures only and is never put on the internet: parts that only a phone has have a stand-in there (`*.web.tsx`).
