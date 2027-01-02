"use client";

import { endFriendLink, makeFriendLink, type Order } from "@eightblocks/contracts";
import { Button, ButtonLink, Field, Muted, P, Panel, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { useCall } from "../browser/use-call";
import { paths } from "../paths";

/** Somebody else picks it up. They get a page of their own with the name, the code and the way there (App C.8). */
export function FriendForm({ order: o }: { readonly order: Order }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [link, setLink] = useState("");
  const [done, setDone] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const params = { number: o.number };
  const send = (event: FormEvent) => {
    event.preventDefault();
    const to = email.trim();
    if (!w.isEmail(to)) return setWrong("Type an email, like name@example.com.");
    void run(async () => {
      await askApi(makeFriendLink, { params, body: { email: to } });
      setDone(`We sent the way there and the code to ${to}.`);
      setLink("");
      setEmail("");
      router.refresh();
    });
  };
  const make = () =>
    run(async () => {
      const { url } = await askApi(makeFriendLink, { params, body: {} });
      setLink(url);
      // Some browsers want a press of their own for it. Then they copy it from the page.
      const copied = await navigator.clipboard.writeText(url).then(
        () => true,
        () => false,
      );
      setDone(copied ? "The link is copied. Send it to your friend." : "Send this link to your friend.");
      router.refresh();
    });
  const end = () =>
    run(async () => {
      await askApi(endFriendLink, { params });
      setDone("");
      setLink("");
      router.refresh();
    });
  return (
    <Stack gap={24}>
      {o.friend ? (
        <Panel>
          <Stack gap={12}>
            <Text as="p" strong size={18}>
              {o.friend.email ? `${o.friend.email} has a link` : "Your friend has a link"}
            </Text>
            <P>
              Since {w.dayAndTime(o.friend.since, o.shop.timeZone, o.today)}. A new link ends the old one, and
              after the pickup it ends by itself.
            </P>
            <div>
              <Button look="second" busy={busy} onClick={end}>
                I pick it up myself
              </Button>
            </div>
          </Stack>
        </Panel>
      ) : null}
      <form onSubmit={send} noValidate className="stack" style={{ gap: 16 }}>
        <Field
          label={o.friend ? "Send it to somebody else" : "Their email"}
          type="email"
          name="friend"
          inputMode="email"
          value={email}
          wrong={wrong}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Button type="submit" full="phone" busy={busy}>
          Send
        </Button>
      </form>
      <Stack gap={10}>
        <Text as="p">Or send it yourself, in a message.</Text>
        <div>
          <Button look="second" full="phone" busy={busy} onClick={make}>
            Copy a link
          </Button>
        </div>
        {link ? <Muted className="breaks">{link}</Muted> : null}
      </Stack>
      <div role="status">{done ? <Text as="p">{done}</Text> : null}</div>
      <ButtonLink look="second" full="phone" to={paths.order(o.number)}>
        Back to my order
      </ButtonLink>
    </Stack>
  );
}
