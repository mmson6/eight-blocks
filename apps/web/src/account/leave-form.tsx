"use client";

import { deleteAccount, type InputOf } from "@eightblocks/contracts";
import { Button, ButtonLink, Choices, Muted, Stack } from "@eightblocks/ui";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

type Because = NonNullable<InputOf<typeof deleteAccount>["body"]["because"]>;
const WHY: readonly { readonly value: Because; readonly title: string }[] = [
  { value: "buys_elsewhere", title: "I buy coffee somewhere else" },
  { value: "too_many_messages", title: "Too many emails" },
  { value: "too_expensive", title: "It is too expensive" },
  { value: "no_roaster_near", title: "No roaster near me" },
  { value: "second_account", title: "I made a second account" },
];

/** The last step. There is nothing after it to change one's mind, so the page says what goes and what stays. */
export function LeaveForm() {
  const { busy, wrong, run } = useCall();
  const [because, setBecause] = useState<Because | null>(null);
  return (
    <Stack gap={24}>
      <Choices
        name="because"
        legend={
          <>
            Why are you leaving? <Muted size={14}>Optional</Muted>
          </>
        }
        value={because}
        onChange={setBecause}
        options={WHY}
      />
      <Wrong>{wrong}</Wrong>
      <Stack gap={10}>
        <Button
          look="danger"
          full
          busy={busy}
          onClick={() =>
            void run(
              async () => {
                await askApi(deleteAccount, { body: { because } });
                // A fresh load, so nothing of this person stays in the window.
                window.location.assign(paths.left);
              },
              (error) =>
                error.code === "changed_meanwhile"
                  ? "Your bank is looking at a payment of yours right now. Please try again in a few minutes."
                  : null,
            )
          }
        >
          Delete my account
        </Button>
        <ButtonLink look="second" full to={paths.account}>
          Keep my account
        </ButtonLink>
        <ButtonLink look="second" full to={paths.emails}>
          Just stop the emails
        </ButtonLink>
      </Stack>
    </Stack>
  );
}
