"use client";

import { signEveryoneOut } from "@eightblocks/contracts";
import { Button, ButtonLink, P, Stack, ToolTitle } from "@eightblocks/ui";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

/** "No, sign everyone out", from the email about a new sign-in (Web 5.25). */
export function EveryoneOut({ token }: { readonly token: string }) {
  const { busy, wrong, run } = useCall();
  const [done, setDone] = useState(false);
  if (done) {
    return (
      <>
        <Stack gap={10}>
          <ToolTitle>Everybody is out.</ToolTitle>
          <P size={17}>
            Whoever wants in needs a code from your mailbox now. If somebody else can read your email, change
            its password first.
          </P>
        </Stack>
        <ButtonLink full to={paths.signIn(paths.account)}>
          Sign in
        </ButtonLink>
      </>
    );
  }
  return (
    <>
      <Stack gap={10}>
        <ToolTitle>Sign everyone out?</ToolTitle>
        <P size={17}>
          On every phone and computer, also on yours. Your passkeys go as well. Your orders go on as they are.
        </P>
      </Stack>
      <Wrong>{wrong}</Wrong>
      <Stack gap={10}>
        <Button
          full
          busy={busy}
          onClick={() =>
            void run(
              async () => {
                await askApi(signEveryoneOut, { params: { token } });
                setDone(true);
              },
              (error) =>
                error.code === "not_found" || error.code === "code_ended"
                  ? "This link no longer works. Sign in, and press “Sign out everywhere else” in your account."
                  : null,
            )
          }
        >
          Sign everyone out
        </Button>
        <ButtonLink look="second" full to={paths.account}>
          It was me
        </ButtonLink>
      </Stack>
    </>
  );
}
