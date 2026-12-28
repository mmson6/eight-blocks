/** Photos that come with the app, for the questions and the brew guides. */
export const BREW_PHOTO = {
  pour_over: require("../../assets/brew/b-pour.jpg") as number,
  espresso: require("../../assets/brew/b-espresso.jpg") as number,
  french_press: require("../../assets/brew/b-press.jpg") as number,
  cold_brew: require("../../assets/brew/b-cold.jpg") as number,
} as const;
export const LASTS_PHOTO = {
  7: require("../../assets/moods/counter.jpg") as number,
  14: require("../../assets/moods/cup.jpg") as number,
  30: require("../../assets/moods/shelf.jpg") as number,
} as const;
