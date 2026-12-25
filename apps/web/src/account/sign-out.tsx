"use client";

import { Button, type ButtonLook } from "@hereabouts/ui";
import { signOut } from "../browser/sign-in";

export const SignOut = ({ look = "second", full = "phone" }: Pick<ButtonLook, "look" | "full">) => (
  <Button look={look} full={full} onClick={() => void signOut("/")}>
    Sign out
  </Button>
);
