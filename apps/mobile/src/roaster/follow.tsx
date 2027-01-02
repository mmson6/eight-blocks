import {
  follow,
  getRoaster,
  joinWaitlist,
  listFollowing,
  type RoasterPage,
  whoAmI,
} from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { useGo } from "@eightblocks/phone/kit/go";
import { say } from "@eightblocks/phone/kit/say";
import { useMe } from "@eightblocks/phone/me/me";
import { feel } from "@eightblocks/phone/platform/feel";
import { useState } from "react";
import { paths } from "../paths";

/** Following a roaster: one press, and after it the sheet where one chooses what to hear (App 3.13). */
export function useFollow(r: Pick<RoasterPage, "slug" | "following" | "name">) {
  const me = useMe();
  const go = useGo();
  const { busy, run } = usePress({ aloud: true });
  const press = () => {
    if (!me) return go(paths.signin(String(paths.roaster(r.slug))));
    if (r.following) return go(paths.hear(r.slug));
    void run(async () => {
      await ask(follow, { params: { shop: r.slug } });
      feel.done();
      await renew(getRoaster, listFollowing, whoAmI);
      go(paths.hear(r.slug));
    });
  };
  return { busy, press, TellMeBack };
}

/** One notice on the day they are back. */
function TellMeBack({ id }: { readonly id: string }) {
  const me = useMe();
  const go = useGo();
  const [told, setTold] = useState(false);
  const { busy, run } = usePress({ aloud: true });
  if (told)
    return (
      <Button kind="soft" icon="check" off>
        You are on the list
      </Button>
    );
  return (
    <Button
      icon="bell"
      busy={busy}
      onPress={() =>
        me
          ? void run(async () => {
              await ask(joinWaitlist, { body: { about: "roastery_back", roasteryId: id } });
              setTold(true);
              say("We will tell you once");
            })
          : go(paths.signin())
      }
    >
      Tell me when they are back
    </Button>
  );
}
