import { makeShared } from "@eightblocks/phone/api/shared";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Page } from "@eightblocks/phone/kit/page";
import { T } from "@eightblocks/phone/kit/text";
import { isMe, ownWay } from "@eightblocks/phone/platform/its-me";
import { keep, useKept } from "@eightblocks/phone/platform/kept-value";
import { type ReactNode, useEffect, useState } from "react";
import { AppState } from "react-native";
import { PhoneSigns, ShopPill } from "../kit/bars";
import { Pane } from "../kit/pane";
import { Tile } from "../kit/parts";
import { useShape } from "../kit/shape";
import { paths } from "../paths";

// "Ask for Face ID" (8.11): a phone that lies on a packing table shows orders to everybody, and what the shop earns only to its owner.

const open = makeShared<{ readonly until: number }>({ until: 0 });
/** So long it does not ask again, also when somebody looks at another app in between. */
const STAYS_OPEN_MS = 5 * 60_000;
export const numbersLock = { reset: () => open.set({ until: 0 }) };

export const useLocksNumbers = () => useKept("lock_numbers", false);
/** On after a look into the camera, so nobody else turns it on or off. */
export async function setLocksNumbers(on: boolean): Promise<boolean> {
  if (!(await isMe(on ? "So that only you see the numbers" : "To show the numbers without asking")))
    return false;
  open.set({ until: Date.now() + STAYS_OPEN_MS });
  keep("lock_numbers", on);
  return true;
}
/** How this device knows its owner. null: it has no code, so there is nothing to ask for. undefined: not known yet. */
export function useOwnWay(): string | null | undefined {
  const [way, setWay] = useState<string | null>();
  useEffect(() => {
    void ownWay().then(setWay, () => setWay(null));
  }, []);
  return way;
}

/** Stands around every page with amounts of the shop. `isTab`: it is the first page of the tab, so there is no way back. */
export function BehindTheLock({
  children,
  isTab = false,
}: {
  readonly children: ReactNode;
  readonly isTab?: boolean;
}) {
  const [locks] = useLocksNumbers();
  const { until } = open.useNow();
  const [, look] = useState(0);
  // Somebody comes back to the app later: the time is over, and the page has to say so.
  useEffect(() => {
    const listener = AppState.addEventListener("change", () => look((n) => n + 1));
    return () => listener.remove();
  }, []);
  if (!locks || until > Date.now()) return children;
  return <Closed isTab={isTab} />;
}

function Closed({ isTab }: { readonly isTab: boolean }) {
  const isPhone = useShape() === "phone";
  const way = useOwnWay();
  const show = async () => {
    if (await isMe("To show the numbers")) open.set({ until: Date.now() + STAYS_OPEN_MS });
  };
  const words = (
    <Box gap={14} pt={40} style={{ maxWidth: 420 }}>
      <Tile icon="lock" size={64} />
      <T k="h1">The numbers are closed.</T>
      <T k="body" tone="soft">
        {way ? `This device asks for ${way} before it shows them.` : "This device asks who you are first."}
      </T>
      <Button onPress={() => void show()}>Show them</Button>
    </Box>
  );
  if (isTab && isPhone)
    return (
      <Page isTab leave="none" left={<ShopPill />} right={<PhoneSigns />}>
        {words}
      </Page>
    );
  return <Pane home={paths.numbers}>{words}</Pane>;
}
