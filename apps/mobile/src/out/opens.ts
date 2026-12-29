import Constants from "expo-constants";

export const SCHEME = [Constants.expoConfig?.scheme].flat()[0] ?? "eightblocks";
/** Every part of the phone opens our pages with this. A page of the website after it is the same page in the app (src/from-outside.ts). */
export const opens = (page: string): string => `${SCHEME}://open${page}`;
