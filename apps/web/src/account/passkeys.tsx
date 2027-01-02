"use client";

import { Button, Muted, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useEffect, useState } from "react";
import {
  dropPasskey,
  knowsPasskeys,
  listPasskeys,
  makePasskey,
  type Passkey,
  passkeyWords,
} from "../browser/passkey";
import { signOut } from "../browser/sign-in";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

/** The list only comes once the page is in the browser, so the day is that of whoever looks. */
const dayHere = (at: string) => w.dayAt(at, Intl.DateTimeFormat().resolvedOptions().timeZone);

/**
 * The passkeys of an account (Web 4.3, App 8.21): on which devices a look or a finger is enough. `here`: "Chrome on a Mac". Under this name the next
 * one stands in the list, so that somebody knows which one belongs to a computer that is gone.
 */
export function Passkeys({ email, here }: { readonly email: string; readonly here: string }) {
  const [keys, setKeys] = useState<readonly Passkey[]>([]);
  const [canMake, setCanMake] = useState(false);
  const [isOld, setIsOld] = useState(false);
  const { busy, wrong, run } = useCall();
  const load = () => listPasskeys().then(setKeys);
  useEffect(() => {
    setCanMake(knowsPasskeys());
    // Without a list there is still the button.
    void listPasskeys().then(setKeys, () => undefined);
  }, []);
  const make = () =>
    run(
      async () => {
        await makePasskey(here);
        await load();
      },
      (error) => {
        if (error.code === "SESSION_NOT_FRESH") setIsOld(true);
        return error.code === "SESSION_NOT_FRESH" ? " " : passkeyWords(error);
      },
    );
  const drop = (id: string) =>
    run(async () => {
      await dropPasskey(id);
      await load();
    });
  if (isOld)
    return (
      <Stack gap={10}>
        <Text>
          You have been signed in here for a while. Sign in once more with a code. Then we know that nobody
          else adds a passkey to your account.
        </Text>
        <div>
          <Button
            look="second"
            small
            busy={busy}
            onClick={() => void run(() => signOut(paths.signIn(paths.account, email)))}
          >
            Sign in once more
          </Button>
        </div>
      </Stack>
    );
  return (
    <Stack gap={6}>
      {keys.map((k) => (
        <div key={k.id}>
          {k.name || "A passkey"}, <Muted>since {w.day(dayHere(k.createdAt))}</Muted>{" "}
          <button
            type="button"
            className="link"
            aria-busy={busy || undefined}
            onClick={() => void drop(k.id)}
          >
            Remove<span className="sr-only"> the passkey {k.name}</span>
          </button>
        </div>
      ))}
      {canMake ? (
        <div>
          <button type="button" className="link" aria-busy={busy || undefined} onClick={() => void make()}>
            {keys.length > 0 ? "Add one for this device" : "Sign in here without a code from now on"}
          </button>
        </div>
      ) : keys.length === 0 ? (
        "Not on this browser"
      ) : null}
      <Wrong>{wrong.trim()}</Wrong>
    </Stack>
  );
}
