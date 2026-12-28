# 0030 In the app every coffee has a color, and its bag stands alone

December 2026. Accepted with the plan for the mobile app.

**What.** In the app a coffee stands on a field of its own color, with its bag cut out of the picture. Every answer that shows a coffee carries both in `look`: a word for the color, and the address of the bag, or null.

- **The color is what it tastes of.** `colorOf` (core) takes the first tasting note that has a color: raspberry, peach, honey, cocoa. A flower or a tea counts only when there is no fruit. A decaf is always sage, so that nobody takes the wrong bag in the evening. The shop can choose another one (`product.color`).
- **The bag is cut out once,** by a job, within a minute after a new picture (`cut-out.ts`): the background is what one reaches from the edge of the picture without a jump in color. It works for a bag before a wall or on paper, which is how shops take these pictures. A bag on a shelf in the sun stays as it is, and the app draws a bag in its place.

**Why.** The whole look of the app rests on it. A list of photos with ten different walls looks like ten shops at a flea market. And a color that comes from the taste says something: people find “the raspberry one” again.

**We also looked at**

- *The color from the picture.* Half of all bags are brown paper. Everything would be brown.
- *A service that cuts out anything.* It costs a few cents for each picture, sees the pictures of our shops, and is one more company in the privacy policy. If too many bags cannot be cut out, it can take the place of `cutOut` behind the same port.
- *Asking the shop for a picture without a background.* Nobody has one.

**What follows.** The words of the colors stand in the database, in `core` and in `contracts`, and the app knows what each looks like. A new one needs a migration and a new version of the app. An app that does not know it shows a plain field.
