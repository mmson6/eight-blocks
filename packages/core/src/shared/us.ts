/** Where we sit. It says when one of us answers, and what day it is for somebody of whom we know no city. */
export const OUR_TIME_ZONE = "America/Chicago";

/** The time zones of the country, for a new city (Web 10.16). */
export const TIME_ZONES: readonly { readonly id: string; readonly name: string }[] = [
  { id: "America/New_York", name: "Eastern" },
  { id: "America/Chicago", name: "Central" },
  { id: "America/Denver", name: "Mountain" },
  { id: "America/Phoenix", name: "Arizona" },
  { id: "America/Los_Angeles", name: "Pacific" },
  { id: "America/Anchorage", name: "Alaska" },
  { id: "Pacific/Honolulu", name: "Hawaii" },
];
