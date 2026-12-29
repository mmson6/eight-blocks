# 0035 What only a phone has stands behind one file each

December 2026. Part of the mobile app that Mike accepted on December 28.

**What.** Camera, notices, Face ID, card sheet, map, calendar, brightness, sounds, the locked storage: each has one file in `packages/phone/platform`, or in `src/platform` of the app if only that one needs it, with the few calls that our screens need and in our words. No screen imports a native package. Beside most of them lies a second file, `….web.ts`, that plays the same thing in a browser.

Four of these files decided something:

- **A label is read on the phone itself**, by a small part of our own in Swift and Kotlin (`modules/label-reader`, together 100 lines). Apple's reader is a part of iOS. Google's comes along inside the app, so it works at once and without a signal. The picture never leaves the phone. Google's reader tells Google how fast it was and on what kind of phone, and that stands in the privacy page and in Google's form.
- **A date goes into the calendar through the phone's own page** for a new date, filled in. So we ask for no permission and see nothing of anybody's calendar. That call is the older one of its package (`expo-calendar/legacy`), because the new one wants a permission first.
- **The clock of the brew timer is the clock on the wall.** It writes down when it began, and works out the rest. So it is right after a locked phone, a call, or an app that was closed. A counter that ticks would stand still in all three.
- **A phone asks its questions once**, after a press that explains them, and never at the start. A no leads to another way: type the area, type the coffee, get an email.

**Why.** The app is tested in a browser ([0036](0036-the-tests-of-the-app-run-in-a-browser.md)), and that works only if nothing of a phone is spread over the screens. And packages change: when one is given up, one file of ours changes.

**We also looked at**

- *A ready-made package for reading text.* It would be one more stranger in an app that shows a camera, for what takes 100 lines.
- *Reading labels with Claude*, as the website does for roasteries. It would read more of a crumpled bag. But it costs money for each scan, needs a signal, and a photo of somebody's kitchen would leave the phone.

**What follows.** The Swift and the Kotlin of the label reader were written on a computer that can build neither. They are looked at first when something does not build.
