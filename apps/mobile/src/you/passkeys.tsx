import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { byOs } from "@eightblocks/phone/look/os";
import { useMe } from "@eightblocks/phone/me/me";
import { askUser } from "@eightblocks/phone/platform/dialog";
import { feel } from "@eightblocks/phone/platform/feel";
import { zoneHere } from "@eightblocks/phone/platform/now";
import { knowsPasskeys } from "@eightblocks/phone/platform/passkey";
import { goingIn } from "@eightblocks/phone/signin/going-in";
import {
  dropKey,
  keyName,
  keyTrouble,
  makeKeyHere,
  type Passkey,
  renewKeys,
  useKeys,
} from "@eightblocks/phone/signin/passkeys";
import { useEmailCode } from "@eightblocks/phone/signin/use-email-code";
import * as w from "@eightblocks/words";
import { NeedsAccount } from "../me/needs-account";
import { paths } from "../paths";

/** The keys of this account (App 8.21). Whoever loses a phone takes its key away here, or on the website. */
export function PasskeysScreen() {
  const me = useMe();
  const page = useKeys(Boolean(me));
  const go = useGo();
  const code = useEmailCode();
  const { busy, wrong, run } = usePress();
  if (me === null) return <NeedsAccount title="Passkeys" />;

  const sendCode = async (email: string) => {
    if (!(await code.send(email))) return;
    goingIn.set({ next: paths.passkeys });
    go(paths.signinCode);
  };
  const add = () =>
    void run(async () => {
      const is = await makeKeyHere(keyName());
      if (is === "made") {
        await renewKeys();
        feel.done();
        say("Saved. Next time you need no code");
      }
      if (is === "sign_in_first" && me)
        askUser({
          title: "First a code by email",
          text: "You have been signed in here for a while. With the code we know that nobody else saves a passkey for your account.",
          buttons: [
            { name: "Not now", kind: "cancel" },
            { name: "Email me a code", run: () => void sendCode(me.email) },
          ],
        });
    }, keyTrouble);
  const remove = (key: Passkey) =>
    askUser({
      title: "Remove this passkey?",
      text: "Nobody can sign in with it any more. The phone itself may still show it. You can delete it there, too.",
      buttons: [
        { name: "Keep it", kind: "cancel" },
        {
          name: "Remove",
          kind: "danger",
          run: () =>
            void run(async () => {
              await dropKey(key.id);
              await renewKeys();
              say("Removed");
            }),
        },
      ],
    });
  return (
    <Page title="Passkeys" home={paths.signInWays} onRefresh={page.refetch}>
      <Loaded of={page}>
        {(keys) =>
          keys.length === 0 ? (
            <Card p={20} gap={10}>
              <T k="coffee">None yet.</T>
              <T k="body" tone="soft">
                With a passkey you sign in with a look or a finger, and wait for no code.
              </T>
            </Card>
          ) : (
            <Rows note="A code by email always works as well.">
              {keys.map((key) => (
                <Row
                  key={key.id}
                  icon="key"
                  sign="green"
                  title={key.name || "A passkey"}
                  sub={`Since ${w.day(w.dayAt(key.createdAt, zoneHere()))}`}
                  end="Remove"
                  onPress={() => remove(key)}
                  off={busy}
                />
              ))}
            </Rows>
          )
        }
      </Loaded>
      {page.data && knowsPasskeys() ? (
        <Button kind={page.data.length === 0 ? "main" : "soft"} onPress={add} busy={busy || code.busy}>
          {byOs("Save one on this iPhone", "Save one on this phone")}
        </Button>
      ) : null}
      <Wrong>{wrong ?? code.wrong}</Wrong>
    </Page>
  );
}
