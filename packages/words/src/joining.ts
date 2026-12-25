import { count } from "./base";

/** The seven steps from a page to a shop (Web 6.5, 5.39), and how long each of them takes. */
export const SETUP_STEPS = {
  business: { name: "Business details", minutes: 10 },
  coffees: { name: "Coffees", minutes: 10 },
  roast_days: { name: "Roast days", minutes: 2 },
  ways: { name: "Pickup and shipping", minutes: 2 },
  page: { name: "Photos and story", minutes: 5 },
  agreement: { name: "Agreement", minutes: 5 },
  bank: { name: "Bank account", minutes: 10 },
} as const;
export type SetupStepWord = keyof typeof SETUP_STEPS;
export const setupMinutes = (step: SetupStepWord): string => count(SETUP_STEPS[step].minutes, "minute");
