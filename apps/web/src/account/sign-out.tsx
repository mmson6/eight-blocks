"use client";

import { Button, type ButtonLook } from "@eightblocks/ui";
import { type ReactNode, useState } from "react";
import { signOut } from "../browser/sign-in";

/** The button, and what stands on it. If it did not work, it says so itself: there is no other place for it in a menu. */
export function useSignOut(to = "/", words: ReactNode = "Sign out") {
  const [state, setState] = useState<"ready" | "busy" | "failed">("ready");
  return {
    busy: state === "busy",
    go: () => {
      if (state === "busy") return;
      setState("busy");
      signOut(to).catch(() => setState("failed"));
    },
    words: state === "failed" ? "You are still signed in. Try again" : words,
    /** For a screen reader, which does not hear when a button gets another name. */
    alert: (
      <span role="alert" className="sr-only">
        {state === "failed" ? "You are still signed in." : ""}
      </span>
    ),
  };
}

export function SignOut({
  look = "second",
  full = "phone",
  to,
  children,
}: Pick<ButtonLook, "look" | "full"> & { readonly to?: string; readonly children?: ReactNode }) {
  const s = useSignOut(to, children);
  return (
    <>
      <Button look={look} full={full} busy={s.busy} onClick={s.go}>
        {s.words}
      </Button>
      {s.alert}
    </>
  );
}
