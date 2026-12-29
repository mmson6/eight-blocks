import type { Href } from "expo-router";
import { makeShared } from "../api/shared";

/** Where somebody was going when they had to sign in first, and with which email. */
export const goingIn = makeShared<{ readonly next: Href | null; readonly email: string }>({
  next: null,
  email: "",
});
