"use client";

import { followByEmail, openShopLink } from "@eightblocks/contracts";
import { Button, Field, Stack, Text } from "@eightblocks/ui";
import { isEmail } from "@eightblocks/words";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { askApi, wentWrong } from "../browser/api";
import { untilHeard } from "../browser/until-heard";

/** Tells the server that this browser came through the shop's own code, so its orders cost the shop no fee. */
export function RememberShop({ name, how }: { readonly name: string; readonly how: "qr" | "link" }) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    void untilHeard(() => askApi(openShopLink, { params: { name }, body: { how } }));
  }, [name, how]);
  return null;
}

/** "Hear before each roast", with only an email (Web 1.12). */
export function FollowByEmail({ shop }: { readonly shop: string }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"typing" | "busy" | "done">("typing");
  const [wrong, setWrong] = useState("");
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!isEmail(email.trim())) {
      setWrong("Type your email, like name@example.com.");
      return;
    }
    setState("busy");
    try {
      await askApi(followByEmail, { params: { shop }, body: { email: email.trim() } });
      setState("done");
    } catch (error) {
      setWrong(wentWrong(error));
      setState("typing");
    }
  }
  if (state === "done") {
    return (
      <Text as="p" strong role="status">
        Done. You hear from them before the next roast.
      </Text>
    );
  }
  return (
    <form onSubmit={send} noValidate>
      <Stack gap={14}>
        <Field
          label="Email"
          type="email"
          name="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          wrong={wrong}
        />
        <Button type="submit" look="second" full busy={state === "busy"}>
          Email me
        </Button>
      </Stack>
    </form>
  );
}
