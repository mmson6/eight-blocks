import { shopStatus } from "@eightblocks/contracts";
import { paths } from "@eightblocks/contracts/paths";
import { queries } from "@eightblocks/phone/api/query";
import { webPage } from "@eightblocks/phone/api/site";
import { isBrowser, isIphone } from "@eightblocks/phone/look/os";
import { keptValue } from "@eightblocks/phone/platform/kept-value";
import { Share } from "react-native";
import type { Area } from "../me/visitor";

/** The address of the website, because a friend may not have the app. Whoever has it comes to the same page in it. */
function marketNow(): string {
  const status = queries.getQueryData<{ markets: readonly { slug: string }[] }>([shopStatus.id, {}]);
  return keptValue<Area>("area")?.market ?? status?.markets[0]?.slug ?? "";
}

export const coffeePage = (shop: string, coffee: string): string =>
  webPage(paths.coffee(marketNow(), shop, coffee));
export const roasterPage = (shop: string): string => webPage(paths.roaster(marketNow(), shop));

/** The panel of the phone, with everybody and every app somebody knows. */
export async function shareThis(o: { readonly title: string; readonly url: string }): Promise<void> {
  try {
    if (isBrowser) await navigator.clipboard?.writeText(o.url);
    // Android puts only the text into a message, so the address stands in it.
    else await Share.share(isIphone ? { url: o.url } : { message: `${o.title}\n${o.url}`, title: o.title });
  } catch {
    // Closed without sending. Nothing is wrong.
  }
}
export const shareCoffee = (c: {
  readonly shop: string;
  readonly coffee: string;
  readonly name: string;
  readonly by: string;
}): Promise<void> => shareThis({ title: `${c.name}, ${c.by}`, url: coffeePage(c.shop, c.coffee) });
