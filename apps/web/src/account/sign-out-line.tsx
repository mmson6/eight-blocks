"use client";

import { signOut } from "../browser/sign-in";

export const SignOutLine = () => (
  <button type="button" onClick={() => void signOut("/")}>
    Sign out
  </button>
);
