# The mobile app

For whoever works on the app or puts it into the stores. What Mike has to do for it, in order and with prices, stands in [`NEEDS_MIKE.md`](NEEDS_MIKE.md), part 11. The words for the stores and the answers for their forms: [`STORES.md`](STORES.md).

One app for iPhone and Android, in `apps/mobile`, written in React Native with Expo. It lives beside the website and imports nothing of it ([0032](decisions/0032-the-app-stands-beside-the-website.md)). It asks the same calls, with the same accounts and the same checkout ([0031](decisions/0031-the-app-signs-in-and-pays.md)).

**Where it stands, December 28, 2026.** Every screen of version 1.0 is there, and a test walks through each of them in a browser that looks like a phone. It has never run on a real phone: this needs Apple's tools on a Mac or Expo's machines. What that leaves open is part 7.

## 1. Look at it

```sh
pnpm demo:app      # makes the version for a browser, then starts the whole product with it
```

Then `http://localhost:3100/phones` shows both phones beside each other. The desk (`http://localhost:3000/test/demo`) makes you somebody and moves the clock. The second address that it prints opens on a real phone in the same Wi-Fi, in its browser: sign in there with an email, and the desk shows the code.

This version is only for tests, pictures and the demo. Whatever only a phone has is played by a stand-in there: the card sheet, the camera, the notices, Face ID (`packages/phone/platform/*.web.ts`). It is never put on the internet.

Behind the `?`: `os=ios` or `os=android`, `look=dark`, `text=1.6` for large letters, `phone=1` for the room that a phone keeps for its clock, `notices=yes` or `no`.

## 2. Work on it

| Where | What |
| --- | --- |
| `app/` | One line for each address. Expo makes the addresses from the names of the files |
| `src/paths.ts` | Every address, by name. Nobody writes one by hand |
| `src/<place>/` | The screens, by place: `today`, `shop`, `roaster`, `bag`, `checkout`, `orders`, `problems`, `shelf`, `brew`, `regular`, `gift`, `you`, `help`, `signin`, `start` |
| `src/me/` | Who somebody is, their area, the live order, notices, the lock |
| `src/platform/` | What only this app needs of a phone: the card sheet, the calendar, the brew timer |
| `modules/label-reader/` | Our own small part in Swift and Kotlin: it reads a label on the phone |

What both apps have in common lies beside them, in `packages/phone`:

| Where | What |
| --- | --- |
| `kit/` | The pieces of which screens are made. `Page` and `Sheet` around everything, `T` for every word, `Button`, `Row`, `Field` |
| `look/` | Colors, letters, and which of the two phones it is |
| `api/` | `useAsk` reads, `usePress` changes. Nothing else talks to the server |
| `platform/` | One file for each thing that only a phone has. No screen asks a native package directly |

**What is different here from the website**

- `byOs(iphone, android)` is the only way in which a screen differs between the two. The file `packages/phone/look/os.ts` decides which it is.
- A page never lies over a sheet. So nobody calls the router: `useGo()` closes the sheet first. The sheets stand in one list, `src/sheets.ts` ([0034](decisions/0034-a-page-never-lies-over-a-sheet.md)).
- What the server said is kept on the phone (`useAsk(…, { keep: true })`), so an order, its code and the shelf open without a signal, with a line that says from when it is.
- What a screen reader says is what stands there. A label of our own is only for a sign without words.
- The clock of a phone can be wrong, and somebody can travel. Days, prices and “until 3:00 pm” come from the server.

A change of a call has to work for an app that is months old: `pnpm api:check` stops one that does not.

After a dependency has changed: `pnpm --filter @eightblocks/mobile licenses` writes the list behind “Open-source parts”. After the logo has changed: `… pictures`.

## 3. The tests

| | What it finds |
| --- | --- |
| `pnpm --filter @eightblocks/mobile test` | Rules of the app without a screen: words, addresses, links, colors and their contrast |
| `pnpm --filter @eightblocks/mobile browser`, then `pnpm --filter @eightblocks/e2e app` | Every situation in both looks, against the same pretend world as the website's tests. On each screen it also looks for barriers (axe), for words that are cut off or lie under something, and for what nobody can get to |
| `pnpm --filter @eightblocks/mobile phone` | The code that a phone runs, once for an iPhone and once for Android: every page opens, every button on it is pressed, a notice finds its page also when it starts the app, and nothing complains. Only what is written in Swift and Kotlin is played (`apps/mobile/test/phone/parts.ts`) |
| `apps/mobile/flows` | What only a phone has, in a simulator, with [Maestro](https://docs.maestro.dev). Part 7 |

The second and the third need the database, like the tests of the website. On GitHub the first three run on every change that touches the app (`.github/workflows/app.yml`).

The list of the drawn screens is `apps/e2e/lists/screens.ts`, with the reason beside each that a browser cannot show. With `E2E_LISTS=1` the run fails if one of them was never seen, or if a call that only the app uses was never made. That is how CI runs it. `E2E_GAPS=1` only tells. `E2E_LOOK=dark` and `E2E_TEXT=1.6` run everything at night or in large letters, and `E2E_SHOTS=a-folder` keeps a picture of each screen. ([0036](decisions/0036-the-tests-of-the-app-run-in-a-browser.md))

## 4. On a phone

Expo Go is not enough: the card sheet, Google's sign-in and our label reader are not in it. So a phone needs a version of our own. `pnpm demo` runs in another window and is the shop that it talks to.

```sh
pnpm --filter @eightblocks/mobile on simulator     # an iPhone on the screen of a Mac. Wants Xcode, and no account
pnpm --filter @eightblocks/mobile on iphone        # your own iPhone on a cable. A free Apple account in Xcode is enough
pnpm --filter @eightblocks/mobile on android       # wants Android Studio (https://docs.expo.dev/get-started/set-up-your-environment/)
```

The first time takes a while, because every part is built. Computer and phone have to be in the same Wi-Fi.

- **Cards are played**, as in the browser: Stripe knows nothing of the pretend world. For the real card sheet run `pnpm dev` with Stripe's test keys (`.env.example`) in place of the demo, and write `STRIPE=yes` in front of the command.
- **The one on your own iPhone** is called “Eight Blocks home” and stops after [seven days](https://developer.apple.com/support/compare-memberships/). Then the same once more. Apple gives a free account none of its services, so it has no Apple Pay, no notices, no “Continue with Apple”, and our links do not open it. The camera, Face ID, the map, the timer and everything else are real.
- **The folders `ios` and `android`** are made from `app.config.ts` each time. Nobody edits them, and git does not keep them. What they would ask a phone for is held by a test (`src/asks.test.ts`): a package that wants more after an upgrade stops there.

## 5. Builds and releases

```sh
cd apps/mobile
npx eas-cli@latest login
npx eas-cli@latest init                                   # once. Write the id that it prints into app.config.ts, line “project”
npx eas-cli@latest build --profile test --platform all    # both phones, for people whom we know
npx eas-cli@latest build --profile production --platform all
npx eas-cli@latest submit --profile production --platform ios
```

`--local` behind `build` makes it on your own Mac and counts for nothing at Expo.

**Does it build at all?** On GitHub, Actions › Native › “Run workflow” makes it for an Android phone or for the simulator of a Mac, without an account anywhere (`.github/workflows/native.yml`). GitHub shows this button only once the file is on `main`. Before that, `git push origin mobile-app:native/1` makes both. It has not been run yet. Do that first: whatever is wrong with the parts in Swift and Kotlin shows there.

| Profile | Name on the phone | Talks to | Who gets it |
| --- | --- | --- | --- |
| `test` | Eight Blocks test | `staging.eightblocks.market` | Whoever has the link. On an iPhone each phone has to be on a list first (`eas device:create`) |
| `simulator` | the same | the same | A simulator on a Mac, for Maestro |
| `production` | Eight Blocks | `eightblocks.market` | TestFlight and the internal test of Google Play, then everybody |

**Small repairs without the stores.**

```sh
pnpm --filter @eightblocks/mobile send test "The bag shows the right day again"
pnpm --filter @eightblocks/mobile send production "The bag shows the right day again"
```

It reaches everybody whose app was built with the same native parts, from their second start on. Expo works that out by itself (`runtimeVersion: fingerprint`): a new native package always needs a new build. Do not use `eas update` by hand. It does not read the addresses in `eas.json`, and a test version would then talk to the real shop. Apple allows this as long as the app keeps the purpose that it was sent in with ([agreement, 3.3.1 B](https://developer.apple.com/support/terms/apple-developer-program-license-agreement/#b331)).

**An app that is too old.** `/admin/switches`, “Oldest app version that may order”. Below it the app says so and opens the store.

**The number** in `apps/mobile/package.json` is what people see. The number of the build counts itself.

**Never again changed after the first upload:** the id `market.eightblocks.app`, in both stores. It comes from the web address in `name.json`, so the address has to be right before.

## 6. What stands where

No key goes into a chat, an email or the repository. What is marked “public” stands in every copy of the app and is safe there.

**At Expo**, `eas env:set`, for the environment `production` and mostly also `preview` (the test version):

| Name | What it is | Without it |
| --- | --- | --- |
| `GOOGLE_MAPS_ANDROID_KEY` | Public. A key of Google Cloud for “Maps SDK for Android”, only for our app id and the two signing keys | Android shows a drawn map with the right pins |
| `GOOGLE_CLIENT_ID` | Public. The name of the **website** at Google, the same as at the API | No “Continue with Google” |
| `GOOGLE_IOS_CLIENT_ID` | Public. The name of the iPhone app at Google | The same on an iPhone |
| `GOOGLE_SERVICES_JSON` | The file `google-services.json` of our Firebase project, as a file | Android gets emails and no notices |
| `APP_STORE_ID` | The number of our page in the App Store | “Rate us” and “Get the new version” open the search |

**At the API** (`.env.example` says each once more):

| Name | What it is |
| --- | --- |
| `APPLE_APP_ID` | `market.eightblocks.app`. With it “Continue with Apple” is taken from the app, too, and notices go to iPhones |
| `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` | One key does both, if “Apple Push Notifications service” was switched on when it was made |
| `APPLE_PUSH_SANDBOX` | `yes` only while phones have a version that came through a cable. TestFlight and the versions of Expo use the real one |
| `FIREBASE_KEY` | The JSON of the service account of the Firebase project, in one line |
| `GOOGLE_APP_CLIENT_IDS` | The names of the iPhone app and the Android app at Google, with a comma between |

**At the website:** `APPLE_TEAM_ID`, and `ANDROID_APP_KEYS`: the SHA-256 of the key with which Google signs our app (Play Console › App integrity), and of the key with which Expo signs the test version (`eas credentials`).

**Links.** `app-links.json` in the root of the repository is the one list of the addresses that open in the app. The website tells it to iPhones (`/.well-known/apple-app-site-association`), the build tells it to Android phones. `src/links.ts` says which page of the app it is. A test holds the three together. The pages of a city need Android 12, older ones open them in the browser.

**Apple Pay** needs a Merchant ID `merchant.market.eightblocks` at Apple, and a certificate for it that is made **from Stripe's own request** ([Stripe](https://docs.stripe.com/apple-pay?platform=react-native): Settings › iOS certificates). To try it, use a real card in the phone's wallet with Stripe's test keys: nothing is charged.

**Google Pay** works in test mode at once. For real money Google wants to see it first ([Google](https://developers.google.com/pay/api/android/guides/test-and-deploy/request-prod-access)): “Gateway” as the kind, and pictures of our bag and our card sheet.

## 7. What has to be seen on a real phone

The browser cannot show these, and nobody has seen them yet. For each: do it, and if the app does something else, write down what stands there. Before every release the ones with a ★ again.

| | Try | It should |
| --- | --- | --- |
| ★ | The first start: welcome, area, taste, three coffees | Take under a minute. The question for the location comes only after a press |
| ★ | Buy with a new card, then with a kept one | The sheet of Stripe in our colors. After a kept card Face ID asks |
| ★ | Buy with Apple Pay and with Google Pay, from the bag | One press. The amount in the sheet is the one on the button |
| | `4000 0025 0000 3155`: the bank asks. Close its window, then once more | “Nothing was charged”, and the second time it is paid once |
| | Switch the flight mode on after pressing “Pay” | “Your signal dropped. We are looking”, and no second payment |
| | Scan a card with the camera inside the sheet | The number is there |
| ★ | Sign in with a code from an email, with Apple, with Google | The code is offered above the keyboard. Close the app and open it again: still signed in |
| ★ | “Tell me” before the first notice, then let a roast be ready | The phone asks: an iPhone once, and Android once more after a no. The notice opens the order, its buttons work, also when the app was closed |
| | Take a phone off the list of devices on the website | It is signed out at the next touch, gets no notice any more, and nothing of its orders is left on it |
| ★ | The code at the counter, without a signal | Bright, and the screen stays on. The brightness is as before when it closes |
| | Scan our own bag, a bag from elsewhere, and something without letters | Our coffee; a card with what it read; “Type it in” |
| | Brew with the timer, lock the phone, open it again. Once with music, once with the phone on silent | The clock stands where it should. The two sounds come beside the music, and not at all on silent. While the phone is locked a notice says each step; on Android it may be late, because only alarm clocks may be exact there |
| | Send a photo of a wrong bag, once from the camera, once from the pictures | It arrives upright |
| | “Add the date to my calendar” | The phone's own page for a new date, filled in, without a question for permission |
| | A link of ours in Messages, in Gmail and in Safari | It opens the right page of the app |
| | “Ask for Face ID to open”, then leave the app and come back, once while a question or a menu is open | A quiet page and nothing above it, also in the list of open apps. Then the face, and after a no the code of the phone |
| | The map | Pins with the next day, in light and dark |
| | Letters as large as the phone allows, dark, bold text, less motion | Nothing is cut off, and nothing moves that need not |
| | VoiceOver and TalkBack: buy a coffee with closed eyes | Every sign has a name, a sheet says that it opened, and the order is that of the page. A menu and a question hold the reader until they are closed, a short message does not |
| | Hold the phone sideways, an iPad beside another app, a folding phone | One column that is not wider than it is easy to read |
| | Type in a sheet: a new address under “Send it regularly”, a friend's email under “A friend picks it up” | What somebody types is always above the keyboard |
| | Android: the back gesture from a sheet, a menu, a page from a notice | Closes what is on top. From the first page it leaves the app |

**Maestro** does a part of that in a simulator: `apps/mobile/flows`, with `README.md` there.

## 8. What comes with version 1.1

Drawn, and not built: the live order on the lock screen, widgets, Siri and quick controls, passes for Apple Wallet and Google Wallet, passkeys in the app. Each is a part of its own in Swift or Kotlin, or needs the web address to be there first.

## 9. Where it differs from the drawings

All of it is on purpose. If the drawing should win somewhere, say which line, and the app changes. The numbers are those of the design.

**Left out, because nothing stands behind it**

| Drawing | What is not there | Why |
| --- | --- | --- |
| 3.13 | “A coffee I love is back” | The server knows no such notice. A sold-out coffee has its own “Tell me” (3.22) |
| 4.14, 8.13 | The note for an address | Our server has no place for one |
| 5.10, 1.15, 1.19, 8.17, 8.21 | The pass for the wallet, passkeys, the switch for the live order | Version 1.1 |
| 5.15 to 5.17 | A map of the box | USPS says only a town |
| 8.8 | “Milk” | No coffee is picked by it |
| 8.14 | “Personal” and “Use first” | The card sheet is Stripe's, and it picks by itself which card stands first |
| 8.19 | The choice of an app icon, “Color cards”, “Less motion” | The colors are the app. Less motion is a setting of the phone, and the app follows it |
| 1.14 | Apple's sign-in on Android | It would need a page of Apple in a browser. Google and email are there |

**Done another way**

| Drawing | In the app | Why |
| --- | --- | --- |
| All pages | A page that somebody opens has no tab bar | More room, and one way back |
| 2.1 to 2.6 | What is most urgent stands first: ready, on its way, running out, in the next roast | Several of these can be true on one day |
| 3.1 | A press on “Logan Square” opens the areas | It looks like something to press |
| 3.10, 3.8 | The bag beside a roastery is the one of its next roast | A shop has no single bag |
| 3.12 | A day has the color of the first coffee that is roasted on it, also on the days that are not planned yet | So the calendar never ends in gray |
| 3.21 | Size, grind and pickup open in place. Apple Pay only while the bag is empty | A menu cannot lie over a sheet. And nobody pays for a forgotten bag |
| 3.26 on Android | A page of its own, opened by the sign at the top | Android's bar has four places |
| 4.13 | The street, not “Home” | An address has no name here |
| 4.23 | One date opens the phone's calendar at once. Only two dates show a small sheet first | One step less |
| 5.7, 5.8 | Both pages close by themselves once the shop has handed the coffee over. “Got it” only closes the page | The counter says when it is done, not the phone |
| 5.8 | Four digits, and a code to scan that holds our web address | The shop's camera can open it, too |
| 5.9 | The pass is an email or a message with the code | The pass for the wallet comes with 1.1 |
| 5.11, 5.33 | Pages, not sheets | People type an address there |
| 5.20 | “Cancelled. Where is my refund?” stays for 14 days | That is how long a bank may take |
| 5.24 | “Choose a photo” beside the button | Some take the photo before they open the app |
| 5.25 | It also asks for the kind, and shows the photos | The server wants to know both |
| 5.42 | The page of the order says it as its title | Nobody should overlook it |
| 6.10 to 6.13 | A stopped timer offers “Start over” and “Go on”. Cold brew reminds after 14 hours | A tap by mistake costs nothing |
| 6.13 | No answer is marked before somebody picks one | A mark would be an answer |
| 6.7 | A bag that we do not know opens “Add a bag”, filled in | |
| 7.3 | “4 weeks” instead of “Monthly”, “Pay with”, and the exact amount on the button | It is every fourth roast, and the law wants the amount beside the button |
| 7.9, 7.10 | A card at the top of the page | The rest of the page still counts |
| 8.10 | “To” comes first, then “Let them say” or “I know the address”. The total has the tax in it | What they decide first stands first |
| 8.14, 8.15 | A card that a regular order needs cannot be removed first | The next charge would fail |
| 8.24 to 8.30 | The twelve questions of the website, in groups, with “Write to us” above | One text for both |
| 8.33 | It names what stays in our books, and offers “Only turn off the notices” | They should know it before they press. And the second is what many mean |
| 8.38 | Without “That helped” | Nobody would read the answer |

**Not drawn, and there all the same**

- “Send it regularly” on the page of a coffee, “Change or skip one” on the page after starting, and “Coffee to repeat” for somebody without a regular order.
- “Shall we tell you before it runs out?” on the shelf, before the phone asks for notices. A blue dot on the bell.
- “Buy it” for a coffee that somebody has never had. “Hotter water” and “Cooler water” for coffee that was ground in the shop.
- After a “no” to the camera: “Choose a photo”, “Type it in”, and the way to the settings of the phone.
- “Tell us when the app breaks” and the privacy policy under “Privacy”. “My taste” also without an account.
- “No signal. Showing what we saved at 9:40” on every page that was open before. “Closed for a moment” and our own news as a pale blue card.
- The pages for the city, for an email that was typed wrong, for a friend's address, and for a license text.

**Words.** Where a drawing has none, they are new: in the brew guides, on most notices, on the account pages. They keep to `WORDS.md`, and nobody but their writer has read them.
