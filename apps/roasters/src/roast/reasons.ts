/** Why a shop cannot keep a day. The customer reads it like this. */
export const REASONS = [
  { key: "repair", says: "The roaster broke down" },
  { key: "illness", says: "Somebody is ill" },
  { key: "green_late", says: "The green coffee is late" },
  { key: "bad_batch", says: "That batch did not turn out well" },
  { key: "other", says: "Something else" },
] as const;
export type Reason = (typeof REASONS)[number]["key"];
