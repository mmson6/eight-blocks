import { follow, getRoaster, listFollowing, setHearAbout, whoAmI } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Switch } from "@eightblocks/phone/kit/pick";
import { Row } from "@eightblocks/phone/kit/rows";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";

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
