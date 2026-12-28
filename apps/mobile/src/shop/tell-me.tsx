import { type CoffeePage, joinWaitlist } from "@eightblocks/contracts";
import { useState } from "react";
import { ask } from "../api/ask";
import { usePress } from "../api/use-press";
import { Box } from "../kit/box";
import { Button } from "../kit/button";
import { useGo } from "../kit/go";
import { say } from "../kit/say";
import { T } from "../kit/text";
import { useMe } from "../me/visitor";
import { paths } from "../paths";

/** "Tell me when it is back" (App 3.22, 3.23): once, when there is something to buy again. */
export function TellMe({ coffee: c }: { readonly coffee: CoffeePage }) {
  const me = useMe();
  const go = useGo();
  const [told, setTold] = useState(false);
  const { busy, wrong, run } = usePress();
  const tell = () => {
    if (!me) return go(paths.signin());
    void run(async () => {
      await ask(joinWaitlist, { body: { about: "product_back", productId: c.id } });
      setTold(true);
      say({ text: "We will tell you", look: c.look });
    });
  };
  if (told)
    return (
      <Button kind="dark" icon="check" off onPress={() => undefined}>
        You are on the list
      </Button>
    );
  return (
    <Box gap={8} style={{ alignSelf: "stretch" }}>
      {wrong ? (
        <T k="small" center>
          {wrong}
        </T>
      ) : null}
      <Button kind="dark" icon="bell" onPress={tell} busy={busy}>
        Tell me when it is back
      </Button>
    </Box>
  );
}
