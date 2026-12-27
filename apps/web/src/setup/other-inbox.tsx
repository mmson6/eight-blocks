"use client";

import { Button, P, Stack } from "@eightblocks/ui";
import { signOut } from "../browser/sign-in";
import { useCall, Wrong } from "../browser/use-call";

/** The button went to one inbox, and somebody else is signed in here. */
export function OtherInbox({
  to,
  me,
  next,
}: {
  readonly to: string;
  readonly me: string;
  /** Where to go after signing out. */
  readonly next: string;
}) {
  const { busy, wrong, run } = useCall();
  return (
    <Stack gap={20}>
      <P size={17}>
        Our email went to <strong className="t--break">{to}</strong>, and you are signed in as{" "}
        <strong className="t--break">{me}</strong>.
      </P>
      <Wrong>{wrong}</Wrong>
      <div>
        <Button busy={busy} full="phone" onClick={() => void run(() => signOut(next))}>
          Go on with the other address
        </Button>
      </div>
    </Stack>
  );
}
