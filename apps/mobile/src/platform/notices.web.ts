import { fromAddress } from "../look/os";
import type { MayNotify } from "./notices";

/** A browser gets no notices of the app. `?notices=yes|no` shows the pages that depend on it. */
let now: MayNotify = (fromAddress("notices") as MayNotify | null) ?? "not_asked";
export const mayNotify = async (): Promise<MayNotify> => now;
export const askForNotices = async (): Promise<MayNotify> => {
  if (now === "not_asked") now = "yes";
  return now;
};
