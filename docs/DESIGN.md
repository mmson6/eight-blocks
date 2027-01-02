# Eight Blocks: design reference

Status: logo 2026-11-12. Website style chosen 2026-12-23: a mix of “quiet” and “magazine”. Drawn in code and looked at in a browser at 390 px and 1440 px, not on real devices yet.

| Design file | What is in it |
| --- | --- |
| Website | Customers, our own admin pages, help and policies, emails to customers |
| Eight Blocks for roasteries | Everything an owner uses: claiming, orders, coffees, problems, review, planning, costs, tax |
| App | iPhone and Android, with their own look |
| The app for roasteries (https://claude.ai/artifact/BbXcR9XhrD6LhMyGpZzMCJ) | Phone, iPad and Android tablet, and what is new in the app for customers at the counter (C.1 to C.13) |
| Eight Blocks numbers | The numbers pages as a working page. Charts answer the pointer |

## Direction

White ground, one blue, lots of space, large photographs, few words. The benchmark is the clarity of Blue Bottle's site. Take the principles only. Do not reuse that company's blue, a bottle or single-object silhouette logo, its layouts, or its copy.

## Color tokens

| Token | Value | Use |
| --- | --- | --- |
| `color.bg` | `#FFFFFF` | Page background |
| `color.surface` | `#F5F3EF` | Fields, quiet panels |
| `color.surface-alt` | `#ECE9E3` | Skeletons, chart grid |
| `color.border` | `#E3E0DA` | Hairlines |
| `color.border-strong` | `#B9B4AA` | Empty radio buttons, switches that are off, a chart's base line |
| `color.ink` | `#1E2226` | Text, icons, the line under a field |
| `color.ink-muted` | `#5B6168` | Secondary text |
| `color.accent` | `#2F6FB5` | The one main button, links, logo |
| `color.accent-hover` | `#245A96` | Hover and pressed |
| `color.on-accent` | `#FFFFFF` | Text on accent |
| `color.error`, `color.error-tint` | `#A8321F`, `#FBEEEB` | Something failed |
| `color.warning`, `color.warning-tint` | `#7A4E00`, `#FBF3E0` | Something needs a look |
| `color.on-ink`, `-muted`, `-line`, `-accent` | `#FFFFFF`, `#A9B0B7`, `#3A4047`, `#8DBBEE` | Words, quiet words, lines and counts on the dark side of our own pages. Nowhere else |

Contrast is tested in `packages/ui`: white on the accent is 5.17:1, and accent, ink, muted, error and warning text pass 4.5:1 on white and on the surface color.

- One accent. Do not add a second brand color.
- Accent is for the one primary action on a screen, links, and the logo. Do not use it for large fills behind content.

## Type

One family: Instrument Sans. Titles are large and light, never bold.

| Role | Phone | Computer | Weight, letter spacing |
| --- | --- | --- | --- |
| Page title | 44/45 px | 84/82 px | 400, −0.055em |
| Title of a tool page | 36/39 px | 56/59 px | 400, −0.05em |
| Section title | 26/31 px | 34/40 px | 400, −0.035em |
| Small title | 18/26 px | 19/26 px | 600, −0.012em |
| Text | 16/25 px | 16/25 px | 400 |
| Small text, captions | 14/20 px | 14/20 px | 400 |

Sentence case everywhere. No capitals for effect. No serif.

## Shape and spacing

- Base unit 4 px. Screen gutter 20 px on phones.
- No boxes around things. A thin line above a row separates it from the next. Photos are square-cornered and go edge to edge on phones.
- Buttons are pills, 52 px tall (44 px in tables). Everything you tap is at least 44 × 44 px. The drawing may be smaller than the part that reacts: a check box reacts on its whole row, a short link has invisible room above and below. The only exception is a link inside a sentence.
- Fields have a surface-colored ground and one dark line at the bottom.
- State is a small dot and a word (“Taking orders”), not a badge.

## Charts

- One chart answers one question, and its title is the answer.
- A place keeps its color everywhere: Eight Blocks `#2F6FB5`, website `#C96A3A`, counter `#2E9E8A`, wholesale `#B98A12`. They mean the four places and nothing else.
- Blue is what stays with the owner, warm gray what goes out. Words are dark, never in a chart's color. A number that stands on a color is white or nearly black (`#14171A`), whichever reaches 4.5:1 (`onColor` in the design files).
- One scale in a chart, never two. Bars start at zero. Columns are at most 24 px wide, lines 2 px.
- Every chart has a table behind it, a tip on each mark, and works at 390 px.
- No gauge, no score, no praise, no red for a bad week.

## The app

Its own design, not this one: each coffee has its own color and its bag floats on it, with the phone's own type, bars, menus and sheets. The big date in Instrument Sans is what both share. **(The look is drawn, not confirmed.)**

- The part that reacts to a finger is at least 44 × 44 pt on an iPhone and 48 × 48 dp on Android ([Android](https://support.google.com/accessibility/android/answer/7101858?hl=en)), also when the drawing is smaller, like a filter of 40 or a switch of 28. In React Native that is `hitSlop`.
- Every coffee's color has two text colors, one for the title and one for the small lines. Both reach 4.5:1 on it. A new color is checked before it is used.
- “Use my location” works on the phone: it knows the middle of every neighborhood and picks the closest. The position is never sent (App 1.5, web 11.10).

## The app for roasteries

**One idea: a row on the screen looks like the sticker on the bag.** The name is the largest thing on both, and both have an edge in the color of the coffee. The page with the code on the phone of the customer has the same color. So somebody finds a bag by its color and its name, before they read anything.

**At each place one thing is large,** and it can be read from two steps away, with both hands full:

| Where | What is large | Pages |
| --- | --- | --- |
| At the counter | The name | 3.1 to 3.8, 12.5, 12.11 |
| Beside the roaster | The next weight | 4.1 to 4.5, 12.12, 12.18 |
| At the packing table | The next bag, in the order in which somebody grinds | 4.8, 12.13 |
| On the first page | What has to happen now, on a dark card, with the hour until which it has to | 2.1 to 2.14 |
| On Monday | What was kept | 6.1, 6.2 |

**The numbers of the pages.** 1 the way in, 2 Today, 3 Orders, 4 Roast, 5 Coffees, 6 Numbers, 7 Problems, 8 behind the name of the shop, 9 what a phone shows outside of the app, 10 bad days, 11 at night, 12 what only a tablet has. A tablet has the other pages, too, beside their list or in the place of it.

- **The size of the window decides, and not the device.** Under 700 points it is a phone. Above that it is a tablet that stands or lies. An iPad beside the register's own app is a phone, and turns back when it gets its place back.
- **It rings with the whole screen** in the color of the coffee, and only while nobody is in the middle of something. Then it is one line above the page (9.3, 12.5, 12.16). A sound every 15 seconds, four times. The first tap ends it on every device.
- **After two minutes without a touch it is dark,** and shows what somebody has to know between two batches (12.6, 12.18). Every minute the words move a little, because some screens keep a trace of what never moves. The first touch only wakes it up.
- **A page that has changed by itself takes no tap for half a second.** The finger was on its way to the button that stood there before.
- **A tap in the shop counts at once** and can be taken back for ten minutes: handed over, roasted, packed. What a customer reads waits ten seconds, and until then “Undo” stands there. What moves money or cannot be taken back asks first.
- **No amount on a screen that everybody sees.** A tablet of the shop shows none, a lock screen and a widget show no names, except the one widget that says so (9.4).
- **Never a gray button without its reason.**

## Content rules

- Every date is a real computed date: "Roasts Tue, Apr 20 · ready Wed, Apr 21, 10:00 am". Never "ships in 2–3 days".
- No pop-ups, cookie walls beyond what the law needs, chat bubbles, badges, or promo banners.
- American English: mold, package, color, “during its own hours”. We write “cancelled” with two l's, everywhere.
- We never know whether somebody is he or she, and we do not ask. Write the name, or “they”.
- Say only what somebody told us. Why a box came back is what USPS says, why a roast moved is what the shop wrote, and where a bag was found is the shop's own words in quotation marks. If nobody told us, leave it out.
- Points read as points with dollars: "22P · $0.44".
- Discounts appear as a line in the bag with a minus sign: "First order at Blue Door −$3.00".
- Non-joined listings show a "checked on" date and a visible state: public information, confirmed by the roastery, or orderable.
- In the roastery's tools the plain word comes first and the accountant's word is one tap away: “Left per bag”, “The shop”, “Kept”. The list is in `NUMBERS.md`.
- A number that is not sure says so: “at least”, “expected”, “6 of 8, too few to say”.

## How we write dates, times and amounts

Every page and screen writes them the same way, so they come from one helper, not from each page.

| What | So | Not so |
| --- | --- | --- |
| A date | Thu, Apr 15. With the year only when it is another one and more than half a year away: Thu, Jan 13, 2028 | 4/15, April 15th |
| The one big date of a page | Tuesday, April 20 | |
| A time | 10:00 am. In a sentence about hours of the day also 7 am | 10am, 10:00 AM, 22:00 |
| The price of a coffee | $22. Cents only if it has some | $22.00 on the shelf |
| Every other amount a customer pays or gets back | $19.33, $3.00 | $3, 19.33 USD |
| An owner's week or month | $1,007, whole dollars that add up (`dollarsThatAddUp`). One bag in cents: $12.41 | $1,007.13 |
| Less than nothing | −$3.00, with a real minus sign | -$3.00, ($3.00) |
| Weight | 12 oz, 2 lb. In the roast plan 5.00 lb | lbs, 5 pounds |
| Distance | 0.8 mi in a list, 40 miles in a sentence | |

## When it loads, when it is empty, when it fails

The same on every page. Drawn on page 0.6 of the website design, and for the app on 10.1 to 10.6.

| State | What happens |
| --- | --- |
| A page loads | The server sends it with its content. A part that comes later (a map, a chart) keeps its place with flat shapes in `color.surface-alt`, the same size, nothing that blinks. After 10 seconds: “This is slow today”, with “Try again” |
| A button at work | Same size, same words, a small ring in the space before them. A second press does nothing, and the `Idempotency-Key` makes sure that it would not count |
| Something is missing | The button is never gray without a reason. Pressing it says everything that is missing at once |
| A field is not right | Checked when somebody leaves it, not while they type. A line in `color.error`, and one sentence below that says how to put it right. What they typed stays. On “Save” the first wrong field gets the focus |
| Nothing here yet | What will stand here, and the one button that fills it. No drawing, no apology (2.2, 3.8, 1.18, 18.10) |
| It did not save | What was typed stays. “Not saved. We could not reach Eight Blocks”, with “Try again” beside it |
| It is saved | The new value, and “Saved” for five seconds with `role="status"`. Nothing covers the page |
| Undo, or ask first | What hurts nobody happens at once, with “Undo” for ten seconds. What writes to people, moves money or deletes for good asks first and says what will happen. “Hand over” and “All roasted” have their own ten minutes (FLOWS.md) |
| No signal | The last page stays and says from when it is. At a counter the taps wait and carry their own time (7.18). Paying says that it needs a signal |
| Another shop's page | The same page as one that does not exist (11.4), with status 404 |
| We are down | 11.6, shown by the website when the API does not answer |
| With a keyboard | Tab in reading order. A 2 px line in the accent color with 2 px of air. A sheet keeps the focus and closes with Esc |

## Logo

A square mug seen from above: one city block, with the coffee as a dot in the middle, and a handle. One color. Mike chose it on December 27, 2026 (A of six, https://claude.ai/artifact/YYnxToxARGi2Mp2ii6X8Ka#page-logo8).

| File | Use |
| --- | --- |
| `eightblocks-logo-horizontal.svg` | Default lockup: blue mark, ink wordmark |
| `eightblocks-logo-horizontal-blue.svg` | One-color lockup |
| `eightblocks-logo-horizontal-white.svg` | On blue or dark photos |
| `eightblocks-mark-blue.svg`, `-ink.svg`, `-white.svg` | Mark alone |
| `eightblocks-mark-small.svg` | 24px and below (thicker strokes); browser tab icon |
| `eightblocks-app-icon.svg` | App icon, social avatars |
| `eightblocks-wordmark.svg` | Name alone |

On the website the logo stands in one place, `apps/web/src/frames/logo.tsx`. What cannot show an SVG gets a picture of it, made while the website is built (`apps/web/src/server/our-mark.tsx`): the head of every email, the first screen of a phone, an older browser.

Mark geometry, in a 96-unit box shifted 3 units left: square from (12, 18), 60 by 60, corner radius 12, stroke 8; center disc at (42, 48), radius 16; handle path `M74 38h6a10 10 0 0 1 0 20h-6`, stroke 8. The small version uses stroke 11 and disc radius 14.

- The wordmark is outlined from Bricolage Grotesque Bold, lowercase, tracking −0.02em. It is artwork. Do not retype it in any font.
- Keep clear space around the logo equal to the radius of the center disc.
- Do not recolor the mark outside blue, ink, and white. Do not add effects.

## Process

Human-written `PRODUCT.md` and this file are the source of truth for any AI design or coding tool. Verify UI work with browser screenshots, not by reading the code.

## The color of a coffee (mobile app)

In the app each coffee stands on a field of its color ([0030](decisions/0030-every-coffee-has-a-color.md)). The colors stay the same at night. Words on them are measured: at least 4.5 to 1, also the quiet ones (`packages/phone/look/colors.test.ts`).

| Word | Field | For |
| --- | --- | --- |
| raspberry, currant, plum | #B9405C, #8E2A40, #5B3A5E | Red and blue fruit |
| rust, peach, blossom, mango | #B04A2F, #F2C6AE, #EBCBD3, #F0A85A | Apple and tea, stone fruit, flowers, orange and tropical fruit |
| honey, straw, lemon, lime | #EDB64B, #E2C272, #EFD36B, #C3CC7A | Honey, vanilla and malt, citrus, green fruit |
| sage | #A9BDA3 | Every decaf |
| caramel, hazelnut, cinnamon | #E09A5C, #D9B68E, #9C5834 | Sugar, nuts, spice |
| cocoa, chocolate, smoke | #54402F, #2A201C, #3A3A3C | Chocolate, dark roasts |
