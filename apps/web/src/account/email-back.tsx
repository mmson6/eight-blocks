"use client";

import { type ApiError, takeEmailBack } from "@eightblocks/contracts";
import { TAKE_EMAIL_BACK_DAYS } from "@eightblocks/core/live";
import { Button, ButtonLink, P, Stack, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

/** "Change it back" (Web 5.44). Opening the page does nothing, because mail programs open links by themselves. */
export function EmailBack({
  token,
  from,
  to,
  state,
}: {
  readonly token: string;
  readonly from: string;
  readonly to: string;
  readonly state: "open" | "undone" | "too_late";
}) {
  const { busy, wrong, run } = useCall();
  const [now, setNow] = useState(state);
  if (now === "undone") {
    return (
      <>
        <Stack gap={10}>
          <ToolTitle>It is {from} again.</ToolTitle>
          <P size={17}>
            We signed everybody out of your account. Sign in with a code to this address. Did somebody get
            into your mailbox, too? Then change its password first.
          </P>
        </Stack>
        <ButtonLink full to={paths.signIn(paths.account)}>
          Sign in
        </ButtonLink>
      </>
    );
  }
  if (now === "too_late") {
    return (
      <>
        <Stack gap={10}>
          <ToolTitle>{w.sentence(w.daysLong(TAKE_EMAIL_BACK_DAYS))} are over</ToolTitle>
          <P size={17}>
            This account uses {to} now, and this link cannot change it anymore. If that was not you, write to
            us from {from}. A person looks at it.
          </P>
        </Stack>
        <ButtonLink full to={paths.talk}>
          Write to us
        </ButtonLink>
      </>
    );
  }
  return (
    <>
      <Stack gap={10}>
        <ToolTitle>Change it back?</ToolTitle>
        <P size={17}>
          Your account uses {to} now. We change it back to {from} and sign everybody out, also you.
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
                await askApi(takeEmailBack, { params: { token } });
                setNow("undone");
              },
              (error: ApiError) =>
                error.code === "changed_meanwhile"
                  ? `${from} has an account of its own by now. Write to us, and a person puts it right.`
                  : null,
            )
          }
        >
          Change it back
        </Button>
        <ButtonLink look="second" full to={paths.home}>
          It was me
        </ButtonLink>
      </Stack>
    </>
  );
}
