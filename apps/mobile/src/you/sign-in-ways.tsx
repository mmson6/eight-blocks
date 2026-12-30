import { type Account, getAccount, signOutElsewhere } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { auth } from "@eightblocks/phone/api/auth";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Switch } from "@eightblocks/phone/kit/pick";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { setLocksApp, useLocksApp } from "@eightblocks/phone/me/lock";
import { useMe } from "@eightblocks/phone/me/me";
import { askUser } from "@eightblocks/phone/platform/dialog";
import { feel } from "@eightblocks/phone/platform/feel";
import { isMe, ownWay } from "@eightblocks/phone/platform/its-me";
import { knowsPasskeys } from "@eightblocks/phone/platform/passkey";
import { askApple, askGoogle, canAsk } from "@eightblocks/phone/platform/who";
import { useKeys } from "@eightblocks/phone/signin/passkeys";
import * as w from "@eightblocks/words";
import { useEffect, useState } from "react";
import { useAsksToPay } from "../me/may-pay";
import { NeedsAccount } from "../me/needs-account";
import { paths } from "../paths";

const NAME = { apple: "Apple", google: "Google" } as const;

/** How somebody comes in, and where they are in now (App 8.21). A code by email always works. */
export function SignInWaysScreen() {
  const me = useMe();
  const page = useAsk(getAccount, {}, { keep: true, when: Boolean(me) });
  if (me === null) return <NeedsAccount title="Sign-in" />;
  return (
    <Page title="Sign-in" home={paths.settings} onRefresh={page.refetch}>
      <Loaded of={page}>{(a) => <Ways account={a} />}</Loaded>
    </Page>
  );
}

function Ways({ account: a }: { readonly account: Account }) {
  const { busy, wrong, run } = usePress();
  const keys = useKeys(true).data ?? [];
  const connect = (way: "apple" | "google") =>
    void run(
      async () => {
        const letter = await (way === "apple" ? askApple() : askGoogle());
        if (!letter) return;
        const { token, nonce } = letter;
        await auth("/link-social", {
          provider: way,
          idToken: { token, ...(nonce ? { nonce } : {}) },
        });
        await renew(getAccount);
        feel.done();
        say(`${NAME[way]} is connected`);
      },
      (error) =>
        error.code === "no_answer" || error.code === "too_often"
          ? null
          : `${NAME[way]} could not be connected. Maybe it belongs to another account here already.`,
    );
  const endOthers = () =>
    askUser({
      title: "Sign out everywhere else?",
      text: "You stay signed in here. Everywhere else asks for a code again.",
      buttons: [
        { name: "Not now", kind: "cancel" },
        {
          name: "Sign out",
          kind: "danger",
          run: () =>
            void run(async () => {
              await ask(signOutElsewhere, {});
              await renew(getAccount);
              say("You are signed in only here");
            }),
        },
      ],
    });
  return (
    <>
      <Rows>
        {knowsPasskeys() || keys.length > 0 ? (
          <Row
            icon="faceId"
            sign="green"
            title="Passkey"
            sub={
              keys.length > 0
                ? w.list([...new Set(keys.map((k) => k.name || "A passkey"))])
                : "Sign in with a look, without a code"
            }
            to={paths.passkeys}
          />
        ) : null}
        <Row icon="mail" sign="gray" title="Email code" sub={a.email} />
        {a.ways
          .filter(({ way, connected }) => connected || canAsk(way))
          .map(({ way, connected }) => (
            <Row
              key={way}
              icon="person"
              sign={way === "apple" ? "ink" : "gray"}
              title={NAME[way]}
              end={connected ? "Connected" : "Connect"}
              {...(connected ? {} : { onPress: () => connect(way), off: busy })}
            />
          ))}
      </Rows>
      <Wrong>{wrong}</Wrong>
      <AskFirst />
      <Rows note={`Here: ${a.here}`}>
        {a.others.length > 0 ? (
          <Row
            title="Sign out everywhere else"
            sub={placesSay(a.others.map((o) => o.device))}
            onPress={endOthers}
            off={busy}
          />
        ) : (
          <Row title="You are signed in only here" />
        )}
      </Rows>
    </>
  );
}

/** Whether the phone looks who it is. It stays on this phone, and we never get a face or a finger. */
function AskFirst() {
  const [way, setWay] = useState<string | null>(null);
  const [locks] = useLocksApp();
  const [asks, setAsks] = useAsksToPay();
  useEffect(() => void ownWay().then(setWay), []);
  if (!way) return null;
  return (
    <Rows note={`${w.sentence(way)} stays on your phone. We never get it.`}>
      <Row
        title={`Ask for ${way} to open`}
        control={
          <Switch label={`Ask for ${way} to open`} on={locks} onChange={(on) => void setLocksApp(on)} />
        }
      />
      <Row
        title="Ask before paying"
        sub="With a card that you keep"
        control={
          <Switch
            label="Ask before paying"
            on={asks}
            onChange={(on) => {
              feel.tick();
              if (on) setAsks(true);
              else void isMe("To pay without asking").then((is) => is && setAsks(false));
            }}
          />
        }
      />
    </Rows>
  );
}

/** "Chrome on a Mac and an iPhone", "5 other places" */
export function placesSay(devices: readonly string[]): string {
  const known = [...new Set(devices.map((d) => (d === "A browser" ? "another browser" : d)))];
  return known.length > 3 ? `${devices.length} other places` : w.sentence(w.list(known));
}
