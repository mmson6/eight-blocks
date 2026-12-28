import { follow, getRoaster, listFollowing, setHearAbout, whoAmI } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { ask } from "../api/ask";
import { renew, useAsk } from "../api/query";
import { usePress } from "../api/use-press";
import { Switch } from "../kit/pick";
import { Row } from "../kit/rows";
import { feel } from "../platform/feel";

/** "Tell me when Blue Door roasts", as one switch: it follows the roaster, and we write the morning before each roast. */
export function RoastDaysRow({ shop }: { readonly shop: { readonly slug: string; readonly name: string } }) {
  const page = useAsk(listFollowing, {});
  const { busy, wrong, run } = usePress();
  const mine = page.data?.shops.find((s) => s.slug === shop.slug);
  const isOn = mine?.about.roastDays ?? false;
  const title = `Tell me when ${w.shortShop(shop.name)} roasts`;
  const set = (roastDays: boolean) =>
    void run(async () => {
      feel.tick();
      const params = { shop: shop.slug };
      if (!mine) await ask(follow, { params });
      await ask(setHearAbout, { params, body: { roastDays, newCoffee: mine?.about.newCoffee ?? true } });
      await renew(getRoaster, listFollowing, whoAmI);
    });
  return (
    <Row
      icon="bell"
      title={title}
      sub={wrong ?? undefined}
      control={<Switch label={title} on={isOn} off={busy || !page.data} onChange={set} />}
    />
  );
}
