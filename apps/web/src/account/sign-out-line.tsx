"use client";

import { useSignOut } from "./sign-out";

/** The same as a line of a menu, or as a link below a form. */
export function SignOutLine({ to, className }: { readonly to?: string; readonly className?: string }) {
  const s = useSignOut(to);
  return (
    <>
      <button type="button" className={className} onClick={s.go}>
        {s.words}
      </button>
      {s.alert}
    </>
  );
}
