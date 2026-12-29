import { type Checkout, dropPhone, keepGuestPhone, keepPhone } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { askForNotices, type MayNotify, mayNotify, phoneAddress } from "@eightblocks/phone/platform/notices";
import { useEffect } from "react";
import { outside } from "../platform/outside";

/** The address of this phone, if it lets us. A card on the lock screen tells our server with it where it is. */
async function addressIf(may: MayNotify) {
  const address = may === "yes" ? await phoneAddress() : null;
  outside.setPhone(address?.token ?? null);
  return address;
}

/**
 * This phone shows our notices from now on, or it does not let us. Our server hears it each time the app opens, so it knows which phones
 * are in use, and everything else comes by email. "ask": somebody pressed a button that says so, and the phone may ask its question.
 */
export async function registerPhone(how: "ask" | "quietly"): Promise<MayNotify> {
  const may = how === "ask" ? await askForNotices() : await mayNotify();
  const address = await addressIf(may);
  if (address)
    await ask(keepPhone, {
      body: { ...address, liveToken: outside.liveToken(), hasWidget: await outside.hasWidget() },
    });
  // Also a phone that let us once and does not any more. Otherwise a message would go there, and nobody would see it.
  else if (may !== "yes") await ask(dropPhone, {});
  return may;
}

/** They paid without an account. This phone hears about that payment, and about nothing else. */
export function useGuestPhone(c: Pick<Checkout, "id" | "hasAccount">): void {
  const { id, hasAccount } = c;
  useEffect(() => {
    if (hasAccount) return;
    void (async () => {
      const address = await addressIf(await mayNotify());
      if (address)
        await ask(keepGuestPhone, { params: { id }, body: { ...address, liveToken: outside.liveToken() } });
    })().catch(() => undefined);
  }, [id, hasAccount]);
}
