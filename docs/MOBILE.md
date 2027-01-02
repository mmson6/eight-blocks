# The mobile apps

For whoever works on the apps or puts them into the stores. What Mike has to do for them, in order and with prices, stands in [`NEEDS_MIKE.md`](NEEDS_MIKE.md), part 11. The words for the stores and the answers for their forms: [`STORES.md`](STORES.md).

There are two, both written in React Native with Expo, and each is one app for Apple and Android:

| | For whom | On what | Folder | Its id |
| --- | --- | --- | --- | --- |
| **Eight Blocks** | Whoever drinks coffee | iPhone from iOS 18, Android from 10 | `apps/mobile` | `market.eightblocks.app` |
| **Eight Blocks for Roasters** | Whoever roasts and sells it, and the tablet on their counter | iPhone and iPad from iOS 16.4, Android phones and tablets from 8 | `apps/roasters` | `market.eightblocks.roasters` |

They live beside the website and import nothing of it ([0032](decisions/0032-the-app-stands-beside-the-website.md)). They ask the same calls, with the same accounts ([0031](decisions/0031-the-app-signs-in-and-pays.md)). What both need lies in `packages/phone` ([0037](decisions/0037-one-package-for-both-apps.md)).

**Where they stand, January 2, 2027.** Every screen of both is there. A test walks through each of them in a browser that looks like the phone or the tablet, and flows walk through them in simulated phones, iPads and tablets on GitHub's machines. After the overhaul all flows of both pass on Android. On the iPhone both start, and a whole purchase passes. The rest of the flows there has to run once more (`native/iphone-1`, `native/iphone-roasters-1`): on that day the Macs at GitHub were too slow for it. Nobody has held them in the hand yet. What that leaves open is part 7.

## 1. Look at them

```sh
pnpm demo:app         # makes the app for customers for a browser, then starts the whole product with it
pnpm demo:roasters    # the same with the app for roasteries. Whatever was made once is there the next time, too
```

`http://localhost:3100/phones` shows the first one on both phones, `http://localhost:3200/phones` the second one on an iPad, on both phones and on an Android tablet. The desk (`http://localhost:3000/test/demo`) makes you somebody and moves the clock: be Dana for the first, and Ana for the second. One browser is one person, on the website and in both apps: to see the tablet ring when Dana presses “I am here”, be Dana in a private window. The other address that it prints opens on a real phone or tablet in the same Wi-Fi, in its browser. Sign in there with an email, and the desk shows the code.

This version is only for tests, pictures and the demo. Whatever only a phone has is played by a stand-in there: the card sheet, the camera, the notices, Face ID (`packages/phone/platform/*.web.ts`). It is never put on the internet.

Behind the `?`: `os=ios` or `os=android`, `look=dark`, `text=1.6` for large letters, `phone=1` for the room that a phone keeps for its clock, `notices=yes` or `no`.

## 2. Work on them

In `apps/mobile`:

| Where | What |
| --- | --- |
| `app/` | One line for each address. Expo makes the addresses from the names of the files |
| `src/paths.ts` | Every address, by name. Nobody writes one by hand |
| `src/<place>/` | The screens, by place: `today`, `shop`, `roaster`, `bag`, `checkout`, `orders`, `problems`, `shelf`, `brew`, `regular`, `gift`, `you`, `help`, `signin`, `start` |
| `src/me/` | Who somebody is, their area, the live order, notices, the lock |
| `src/platform/` | What only this app needs of a phone: the card sheet, the calendar, the brew timer |
| `src/out/` | What the app leaves on the phone when it is closed: the widgets, the menu of the icon, the search, what Siri says |
| `modules/` | Our own small parts in Swift and Kotlin. `label-reader` reads a label on the phone, `lock-screen` shows the order there and answers a tap while the app is closed, `wallet` is Apple's sheet and button |

In `apps/roasters` the first three are the same, and besides them:

| Where | What |
| --- | --- |
| `src/where.ts`, `src/panes.tsx` | A phone shows one page after the other. A tablet shows the same page beside its list, or in the place of it. `where.ts` says which, `panes.tsx` which part of the program it is. So a page is written once |
| `src/kit/shape.ts` | `phone`, `upright` (a tablet that stands) or `wide` (one that lies). It is the only question about size, and it is asked of the window and not of the device: an iPad beside another app is a phone |
| `src/shop/pulse.ts` | One small question every ten seconds: is anything new, who is at the counter? Only when the answer is another one the lists load again |
| `src/taps/` | What somebody taps in the shop. It is written down first and sent after that, so it also works without a signal ([0040](decisions/0040-one-list-for-several-hands.md)). What a customer hears of waits ten seconds, and until then “Undo” takes it back |
| `src/counter/` | The ring, the dark screen, and when a tablet stays on |
| `src/web/` | A page of the website in the app, signed in. What somebody does once a year stays there |
| `modules/shop-tablet/` | Our own small part in Swift and Kotlin: whether a ring can be heard, whether another program lies in front, a scanner on a cable |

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
- Each page has a net of its own (`packages/phone/screens/broken.tsx`). When one stops where it should not, all others go on, we hear of it, and it tries again with new answers. So a shop hands over its coffee also while one of its lists is broken.

A change of a call has to work for an app that is months old: `pnpm api:check` stops one that does not.

After a dependency has changed: `pnpm --filter @eightblocks/mobile run licenses`, and the same for `@eightblocks/roasters`, writes the list behind “Open-source parts”. After the logo has changed: `pnpm --filter @eightblocks/mobile pictures`.

## 3. The tests

| | What it finds |
| --- | --- |
| `pnpm --filter @eightblocks/mobile test` | Rules of the app without a screen: words, addresses, links, colors and their contrast |
| `pnpm --filter @eightblocks/mobile browser`, then `pnpm --filter @eightblocks/e2e app` | Every situation in both looks, against the same pretend world as the website's tests. On each screen it also looks for barriers (axe), for words that are cut off or lie under something, and for what nobody can get to |
| `pnpm --filter @eightblocks/mobile phone` | The code that a phone runs, once for an iPhone and once for Android: every page opens, every button on it is pressed, a notice finds its page also when it starts the app, and nothing complains. Only what is written in Swift and Kotlin is played (`apps/mobile/test/phone/parts.ts`) |
| `apps/mobile/flows` | What only a phone has, in a simulator, with [Maestro](https://docs.maestro.dev). Part 7 |

For the app for roasteries it is `pnpm --filter @eightblocks/roasters browser`, then `pnpm --filter @eightblocks/e2e roasters`: every situation on an iPhone, an iPad that lies, an Android phone and a tablet that stands.

The second and the third need the database, like the tests of the website. On GitHub the first three run on every change that touches an app, the second one as an iPhone (`.github/workflows/app.yml`), and for roasteries as an iPhone and an iPad. Android follows at night and before a release (`weekly.yml`).

The lists of the drawn screens are `apps/e2e/lists/screens.ts` and `roaster-screens.ts`, with the reason beside each that a browser cannot show. With `E2E_LISTS=1` the run fails if one of them was never seen, or if a call that only the app uses was never made. That is how CI runs it. `E2E_GAPS=1` only tells. `E2E_LOOK=dark` runs everything at night, and `E2E_TEXT=1.95` in letters twice as large: the second of the five sizes that an iPhone has for people who see badly. `E2E_SIZE=375x667` is another screen (`820x1180` with the project `ipad` is an iPad that stands), `E2E_ZONE=Asia/Seoul` is a phone on a trip, on which every hour is still the hour of the shop, `E2E_SHOTS=a-folder` keeps a picture of each screen, and with `E2E_PORTS=20` a second run does not meet the first one. `E2E_RANDOM=300` adds somebody who presses whatever is there, types nonsense and loses the signal in between, 300 times for each kind of person (`apps/e2e/src/at-random.ts`); another `E2E_SEED` takes another way. ([0036](decisions/0036-the-tests-of-the-app-run-in-a-browser.md))

## 4. On a phone

Expo Go is not enough: the card sheet, Google's sign-in and our label reader are not in it. So a phone needs a version of our own. `pnpm demo` runs in another window and is the shop that it talks to.

```sh
pnpm --filter @eightblocks/mobile on simulator     # an iPhone on the screen of a Mac. Wants Xcode, and no account
pnpm --filter @eightblocks/mobile on iphone        # your own iPhone on a cable. A free Apple account in Xcode is enough
pnpm --filter @eightblocks/mobile on android       # wants Android Studio (https://docs.expo.dev/get-started/set-up-your-environment/)
pnpm --filter @eightblocks/roasters on ipad        # the app for roasteries, on an iPad on a cable. Also on simulator, iphone, android
```

The first time takes a while, because every part is built. Computer and phone have to be in the same Wi-Fi.

**When Xcode cannot sign it.** Open the file that ends in `.xcworkspace` in the new folder `ios`. At the left choose the blue project, then “Signing & Capabilities”, and choose your team for both targets: the app, and `ExpoWidgetsTarget`, which draws the widgets. Then start the command again. A free account may register [ten names in seven days](https://developer.apple.com/support/compare-memberships/), and each app needs two.

- **Cards are played**, as in the browser: Stripe knows nothing of the pretend world. For the real card sheet run `pnpm dev` with Stripe's test keys (`.env.example`) in place of the demo, and write `STRIPE=yes` in front of the command.
- **The one on your own iPhone** is called “Eight Blocks home” and stops after [seven days](https://developer.apple.com/support/compare-memberships/). Then the same once more. Apple gives a free account [few of its services](https://developer.apple.com/help/account/reference/supported-capabilities-ios/), so it has no Apple Pay, no notices, no “Continue with Apple”, no Siri, and our links do not open it. The widgets are there, and they change while the app is open. The order on the lock screen comes and goes with the app as well. The camera, Face ID, the map, the timer and everything else are real.
- **A tablet that belongs to a shop** rings on a cable, too, because it asks our server by itself while its app is open. Only a phone needs a notice for that.
- **The folders `ios` and `android`** are made from `app.config.ts` each time. Nobody edits them, and git does not keep them. What they would ask a phone for is held by a test (`src/asks.test.ts`): a package that wants more after an upgrade stops there.

## 5. Builds and releases

Each app is built and sent in on its own, from its own folder. Here is the first one. For the other write `roasters` in the place of `mobile` everywhere.

```sh
cd apps/mobile
npx eas-cli@latest login
npx eas-cli@latest init                                   # once. Write the id that it prints into app.config.ts, line “project”
npx eas-cli@latest build --profile test --platform all    # both phones, for people whom we know
npx eas-cli@latest build --profile production --platform all
npx eas-cli@latest submit --profile production --platform ios
```

`--local` behind `build` makes it on your own Mac and counts for nothing at Expo.

**Does it build at all?** On GitHub, Actions › Native › “Run workflow” makes an app for an Android phone or for the simulator of a Mac, starts it there, plays the flows and keeps a picture of each page, without an account anywhere (`.github/workflows/native.yml`, its first lines say how). GitHub shows this button only once the file is on `main`. Before that, a push to a branch such as `native/android-1` does the same. A minute on a Mac counts ten times, so an iPhone and an iPad cost about 450 of the 2,000 free minutes of a month, and Android about 60. Do it before each release and after each upgrade of Expo.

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

**What an update keeps.** Whatever a phone has kept, such as the code of an order or today's list, stays there, so on the morning after an update both apps open without a signal, too. Only when one of our answers looks different than before, an app begins anew, because it could not read the old one. It knows that by `ANSWERS` in `packages/contracts`, a short sum of all answers that `pnpm openapi` writes. Then it says “This needs a signal once”, and goes on by itself as soon as there is one.

**A page that looks different.** In a shop people press a button without reading it. If a page that they use every day changes, it says once in one line what is new, above everything else, and is quiet as soon as they have pressed something there. Nothing had to say it so far, because nobody knows an older one. The first time it is one line above the page, and a name in `kept-names.ts` that remembers that somebody has read it.

**An app that is too old.** `/admin/switches`, “Oldest app version that may order”. Below it the app says so and opens the store.

**The number** in `apps/mobile/package.json` is what people see. The number of the build counts itself.

**Never again changed after the first upload:** the ids `market.eightblocks.app` and `market.eightblocks.roasters`, in both stores. They come from the web address in `name.json`, so the address has to be right before.

## 6. What stands where

No key goes into a chat, an email or the repository. What is marked “public” stands in every copy of the app and is safe there.

**At Expo**, `eas env:set`, for the environment `production` and mostly also `preview` (the test version):

| Name | What it is | Without it |
| --- | --- | --- |
| `GOOGLE_MAPS_ANDROID_KEY` | Public. A key of Google Cloud for “Maps SDK for Android”, only for our app id and the two signing keys | Android shows a drawn map with the right pins |
| `GOOGLE_CLIENT_ID` | Public. The name of the **website** at Google, the same as at the API | No “Continue with Google” |
| `GOOGLE_IOS_CLIENT_ID`, for the other app `GOOGLE_IOS_ROASTERS_CLIENT_ID` | Public. The name of the iPhone app at Google | The same on an iPhone |
| `GOOGLE_SERVICES_JSON` | The file `google-services.json` of our Firebase project, as a file | Android gets emails and no notices |
| `APP_STORE_ID`, for the other app `APP_STORE_ROASTERS_ID` | The number of our page in the App Store | “Rate us” and “Get the new version” open the search |

**At the API** (`.env.example` says each once more):

| Name | What it is |
| --- | --- |
| `APPLE_APP_ID` | `market.eightblocks.app`. With it “Continue with Apple” is taken from both apps, too, and notices go to iPhones. The id of the other app is worked out from it |
| `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` | One key does both, if “Apple Push Notifications service” was switched on when it was made |
| `APPLE_PUSH_SANDBOX` | `yes` only while phones have a version that came through a cable. TestFlight and the versions of Expo use the real one |
| `FIREBASE_KEY` | The JSON of the service account of the Firebase project, in one line |
| `GOOGLE_APP_CLIENT_IDS` | The names of the iPhone apps and the Android apps at Google, with a comma between |
| `APP_REVIEW_CODE` | Six digits for the people at Apple and Google who try the apps ([0041](decisions/0041-a-made-up-shop-for-the-stores.md)) |
| `ANDROID_APP_KEYS`, `ANDROID_ROASTER_APP_KEYS` | The SHA-256 of the key with which Google signs each app (Play Console › App integrity), and of the key with which Expo signs the test version (`eas credentials`). An Android phone names this key where a passkey is used in our app |
| `APPLE_PASS_TYPE`, `APPLE_PASS_CERTIFICATE`, `APPLE_PASS_KEY` | The cards for Apple Wallet. How to make them stands below. Without them nobody sees the button |
| `GOOGLE_WALLET_ISSUER`, `GOOGLE_WALLET_KEY` | The same for Google Wallet: our number there, and the JSON of a service account that may make cards, in one line |

**At the website:** `APPLE_TEAM_ID`, `ANDROID_APP_KEYS` and `ANDROID_ROASTER_APP_KEYS`, the same as at the API. Both kinds of phones ask the website which apps belong to it. Our links and the passkeys hang on that.

**Passkeys** need nothing more than these. They work only with the real web address: neither with the demo on a phone, nor with a free account at Apple. A passkey from the website opens the app, and the other way round, because both belong to `eightblocks.market`.

**The paper for Apple Wallet** is good for one year. Our watch says so 30 and 7 days before (`wallet_ends`). The first one and each next one are made the same way, on a Mac, in a folder that belongs to nobody else (`mkdir -m 700 ~/wallet && cd ~/wallet`):

1. `openssl req -new -newkey rsa:2048 -nodes -keyout pass.key -out pass.csr -subj "/CN=Eight Blocks pickup"`
2. [Apple › Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/identifiers/list/passTypeId) › Identifiers › Pass Type IDs. Once: “+”, `pass.market.eightblocks.pickup`. Each year: open it, “Create Certificate”, hand in `pass.csr`, and download `pass.cer`
3. From [Apple's list](https://www.apple.com/certificateauthority/) take “Worldwide Developer Relations - G4”, `AppleWWDRCAG4.cer`. It vouches for ours ([which one signs what](https://developer.apple.com/help/account/certificates/wwdr-intermediate-certificates/))
4. `for c in pass AppleWWDRCAG4; do openssl x509 -inform der -in ~/Downloads/$c.cer; done > pass.pem`
5. `fly secrets set --app eightblocks-api APPLE_PASS_TYPE=pass.market.eightblocks.pickup APPLE_PASS_CERTIFICATE="$(cat pass.pem)" APPLE_PASS_KEY="$(cat pass.key)"`. If something does not fit together, the new version does not start, its log says what, and the old one goes on
6. Take a card into the wallet of a real iPhone. Then `rm -r ~/wallet`

Cards that people have already change with the new paper, too.

**Google Wallet.** In the [Google Pay and Wallet Console](https://pay.google.com/business/console) › Google Wallet API stands our number (“Issuer ID”). In Google Cloud switch on the “Google Wallet API”, make a service account with a key as JSON, and invite its address in the console as a user who may develop. Until Google has looked at one card and at the company, only people whom we name there can take one: “Request publishing access”.

**Links.** `app-links.json` in the root of the repository is the one list of the addresses that open in the app. The website tells it to iPhones (`/.well-known/apple-app-site-association`), the build tells it to Android phones. `src/links.ts` says which page of the app it is. A test holds the three together. The pages of a city need Android 12, older ones open them in the browser.

**Apple Pay** needs a Merchant ID `merchant.market.eightblocks` at Apple, and a certificate for it that is made **from Stripe's own request** ([Stripe](https://docs.stripe.com/apple-pay?platform=react-native): Settings › iOS certificates). To try it, use a real card in the phone's wallet with Stripe's test keys: nothing is charged.

**Google Pay** works in test mode at once. For real money Google wants to see it first ([Google](https://developers.google.com/pay/api/android/guides/test-and-deploy/request-prod-access)): “Gateway” as the kind, and pictures of our bag and our card sheet.

## 7. What has to be seen on a real phone or tablet

The browser cannot show these, and nobody has seen them yet. For each: do it, and if the app does something else, write down what stands there. Before every release the ones with a ★ again.

**Eight Blocks**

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
| | Take a phone off the list of devices on the website | It is signed out at the next touch, gets no notice anymore, and nothing of its orders is left on it |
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

**Eight Blocks while it is closed (version 1.1)**

| | Try | It should |
| --- | --- | --- |
| ★ | Let a roast be ready, and look at the locked phone on the next morning | The order stands there by itself, with “I am here” and “Not today”. One sound, not two |
| ★ | Close the app by force, lock the phone, press “I am here” there | It counts at once. The card says that the shop knows it, and after a tap in the shop that they saw it |
| ★ | Let the shop hand the bag over. Another day let it close without that | The card leaves. An iPhone without a signal says from that hour on that the shop is closed, and when it opens |
| | On an iPhone with a camera in the screen: look at the top while the order is there, and hold a finger on it | Small it shows the shop, large it has the same two buttons |
| | Each of the three widgets: on the home screen, on the lock screen, beside a charger at night, dark, and in the one color that iOS can give to all of them | Nothing is cut off, and the numbers can be read |
| | Move the pickup on the website, and look at the widget | It follows without the app, an iPhone a little later than Android |
| | Keep a finger on the icon, once while the app is closed | Four lines. Each opens its page |
| | Search on an iPhone for a coffee that you have at home. Sign out, and search again | It is there. Then it is gone, and the widgets are empty, too |
| | “Is my coffee ready in Eight Blocks?” to Siri, with the phone locked. “Start brewing with Eight Blocks.” Then both from the Control Center | The first is answered without the app. The second opens the timer |
| | “I am here” from home, with the location allowed | It asks once whether you are there already |

**Eight Blocks for Roasters**

| | Try | It should |
| --- | --- | --- |
| ★ | Stand the tablet on a counter while a grinder runs. Press “I am here” on another phone | It is heard at the other end of the room, and the whole screen has the color of the coffee. The first tap ends it on every device |
| ★ | The same with the volume at nothing, with a speaker connected, with “Do not disturb”, and with the app of the cash register in front | The app says that nobody hears it here, and the phones of the team ring |
| ★ | Leave it alone on its charger, for an hour and for a night | It goes dark after two minutes, stays on while the shop is open, and the first touch does nothing but wake it |
| ★ | Flight mode. Hand over three bags, take one of them back, roast a batch, close the app by force, open it. Flight mode off | Everything arrives once, with the time at which it was tapped |
| ★ | Print stickers on the paper that you bought, and stick them on bags | Every word stands inside of its label, and the name can be read from two steps away |
| ★ | Scan the code on the phone of a customer from an arm's length, in the light of the shop | The order opens within a second |
| ★ | Print the test label of a box, on the label printer and on plain paper | 4 × 6 inches in full size, and sharp bars |
| | A scanner on a cable, and one without | A code opens the order, and no field has to be open for that |
| | “I am here” while somebody weighs, turns the tablet, or has a sheet open | One line above the page. Nothing that was typed is lost |
| | A notice on a locked phone, with the app closed by force: “One minute”, “Handed over” | It counts without the app opening |
| | Lock the tablet into this app (iPad: Guided Access. Android: pin it). Then print, scan and open a page of the website | All of it works. “Help” says how to get out again |
| | An iPad beside the app of the cash register, with half of the screen and with a third | It looks like the app on a phone, and like the one on a tablet as soon as it has its place back |
| | “It is me” at the tablet, with the code on Ana's phone. Then walk away | Her numbers open, and close by themselves after ten minutes |
| ★ | Turn a tablet while “Sales”, “Costs”, a weighing or the ring is open | The page has its columns again, as wide as before. Nothing that was typed is lost |
| | A tablet with Android: open a sheet, and type in it with the keyboard of the tablet | A card in the middle. What somebody types stands above the keyboard |
| | By day, look at the clock of the tablet while the large half of “Today” is black, dark brown or red | It can be read |
| | Buy a ready bag in the other app, while the tablet at the counter is on and knows a sticker printer | One sticker comes out by itself, also if two devices know the printer |
| | “Send it” under the stickers, to the app of a label printer | The other app opens with the PDF |
| | A widget for each of two shops. The one with names on a lock screen | Each shows its shop. No name and no amount stands on a locked phone |
| | “What do I roast today in Eight Blocks?” “All roasted in Eight Blocks.” | The first is read out. The second opens the page that asks before it tells everybody |
| | Send a file from “Reports” to somebody, from an iPad | The window of the iPad points at the button |
| | A photo of a receipt and of a coffee, once from the camera, once from the pictures | It arrives upright |
| | Letters as large as the device allows, dark, VoiceOver, TalkBack, a keyboard on a cable | Nothing is cut off. Everything has a name, and can be reached with the keyboard |
| | The oldest iPad that somebody has (iOS 16.4), and a cheap Android tablet | A page is there within a second after the tap |

**Maestro** does a part of that in a simulator: `apps/mobile/flows` and `apps/roasters/flows`, each with a `README.md`.

## 8. What version 1.1 brings, and what a phone does not let us do

All of it is built. The numbers are those of the design.

| | How | It needs |
| --- | --- | --- |
| “I am here” (C.2 to C.13) | The shop hears it, and the phone says only what is true ([0038](decisions/0038-i-am-here.md)) | A signal. Without one: “Say your name” |
| The order on the lock screen (9.4 to 9.6, C.1) | iPhone: `expo-widgets`. Android: a notice that stays, our own Kotlin (`modules/lock-screen`). Our server begins and changes it, and the taps on it go out from the phone itself, also while the app is closed | A paid account at Apple, and Firebase. Without them it begins when the app is opened |
| Three widgets (9.7 to 9.9) | The next two weeks lie on the phone in advance. News from our server wakes the app without a sound | An iPhone allows that two or three times an hour, and not at all after somebody has closed the app by force. So a widget says “Pick up on Wednesday”, and “Ready” only after our news |
| The menu of the icon (9.10), the search of an iPhone (9.13) | `expo-quick-actions`, and Apple's index of what is on the phone | Android has only the menu |
| Siri (9.11) and the quick controls (9.12) | Two sentences in Swift. Both also stand in the app Shortcuts, and from there somebody can put them into the Control Center or onto the button at the side | Apple wants the name of the app in every sentence. They look plainer than in the drawing, because the iPhone draws them. Android later |
| A card in the wallet (5.10) | [0042](decisions/0042-a-pickup-in-the-wallet.md) | The papers of part 6. An iPad has no Wallet |
| Passkeys (1.15, 1.19, 8.21) | The phone does the work, and the sign-in library of our server checks the signature. After a sign-in with a code the app offers it once | The real web address, and the paid accounts |

**What a phone does not let anybody do**

- An iPhone without a signal cannot take a card off its lock screen by itself. So the card knows the hour at which the shop closes, and says it from then on.
- A widget on Android has no picture in the list from which people pick it: the package cannot give it one yet. And it draws no rings, so the numbers stand above plain bars.
- Somebody who hides their email at Apple gets a new account with it. We cannot join that by ourselves to the one they have here, or to their place in a shop's team, because nobody proves to us that both are theirs. They write to us and type two codes (Web 10.20), or sign in with the code by email from the start.
- Under its icon a phone has room for about twelve letters, so “EB Roasters” stands there (`underItsIcon` in `packages/phone/app-config.ts`). The stores and the settings of the phone show the whole name. Its sign is blue on white, and the one for customers is white on blue.

## 9. Where it differs from the drawings

All of it is on purpose. If the drawing should win somewhere, say which line, and the app changes. The numbers are those of the design.

**Left out, because nothing stands behind it**

| Drawing | What is not there | Why |
| --- | --- | --- |
| 3.13 | “A coffee I love is back” | The server knows no such notice. A sold-out coffee has its own “Tell me” (3.22) |
| 4.14, 8.13 | The note for an address | Our server has no place for one |
| 8.17 | Other quiet hours than 9 pm to 7 am | Our server knows one time for everybody **(proposed)** |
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
| 5.9 | The pass for a friend is a link, sent by email or in a message | It opens on every phone, and it can be taken back |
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

**New in version 1.1**

| Drawing | In the app | Why |
| --- | --- | --- |
| 5.10, C.2 | “Add to Apple Wallet” is the button that Apple draws. On Android a plain row stands at its place | Apple's button comes with the phone. Google's picture has to be downloaded with an account of ours (`NEEDS_MIKE.md`, part 11) |
| 8.17 | One switch more: “On the lock screen” | Some do not want their order on a phone that lies on a table |

**The app for roasteries**

| Drawing | In the app | Why |
| --- | --- | --- |
| 1.2 | The words of the code page are the ones of the other app | Both apps share this page |
| 1.3, 8.1 | No neighborhood beside a shop | Whoever has two shops knows them by their names |
| 2.10 | One button for the license or its receipt | The website asks which of the two it is |
| 3.1, 3.2 | A field “Find a name” instead of a sign | At the counter it is what people look for first |
| 3.7 | “No code? Find the name” below the keys | The name is enough at every counter that does not ask for more |
| 3.11 | The size of a box is typed at its place | One page less |
| 3.13, 3.16, 3.25, 3.27 | One page for an order. What it waits for stands at its top | Four pages that look different would have to be learned |
| 3.15 | Ready sentences above the field, and each can be changed | Nobody sends a sentence that is only nearly right |
| 4.12 | “One more roast” is a row below the days | |
| 4.13 | Every day that is possible stands there | A calendar shows more days that do not work than ones that do |
| 5.3 | A fourth choice: “Take it off my page” | A coffee that never comes back is not sold out |
| 5.6, 5.9 | The fields stand on the page, not on a page behind each row | A label has six of them |
| 5.6 on a tablet | The photo stands beside the fields. Without a photo there are only the fields | |
| 6.2 | Where the money went is a list, on a tablet, too | The words are longer than a color is wide |
| 6.3 | A sheet over the review | The next one is one tap away |
| 8.1 | “Tablets” and “Printers” have rows of their own | They are looked for when something does not work |
| 8.1 on a tablet | The chosen row is pale blue, not black | Black is what has to be done now |
| 8.13 | “Write to us” is a sheet of the app, and our answer stands at the same place. On a tablet of the shop everybody may read it | Nobody at a counter opens a mail program |
| 10.3 | “Somebody signed this iPad out”, without a name | A device that is out hears nothing about the team anymore |
| 12.4 | No row for “Every other new order” | A sound for each order is a sound that nobody hears after a week. Each person can turn it on for their own phone (8.7) |

**Words.** Where a drawing has none, they are new: in the brew guides, on most notices, on the account pages. Nobody but their writer has read them.
