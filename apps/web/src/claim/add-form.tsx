"use client";

import { suggestRoastery } from "@eightblocks/contracts";
import { Button, ButtonLink, Field, Grid, Inline, P, Stack, ToolTitle } from "@eightblocks/ui";
import { type FormEvent, useState } from "react";
import { isEmail } from "../account/use-email-code";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

/** A roastery that is not in the list yet. One of us looks and makes the page (Web 6.13). */
export function AddRoastery({
  market,
  me,
}: {
  readonly market: string;
  readonly me: { readonly name: string; readonly email: string } | null;
}) {
  const [f, setF] = useState({
    name: "",
    address: "",
    web: "",
    personName: me?.name ?? "",
    email: me?.email ?? "",
  });
  const [done, setDone] = useState(false);
  const { busy, wrong, setWrong, run } = useCall();
  const typed = (key: keyof typeof f) => ({
    value: f[key],
    onChange: (e: { readonly target: { readonly value: string } }) => {
      setF({ ...f, [key]: e.target.value });
      setWrong("");
    },
  });
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (f.name.trim().length < 2) return setWrong("Type the name of the roastery.");
    if (f.address.trim().length < 5) return setWrong("Type the address where you roast.");
    if (f.personName.trim() === "") return setWrong("Type your name.");
    if (!isEmail(f.email)) return setWrong("Type your email, like name@example.com.");
    void run(async () => {
      await askApi(suggestRoastery, {
        body: {
          ...f,
          name: f.name.trim(),
          address: f.address.trim(),
          email: f.email.trim(),
          web: f.web.trim() || null,
        },
      });
      setDone(true);
      window.scrollTo({ top: 0 });
    });
  };
  if (done) {
    return (
      <Stack gap={24}>
        <Stack gap={8}>
          <ToolTitle>We look at it</ToolTitle>
          <P size={17}>
            You get an email within a day. Then {f.name.trim()} has a page here, and you can claim it and set
            it up.
          </P>
        </Stack>
        <div>
          <ButtonLink look="second" to={paths.roasters(market)}>
            See who is here
          </ButtonLink>
        </div>
      </Stack>
    );
  }
  return (
    <form onSubmit={send} noValidate>
      <Stack gap={[24, 36]}>
        <Stack gap={8}>
          <ToolTitle>Add your roastery</ToolTitle>
          <P size={17}>We check it within a day, then you can claim it and set it up.</P>
        </Stack>
        <Field label="Roastery name" autoComplete="organization" maxLength={80} {...typed("name")} />
        <Field
          label="Address where you roast"
          autoComplete="street-address"
          maxLength={200}
          placeholder="Street, city, state and ZIP code"
          help={
            <>
              A licensed commercial space. <Inline to={paths.claim("home")}>Roasting at home?</Inline>
            </>
          }
          {...typed("address")}
        />
        <Field label="Website or Instagram" optional maxLength={200} {...typed("web")} />
        <Grid cols={[1, 2]} gap={18}>
          <Field label="Your name" autoComplete="name" maxLength={80} {...typed("personName")} />
          <Field label="Your email" type="email" inputMode="email" autoComplete="email" {...typed("email")} />
        </Grid>
        <Wrong>{wrong}</Wrong>
        <Button type="submit" full="phone" busy={busy}>
          Send
        </Button>
      </Stack>
    </form>
  );
}
