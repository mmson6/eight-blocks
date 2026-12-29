import { follow, getRoaster, listFollowing, setHearAbout, unfollow, whoAmI } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { know, renew, useAsk } from "@eightblocks/phone/api/query";
import { useAtOnce } from "@eightblocks/phone/api/use-at-once";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Switch } from "@eightblocks/phone/kit/pick";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useRoaster } from "./use-roaster";

/** "What to hear about" (App 3.13). */
export function HearSheet() {
  const { shop = "" } = useLocalSearchParams<{ shop: string }>();
  const back = useBack();
  const roaster = useRoaster(shop).data;
  const page = useAsk(listFollowing, {});
  const { busy, wrong, run } = usePress();
  const atOnce = useAtOnce();
  const set = (about: { readonly roastDays: boolean; readonly newCoffee: boolean }) => {
    if (!page.data) return;
    const shops = page.data.shops.map((s) => (s.slug === shop ? { ...s, about } : s));
    know(listFollowing, {}, { ...page.data, shops });
    atOnce.save(
      () => ask(setHearAbout, { params: { shop }, body: about }),
      () => void renew(listFollowing),
    );
  };
  const start = () =>
    void run(async () => {
      await ask(follow, { params: { shop } });
      feel.done();
      await renew(getRoaster, listFollowing, whoAmI);
    });
  const stop = () =>
    void run(async () => {
      await ask(unfollow, { params: { shop } });
      await renew(getRoaster, listFollowing, whoAmI);
      back();
    });
  return (
    <Sheet title={roaster?.name ?? "What to hear about"}>
      <Loaded of={page}>
        {({ shops }) => {
          const mine = shops.find((s) => s.slug === shop);
          if (!mine)
            return (
              <>
                <T tone="soft">
                  {`Follow ${roaster ? w.shortShop(roaster.name) : "them"}, and we tell you the morning before each roast.`}
                </T>
                <Wrong>{wrong}</Wrong>
                <Button icon="bell" onPress={start} busy={busy}>
                  Follow
                </Button>
              </>
            );
          const { about } = mine;
          return (
            <>
              <T tone="soft">{`You follow ${w.shortShop(mine.name)}. Choose what reaches you.`}</T>
              <Rows>
                <Row
                  title="Before each roast"
                  sub={
                    roaster && roaster.roastDays.length > 0
                      ? `The morning before ${w.weekdays(roaster.roastDays)}`
                      : "The morning before"
                  }
                  control={
                    <Switch
                      label="Before each roast"
                      on={about.roastDays}
                      onChange={(roastDays) => set({ ...about, roastDays })}
                    />
                  }
                />
                <Row
                  title="New coffee"
                  control={
                    <Switch
                      label="New coffee"
                      on={about.newCoffee}
                      onChange={(newCoffee) => set({ ...about, newCoffee })}
                    />
                  }
                />
              </Rows>
              <Wrong>{wrong ?? atOnce.wrong}</Wrong>
              <Button kind="soft" onPress={stop} busy={busy}>
                Stop following
              </Button>
            </>
          );
        }}
      </Loaded>
    </Sheet>
  );
}
