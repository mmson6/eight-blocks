# 0037 One package for both apps

December 2026. Part of the plan for version 1.1 and the app for roasteries that Mike accepted on December 29.

**What.** There are two apps: `apps/mobile` for whoever drinks the coffee, and `apps/roasters` for the people behind the counter. What both need lies in `packages/phone`: colors, letters and spaces for day and night, the parts of a page (button, line, sheet, field), icons, how a page asks our server, how it keeps what it knew last, signing in, the camera, notices, printing, and what each of these is in a browser for the tests. An app holds its pages, its words and its own large parts.

The package has the same rule as our others: it knows neither of the two apps. Whatever differs between them comes in from outside, at one place in each app: its name, its colors, its address in links, which notices it understands.

**Why.** One change of a button is one change. The tests of the parts run once. And both apps speak with our server in the same way, so a mistake there is repaired for both.

**We also looked at**

- *One app with two sides.* The website works like that: Mike asked for it, and it is right there, because an owner is a customer, too. On a phone it is not. The store shows one name, one picture and one list of data that is kept. A tablet at a counter has to be able to do only what the shop does. A second notice sound, a second set of widgets and a camera for labels would lie on the phone of every customer.
- *Copying the parts.* Quick for a week. After that every repair is done twice, or once.
- *A library of parts from somebody else.* Our parts are small, and the drawings are ours.

**What follows.** A change in `packages/phone` runs the tests of both apps. A part moves into the package when the second app needs it, and not before. `apps/mobile` and `apps/roasters` never import from each other.
