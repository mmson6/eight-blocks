import type { Letter } from "./who";

/** The questions of the phone are not in a browser. There a code by email is the way in. */
export const canAsk = (_way: "apple" | "google"): boolean => false;
export const askApple = async (): Promise<Letter | null> => null;
export const askGoogle = async (): Promise<Letter | null> => null;
export const forgetGoogle = async (): Promise<void> => undefined;
