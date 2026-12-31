import { type Bag, type BagShop, lookAtBag, type ShopChoice } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Icon } from "@eightblocks/phone/kit/icon";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { paths } from "../paths";
import { changeBag, useBag, withShop } from "./bag";
import { asked, useCheckedBag } from "./checked";

/** Pick up or ship, and with two dates at one shop: once or twice (App 4.6, 4.24, 4.26). */
export function BagHowSheet() {
  const { shop: id } = useLocalSearchParams<{ shop: string }>();
  const router = useRouter();
  const wish = useBag();
  const now = useCheckedBag();
  const at = now.data?.shops.find((s) => s.shop.id === id);
  const [get, setGet] = useState<"pickup" | "shipping" | null>(null);
  const [trips, setTrips] = useState<"one" | "two" | null>(null);

  // What each way costs and when it is there, before somebody has chosen it.
  const other = useQuery<Readonly<Record<string, Bag>>, Error>({
    queryKey: [lookAtBag.id, "ways", id, wish],
    enabled: at !== undefined,
    queryFn: async () => {
      const ways = (at?.offers ?? []).flatMap((g) =>
        (at?.twoDates ? (["one", "two"] as const) : (["one"] as const)).map((t) => [g, t] as const),
      );
      const bags = await Promise.all(
        ways.map(async ([g, t]) => {
          const choice: ShopChoice = { roasteryId: id, get: g, trips: t };
          return [`${g}-${t}`, await ask(lookAtBag, { body: asked(withShop(wish, choice), {}) })] as const;
        }),
      );
      return Object.fromEntries(bags);
    },
  });
  const chosen = { get: get ?? at?.get ?? "pickup", trips: trips ?? at?.trips ?? "one" } as const;
  const today = now.data?.today ?? "";
  const shopIn = (g: string, t: string): BagShop | undefined =>
    other.data?.[`${g}-${t}`]?.shops.find((s) => s.shop.id === id);
  const short = w.shortShop(at?.shop.name ?? "");

  const save = () => {
    changeBag((b) => withShop(b, { roasteryId: id, ...chosen }));
    router.back();
  };
  return (
    <Sheet title={at?.shop.name ?? "Your bag"}>
      <Loaded of={now}>
        {() =>
          at ? (
            <>
              <Rows>
                {at.offers.map((g) => {
                  const s = shopIn(g, chosen.trips) ?? (g === at.get ? at : undefined);
                  return (
                    <Row
                      key={g}
                      icon={g === "pickup" ? "shop" : "truck"}
                      sign={g === "pickup" ? "blue" : "brown"}
                      title={g === "pickup" ? "Pick up" : "Ship home"}
                      sub={s ? wayPays(s, today) : " "}
                      on={chosen.get === g}
                      onPress={() => setGet(g)}
                    />
                  );
                })}
              </Rows>
              {at.offers.includes("shipping") ? null : (
                <Box row gap={12}>
                  <Icon name="truck" size={22} />
                  <T tone="soft" flex>{`${short} does not ship yet.`}</T>
                </Box>
              )}
              {at.twoDates ? (
                <TwoDates
                  names={(from) =>
                    w.list(
                      (now.data?.lines ?? [])
                        .filter((l) => l.shopId === id && l.from === from)
                        .map((l) => w.shortCoffee(l.name)),
                    )
                  }
                  roasts={
                    (now.data?.lines ?? [])
                      .filter((l) => l.shopId === id && l.from === "roast")
                      .map((l) => l.day ?? "")
                      .sort()[0]
                  }
                  get={chosen.get}
                  one={shopIn(chosen.get, "one")}
                  two={shopIn(chosen.get, "two")}
                  value={chosen.trips}
                  onChange={setTrips}
                  today={today}
                />
              ) : null}
              <T k="small" tone="soft">
                {chosen.get === "pickup"
                  ? [`${at.shop.address}.`, ...w.doorLines(at.shop, today).map((h) => `${h}.`)].join(" ")
                  : `USPS brings it within ${w.stateName(at.shop.region)}. You type the address in the next step.`}
              </T>
              <Button onPress={save}>Continue</Button>
            </>
          ) : (
            <Button to={paths.bag}>Back to the bag</Button>
          )
        }
      </Loaded>
    </Sheet>
  );
}

/** "from Wed, Apr 21, 10:00 am". What stands on the shelf can be had at once, and nobody needs to know the minute. */
const fromWhen = (moment: string, s: BagShop, today: string): string =>
  w.dayAt(moment, s.shop.timeZone) === today
    ? "today"
    : `from ${w.dayAndTime(moment, s.shop.timeZone, today)}`;

/** "Free. From Wed, Apr 21, 10:00 am", "$5.50. By Fri, Apr 23" */
function wayPays(s: BagShop, today: string): string {
  const cents = s.orders.reduce((n, o) => n + o.shippingCents, 0);
  const last = s.orders.at(-1);
  if (s.get === "shipping")
    return [
      cents === 0 ? "Free" : w.usd(cents),
      last?.arrives ? `By ${w.day(last.arrives.until, today)}` : null,
    ]
      .filter(Boolean)
      .join(". ");
  const from = s.orders[0]?.pickupFrom;
  return `Free${from ? `. ${w.sentence(fromWhen(from, s, today))}` : ""}`;
}

function TwoDates({
  names,
  roasts,
  get,
  one,
  two,
  value,
  onChange,
  today,
}: {
  readonly names: (from: "shelf" | "roast") => string;
  readonly roasts: string | undefined;
  readonly get: "pickup" | "shipping";
  readonly one: BagShop | undefined;
  readonly two: BagShop | undefined;
  readonly value: "one" | "two";
  readonly onChange: (trips: "one" | "two") => void;
  readonly today: string;
}) {
  const [ready, later] = [names("shelf"), names("roast")];
  const ships = get === "shipping";
  const postage = (s: BagShop | undefined) => (s?.orders ?? []).reduce((n, o) => n + o.shippingCents, 0);
  const from = (s: BagShop | undefined, i: number) => {
    const o = s?.orders.at(i);
    if (!s || !o) return "";
    if (ships) return o.arrives ? `by ${w.day(o.arrives.until, today)}` : "";
    return o.pickupFrom ? fromWhen(o.pickupFrom, s, today) : "";
  };
  const [all, first, rest] = [from(one, 0), from(two, 0), from(two, -1)];
  return (
    <Box gap={12}>
      <T k="body" tone="soft">
        {ready
          ? `${ready} ${ready.includes(" and ") ? "are" : "is"} ready now. ${later} ${later.includes(" and ") ? "roast" : "roasts"} ${roasts ? w.when(roasts, today) : "later"}.`
          : "These roast on different days."}
      </T>
      <Rows
        note={
          ships && two
            ? `One box costs ${w.usd(postage(one))}, two boxes cost ${w.usd(postage(two))}.`
            : undefined
        }
      >
        <Row
          icon={ships ? "box" : "shop"}
          title={ships ? "One box" : "One trip"}
          sub={all ? `Everything ${all}` : " "}
          on={value === "one"}
          onPress={() => onChange("one")}
        />
        <Row
          icon={ships ? "box" : "shop"}
          sign="gray"
          title={ships ? "Two boxes" : "Two trips"}
          sub={first && rest ? `The first ${first}, the rest ${rest}` : " "}
          on={value === "two"}
          onPress={() => onChange("two")}
        />
      </Rows>
    </Box>
  );
}
