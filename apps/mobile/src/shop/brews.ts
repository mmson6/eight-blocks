import type { CoffeePage } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

export type Brew = CoffeePage["brews"][number];
type Method = Brew["method"];

const POUR: number = require("../../assets/brew/b-pour.jpg");
const ESPRESSO: number = require("../../assets/brew/b-espresso.jpg");
const PRESS: number = require("../../assets/brew/b-press.jpg");
const COLD: number = require("../../assets/brew/b-cold.jpg");

export const BREW_PICTURE: Readonly<Record<Method, number>> = {
  v60: POUR,
  chemex: POUR,
  drip: POUR,
  aeropress: PRESS,
  french_press: PRESS,
  espresso: ESPRESSO,
  cold_brew: COLD,
};

export const BREW_NAME: Readonly<Record<Method, string>> = {
  v60: "Pour-over",
  chemex: "Chemex",
  drip: "Drip",
  aeropress: "AeroPress",
  french_press: "French press",
  espresso: "Espresso",
  cold_brew: "Cold brew",
};

/** The end of the last step, as the shop wrote it down. */
export const brewSeconds = (b: Brew): number => b.steps.at(-1)?.at ?? 0;

/** "Pour-over, 15 g to 250 g, 2:45" */
export const brewSays = (b: Brew): string =>
  [
    BREW_NAME[b.method],
    `${b.coffeeGrams} g to ${b.waterGrams} g`,
    brewSeconds(b) > 0 ? w.minutesAndSeconds(brewSeconds(b)) : null,
  ]
    .filter(Boolean)
    .join(", ");
