// The three questions, and what we say about an answer (Web 12.3 and 12.4, App 1.8 to 1.11).

export const BREW_WAYS = {
  pour_over: ["Pour-over or drip", "Clean and light"],
  espresso: ["Espresso", "Short and strong"],
  french_press: ["French press", "Heavy and rich"],
  cold_brew: ["Cold brew", "Smooth, low acid"],
} as const;

export const TASTE_ANSWERS = {
  fruity_bright: ["Fruity and bright", "Berries, citrus, flowers"],
  chocolate_nutty: ["Chocolate and nutty", "Cocoa, hazelnut, caramel"],
  bold_dark: ["Bold and dark", "Dark chocolate, smoke"],
} as const;

/** Days that a 12 oz bag lasts. */
export const BAG_LASTS = {
  7: ["About a week", "We share it, or drink a lot"],
  14: ["Two weeks", "A cup or two a day"],
  30: ["A month or more", "Now and then"],
} as const;

/** How such coffee is, and how people drink it. */
export const TASTE_SAYS = {
  fruity_bright: "Light roasts, black or with a splash of milk.",
  chocolate_nutty: "Medium roasts, easy to drink every day, with milk or without.",
  bold_dark: "Dark roasts with a full body. They hold their own in milk.",
} as const;

/** "From your answers and your last orders" */
export const TASTE_FROM = {
  answers: "from your answers",
  orders: "from your last orders",
  both: "from your answers and your last orders",
} as const;

/** 17 days are "about two weeks". */
export const bagLasts = (days: number): string =>
  days <= 10
    ? "about a week"
    : days <= 18
      ? "about two weeks"
      : days <= 25
        ? "about three weeks"
        : "a month or more";
