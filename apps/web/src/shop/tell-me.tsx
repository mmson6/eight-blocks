"use client";

import { joinWaitlist } from "@eightblocks/contracts";
import { Button, Field, Text } from "@eightblocks/ui";
import { isEmail } from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi, wentWrong } from "../browser/api";

type Wish =
  | { readonly about: "product_back"; readonly productId: string }
  | { readonly about: "roastery_back"; readonly roasteryId: string }
  | { readonly about: "listing_opens"; readonly listing: string }
  | { readonly about: "home_roaster" }
  | {
      readonly about: "area_opens" | "region_ships" | "search_match";
      readonly words: string;
      readonly market: string;
    };

/** "Tell me when": one field and a button. Who is signed in only presses the button. */
export function TellMe({
  wish,
  button,
  email: known,
  to,
}: {
  readonly wish: Wish;
  readonly button: string;
  /** The address of who is signed in. */
  readonly email: string | null;
  /** The page that says "We will tell you." */
  readonly to: string;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [wrong, setWrong] = useState("");
  const [busy, setBusy] = useState(false);

  async function send(event: FormEvent) {
    event.preventDefault();
    const address = (known ?? email).trim();
    if (!isEmail(address)) {
      setWrong("Type your email, like name@example.com.");
      return;
    }
    setBusy(true);
    setWrong("");
    try {
      await askApi(joinWaitlist, { body: { ...wish, email: address } });
      router.push(to);
    } catch (error) {
      setWrong(wentWrong(error));
      setBusy(false);
    }
  }

  return (
    <form className="tell-me" onSubmit={send} noValidate>
      {known ? (
        <Text as="p" className="tell-me__field">
          We write to {known}.
        </Text>
      ) : (
        <Field
          label="Email"
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          wrong={wrong}
          className="tell-me__field"
        />
      )}
      <Button type="submit" busy={busy} full="phone" className="tell-me__button">
        {button}
      </Button>
      {known && wrong ? (
        <Text as="p" tone="error">
          {wrong}
        </Text>
      ) : null}
    </form>
  );
}
