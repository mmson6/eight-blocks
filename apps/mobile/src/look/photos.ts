import type { BrewedAs } from "@eightblocks/contracts";

// Every photo that comes with the app: for the questions, the brew guides and the empty shelf.

const POUR: number = require("../../assets/brew/b-pour.jpg");
const PRESS: number = require("../../assets/brew/b-press.jpg");

export const BREW_PHOTO: Readonly<Record<BrewedAs, number>> = {
  pour_over: POUR,
  v60: POUR,
  chemex: POUR,
  drip: POUR,
  aeropress: PRESS,
  french_press: PRESS,
  espresso: require("../../assets/brew/b-espresso.jpg"),
  cold_brew: require("../../assets/brew/b-cold.jpg"),
};
export const LASTS_PHOTO = {
  7: require("../../assets/moods/counter.jpg") as number,
  14: require("../../assets/moods/cup.jpg") as number,
  30: require("../../assets/moods/shelf.jpg") as number,
} as const;
