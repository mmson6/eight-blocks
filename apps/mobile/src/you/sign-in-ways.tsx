import { type Account, getAccount, signOutElsewhere } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { ask } from "../api/ask";
import { auth } from "../api/auth";
import { renew, useAsk } from "../api/query";
import { usePress } from "../api/use-press";
import { Wrong } from "../kit/field";
import { Loaded } from "../kit/loaded";
import { Page } from "../kit/page";
import { Row, Rows } from "../kit/rows";
import { say } from "../kit/say";
import { NeedsAccount } from "../me/needs-account";
import { useMe } from "../me/visitor";
import { paths } from "../paths";
import { askUser } from "../platform/dialog";
import { feel } from "../platform/feel";
import { askApple, askGoogle, canAsk } from "../platform/who";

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

/** "Chrome on a Mac and an iPhone", "5 other places" */
export function placesSay(devices: readonly string[]): string {
  const known = [...new Set(devices.map((d) => (d === "A browser" ? "another browser" : d)))];
  return known.length > 3 ? `${devices.length} other places` : w.sentence(w.list(known));
}
