import { type CoffeeCard, home } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { useAsk } from "../api/query";
import { MOST_OF_ONE } from "../bag/bag";
import { AddressForm } from "../checkout/address-form";
import { missingInAddress } from "../checkout/state";
import { Button } from "../kit/button";
import { BagPicture } from "../kit/coffee";
import { Field, Fields } from "../kit/field";
import { useGo } from "../kit/go";
import { StillComing } from "../kit/loaded";
import { openMenu } from "../kit/menu";
import { Page } from "../kit/page";
import { Segments, Stepper } from "../kit/pick";
import { Press } from "../kit/press";
import { Row, Rows } from "../kit/rows";
import { Strip } from "../kit/section";
import { T } from "../kit/text";
import { fieldOf } from "../look/colors";
import { useLook } from "../look/look";
import { byOs } from "../look/os";
import { useHere } from "../me/visitor";
import { paths } from "../paths";
import { feel } from "../platform/feel";
import { isEmail } from "../signin/use-email-code";
import { addressOf, gift } from "./typed";
import { useGift } from "./use-gift";

/** Coffee for somebody else (App 8.10): which one, for whom, and who says where it goes. */
export function GiftScreen() {
  const said = useLocalSearchParams<{ shop?: string; coffee?: string }>();
  const go = useGo();
  const { g, page, coffee: c, sizes, size, days, day, grind, grinds, sums } = useGift();
  const [wrong, setWrong] = useState<Readonly<Record<string, string>>>({});
  const some = useSome();
  const first = some[0];
  useEffect(() => {
    if (said.shop && said.coffee) gift.set({ coffee: { shop: said.shop, slug: said.coffee } });
  }, [said.shop, said.coffee]);
  useEffect(() => {
    if (!gift.now().coffee && !said.coffee && first)
      gift.set({ coffee: { shop: first.shop.slug, slug: first.slug } });
  }, [said.coffee, first]);

  // What they came with stands first, also when nobody would have proposed it.
  const tiles: readonly TileOf[] =
    c && !some.some((s) => s.id === c.id) ? [{ ...c, key: c.id }, ...some.map(asTile)] : some.map(asTile);
  const friend = w.firstName(g.to);
  const them = friend || "them";
  const isGone = c && (c.problem !== null || (days.data && days.data.days.length === 0) || !size);
  const region = c?.shop.shipsTo[0] ?? "";
  const address = addressOf(g.address, region);
  const next = () => {
    const lacks: Record<string, string> = {
      ...(g.to.trim() ? {} : { to: "Type the name of your friend." }),
      ...(g.how === "ask" && !isEmail(g.email) ? { email: "Type their email, like name@example.com." } : {}),
      ...(g.how === "know" ? missingInAddress(address) : {}),
    };
    setWrong(lacks);
    if (Object.keys(lacks).length > 0) return feel.no();
    go(paths.giftNote);
  };
  return (
    <Page
      title="Send a gift"
      home={paths.you}
      footer={
        <Button onPress={next} off={!sums.data || Boolean(isGone)}>
          {sums.data ? `Continue, ${w.usd(sums.data.totalCents)}` : "Continue"}
        </Button>
      }
    >
      {tiles.length > 1 ? (
        <Strip>
          {tiles.map((s) => (
            <Tile
              key={s.key}
              coffee={s}
              on={s.slug === g.coffee?.slug && s.shop.slug === g.coffee?.shop}
              onPress={() => {
                feel.tick();
                gift.set({ coffee: { shop: s.shop.slug, slug: s.slug }, sizeId: null, on: null });
              }}
            />
          ))}
        </Strip>
      ) : null}
      {!c ? (
        <StillComing of={[page]} />
      ) : isGone ? (
        <T k="body" tone="soft">
          {`${w.shortCoffee(c.name)} cannot be sent as a gift right now. Pick another one.`}
        </T>
      ) : (
        <>
          <Fields>
            <Field
              name="To"
              value={g.to}
              onChange={(to) => gift.set({ to })}
              placeholder="The name of your friend"
              autoComplete="off"
              maxLength={100}
              wrong={wrong.to}
            />
          </Fields>
          <Segments
            label="Where does it go?"
            options={[
              { key: "ask", name: `Let ${them} say` },
              { key: "know", name: "I know the address" },
            ]}
            value={g.how}
            onChange={(how) => gift.set({ how })}
          />
          {g.how === "ask" ? (
            <Fields
              note={`We ask ${them} for the address and the grind. ${w.withoutAnswer(friend || "your friend")}`}
            >
              <Field
                name="Their email"
                value={g.email}
                onChange={(email) => gift.set({ email })}
                inputMode="email"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                maxLength={200}
                wrong={wrong.email}
              />
            </Fields>
          ) : (
            <>
              <AddressForm
                value={address}
                onChange={(next) => gift.set({ address: next, overruled: false })}
                wrong={wrong}
              />
              <T k="note" tone="soft">
                We do not write to them, so it can be a surprise.
              </T>
            </>
          )}
          <Rows>
            <Row title="Coffee" end={w.shortCoffee(c.name)} to={paths.coffee(c.shop.slug, c.slug)} />
            {sizes.length > 1 ? (
              <Row
                title="Size"
                end={size?.label}
                onPress={() =>
                  openMenu({
                    items: sizes.map((s) => ({
                      name: `${s.label}, ${w.price(s.priceCents)}`,
                      on: s.variantId === size?.variantId,
                      run: () => gift.set({ sizeId: s.variantId }),
                    })),
                  })
                }
              />
            ) : null}
            <Row
              title="How many"
              control={
                <Stepper
                  value={g.quantity}
                  most={MOST_OF_ONE}
                  onChange={(quantity) => gift.set({ quantity })}
                  what={c.name}
                />
              }
            />
            <Row
              title="Roasts"
              end={day && days.data ? w.day(day.on, days.data.today) : undefined}
              sub={day?.arrives ? `Arrives ${w.days(day.arrives.from, day.arrives.until)}` : undefined}
              onPress={
                (days.data?.days.length ?? 0) > 1
                  ? () =>
                      openMenu({
                        items: (days.data?.days ?? []).map((d) => ({
                          name: `${w.day(d.on, days.data?.today ?? d.on)}${d.arrives ? `, arrives ${w.days(d.arrives.from, d.arrives.until)}` : ""}`,
                          on: d.on === day?.on,
                          run: () => gift.set({ on: d.on }),
                        })),
                      })
                  : undefined
              }
            />
            <Row
              title="Grind"
              end={g.how === "ask" ? "They choose" : w.sentence(w.grind(grind ?? "whole_bean"))}
              onPress={
                g.how === "know" && grinds.length > 1
                  ? () =>
                      openMenu({
                        items: grinds.map((x) => ({
                          name: w.howTheyBrew(x),
                          on: x === grind,
                          run: () => gift.set({ grind: x }),
                        })),
                      })
                  : undefined
              }
            />
          </Rows>
        </>
      )}
    </Page>
  );
}

/** What they had before, then what is roasted this week. Only what goes into a box. */
function useSome(): readonly CoffeeCard[] {
  const here = useHere();
  const { data } = useAsk(
    home,
    { query: here ? { market: here.market, near: here.near } : {} },
    { keep: true, when: here !== null },
  );
  const again = (data?.again ?? []).map((a) => a.coffee);
  const all = [...again, ...(data?.week ?? [])].filter((c) => c.roast !== null);
  return all.filter((c, i) => all.findIndex((x) => x.id === c.id) === i).slice(0, 8);
}

type TileOf = Pick<CoffeeCard, "slug" | "name" | "shop" | "look"> & { readonly key: string };
const asTile = (c: CoffeeCard): TileOf => ({ ...c, key: c.id });
function Tile({
  coffee: c,
  on,
  onPress,
}: {
  readonly coffee: TileOf;
  readonly on: boolean;
  readonly onPress: () => void;
}) {
  const { c: colors } = useLook();
  const round = byOs(24, 20);
  return (
    <Press
      role="radio"
      on={on}
      onPress={onPress}
      feel="card"
      round={round}
      label={`${c.name}, ${c.shop.name}`}
      style={{
        width: 116,
        height: 152,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: fieldOf(c.look.color).field,
        borderWidth: 3,
        borderColor: on ? colors.blue : "transparent",
      }}
    >
      <BagPicture look={c.look} height={124} />
    </Press>
  );
}
