import {
  follow,
  getRoaster,
  joinWaitlist,
  listFollowing,
  type RoasterPage,
  whoAmI,
} from "@eightblocks/contracts";
import { useState } from "react";
import { ask } from "../api/ask";
import { renew } from "../api/query";
import { usePress } from "../api/use-press";
import { Button } from "../kit/button";
import { useGo } from "../kit/go";
import { say } from "../kit/say";
import { useMe } from "../me/visitor";
import { paths } from "../paths";
import { feel } from "../platform/feel";

/** Following a roaster: one press, and after it the sheet where one chooses what to hear (App 3.13). */
export function useFollow(r: Pick<RoasterPage, "slug" | "following" | "name">) {
  const me = useMe();
  const go = useGo();
  const { busy, run } = usePress();
  const press = () => {
    if (!me) return go(paths.signin(`/roaster/${r.slug}`));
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
  const { busy, run } = usePress();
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
