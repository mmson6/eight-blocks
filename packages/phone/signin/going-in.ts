import type { Href } from "expo-router";
import { makeShared } from "../api/shared";

/** Where somebody was going when they had to sign in first, and with which email. `byCode`: they had to wait for an email to come in. */
export const goingIn = makeShared<{
  readonly next: Href | null;
  readonly email: string;
  readonly byCode: boolean;
}>({
  next: null,
  email: "",
  byCode: false,
});
