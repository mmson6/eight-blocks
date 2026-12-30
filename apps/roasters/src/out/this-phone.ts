import { dropTeamPhone, keepTeamPhone } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { askForNotices, type MayNotify, mayNotify, phoneAddress } from "@eightblocks/phone/platform/notices";
import { zoneHere } from "@eightblocks/phone/platform/now";
import { outside } from "../platform/outside";

/**
 * This phone or tablet shows our notices from now on, or it does not let us. Our server hears it each time the app opens, so it knows which
 * ones are in use, and everything else comes by email. "ask": somebody pressed a button that says so, and the phone may ask its question.
 */
export async function registerPhone(how: "ask" | "quietly"): Promise<MayNotify> {
  const may = how === "ask" ? await askForNotices() : await mayNotify();
  const address = may === "yes" ? await phoneAddress() : null;
  if (address)
    await ask(keepTeamPhone, {
      body: { ...address, timeZone: zoneHere(), hasWidget: await outside.hasWidget() },
    });
  // Also one that let us once and does not any more. Otherwise a message would go there, and nobody would see it.
  else if (may !== "yes") await ask(dropTeamPhone, {});
  return may;
}
