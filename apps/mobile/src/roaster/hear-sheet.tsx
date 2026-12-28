import { follow, getRoaster, listFollowing, setHearAbout, unfollow, whoAmI } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { ask } from "../api/ask";
import { know, renew, useAsk } from "../api/query";
import { useAtOnce } from "../api/use-at-once";
import { usePress } from "../api/use-press";
import { Button } from "../kit/button";
import { Wrong } from "../kit/field";
import { useBack } from "../kit/go";
import { Loaded } from "../kit/loaded";
import { Switch } from "../kit/pick";
import { Row, Rows } from "../kit/rows";
import { Sheet } from "../kit/sheet";
import { T } from "../kit/text";
import { feel } from "../platform/feel";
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
