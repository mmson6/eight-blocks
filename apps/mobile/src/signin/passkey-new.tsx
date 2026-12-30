import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Icon } from "@eightblocks/phone/kit/icon";
import { Page } from "@eightblocks/phone/kit/page";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { feel } from "@eightblocks/phone/platform/feel";
import { ownWay } from "@eightblocks/phone/platform/its-me";
import { keyName, keyTrouble, makeKeyHere } from "@eightblocks/phone/signin/passkeys";
import { useEffect, useState } from "react";
import { paths } from "../paths";
import { useArrive } from "./go-in";

/** "Next time, just look at it" (App 1.19): once on each phone, for somebody who has come in with a code. */
export function PasskeyNewScreen() {
  const { c } = useLook();
  const arrive = useArrive();
  const { busy, wrong, run } = usePress();
  const [way, setWay] = useState<string | null>(null);
  useEffect(() => void ownWay().then(setWay), []);
  const looks = way !== null && /face/i.test(way);
  const save = () =>
    void run(async () => {
      if ((await makeKeyHere(keyName())) !== "made") return;
      feel.done();
      say("Saved. Next time you need no code");
      await arrive();
    }, keyTrouble);
  return (
    <Page leave="none" home={paths.today}>
      <Box gap={18} pt={byOs(28, 16)}>
        <Box
          at="center"
          bg={c.paleBlue}
          round={22}
          style={{ width: 76, height: 76, justifyContent: "center", alignSelf: "flex-start" }}
        >
          <Icon name={looks ? "faceId" : "key"} size={34} color={c.onPaleBlue} />
        </Box>
        <T k="h1">{looks ? "Next time,\njust look at it." : "Next time,\njust touch it."}</T>
        <T k="body" tone="soft">
          {`Save a passkey and sign in with ${way ?? byOs("your passcode", "your screen lock")}. ${byOs(
            "It works on your other Apple devices, too.",
            "It works on your other Android devices, too.",
          )}`}
        </T>
      </Box>
      <Wrong>{wrong}</Wrong>
      <Box gap={12} style={{ marginTop: "auto" }}>
        <Button onPress={save} busy={busy}>
          Save a passkey
        </Button>
        <Button kind="plain" onPress={() => void arrive()}>
          Not now
        </Button>
      </Box>
    </Page>
  );
}
