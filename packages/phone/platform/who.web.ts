import { fromAddress, isIphone } from "../look/os";
import type { Letter } from "./who";

/** The questions of the phone are not in a browser. There a code by email is the way in. `?ways=yes` shows the buttons, for a picture. */
const shows = fromAddress("ways") === "yes";
export const canAsk = (way: "apple" | "google"): boolean => shows && (way === "google" || isIphone);
export const askApple = async (): Promise<Letter | null> => null;
export const askGoogle = async (): Promise<Letter | null> => null;
export const forgetGoogle = async (): Promise<void> => undefined;
