import Constants from "expo-constants";

export const SCHEME = [Constants.expoConfig?.scheme].flat()[0] ?? "eightblocksroasters";
/** Widgets, the menu of our icon and Siri open a page with this (src/from-outside.ts). `shop`: it is about this one of several. */
export const opens = (page: string, shop?: string): string =>
  `${SCHEME}://open${page}${shop ? `?shop=${shop}` : ""}`;
