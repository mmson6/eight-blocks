import {
  getRoast,
  getShopOrder,
  getStickers,
  notePrinted,
  type Sticker,
  setShopHabits,
} from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { StillComing } from "@eightblocks/phone/kit/loaded";
import { Switch } from "@eightblocks/phone/kit/pick";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { Unfold } from "@eightblocks/phone/kit/unfold";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { useKept } from "@eightblocks/phone/platform/kept-value";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { Choice, Tile } from "../kit/parts";
import { ON_A_SHEET, type OwnSticker, printStickers, type StickerPaper } from "../print/stickers";
import { useShop } from "../shop/shop";
import { ownOf } from "./packing";

const BEST_FROM = 7;
const BEST_UNTIL = 28;
/** A bag without a name: what it is, and from when. */
const ownSticker = (
  o: { readonly name: string; readonly size: string; readonly roastedOn: string | null },
  color: string,
): OwnSticker => ({
  coffee: o.name,
  size: o.size,
  roastedOn: o.roastedOn,
  best:
    o.roastedOn === null
      ? null
      : { from: w.plusDays(o.roastedOn, BEST_FROM), until: w.plusDays(o.roastedOn, BEST_UNTIL) },
  color,
});

/** One sticker for each bag, in the order in which one packs: of a roast, or of one order (4.9). */
export function StickersSheet() {
  const { on, order, items, plain } = useLocalSearchParams<{
    on?: string;
    order?: string;
    items?: string;
    plain?: string;
  }>();
  const { shop } = useShop();
  const of = useAsk(
    getStickers,
    { params: { shop }, query: { ...(on ? { roast: on } : {}), ...(order ? { order } : {}) } },
    { fresh: 15, keep: true },
  );
  const plan = useAsk(
    getRoast,
    { params: { shop, on: on ?? "next" } },
    { when: on !== undefined, fresh: 30, keep: true },
  );
  const one = useAsk(
    getShopOrder,
    { params: { shop, number: order ?? "" } },
    { when: order !== undefined, fresh: 30 },
  );
  if (!of.data || (plain && !one.data))
    return (
      <Sheet title="Stickers">
        <StillComing of={plain ? [of, one] : [of]} />
      </Sheet>
    );
  const colors = new Map<string, string>([
    ...(plan.data?.coffees ?? []).map((c) => [c.name, c.look.color] as const),
    ...(one.data?.lineItems ?? []).map((i) => [i.name, i.look.color] as const),
  ]);
  const own: readonly OwnSticker[] = plan.data
    ? ownOf(plan.data).flatMap((l) =>
        l.where === "Cafés"
          ? []
          : Array.from({ length: l.bags }, () =>
              ownSticker(
                {
                  name: plan.data?.coffees.find((c) => c.id === l.product)?.name ?? l.name,
                  size: l.line.replace(" each", ""),
                  roastedOn: plan.data?.on ?? null,
                },
                l.color,
              ),
            ),
      )
    : [];
  const isAsked = (item: string) => !items || items.split(",").includes(item);
  if (plain) {
    // Somebody else buys these bags. The old name comes off, and what the coffee is stays on it (rule 61).
    const again = (one.data?.items ?? [])
      .filter((i) => isAsked(i.id))
      .flatMap((i) =>
        Array.from({ length: i.quantity }, () =>
          ownSticker({ ...i, size: w.bothWeights(i.size) }, colors.get(i.name) ?? "straw"),
        ),
      );
    return (
      <Stickers
        shopName={of.data.shop}
        address={of.data.address}
        withAddress={of.data.withAddress}
        stickers={[]}
        colorOf={() => "straw"}
        own={again}
        isPlain
      />
    );
  }
  const stickers = of.data.stickers.filter((s) => isAsked(s.item));
  return (
    <Stickers
      key={stickers.length}
      shopName={of.data.shop}
      address={of.data.address}
      withAddress={of.data.withAddress}
      stickers={stickers}
      colorOf={(name) => colors.get(name) ?? "straw"}
      own={own}
    />
  );
}

function Stickers({
  shopName,
  address,
  withAddress,
  stickers,
  colorOf,
  own,
  isPlain = false,
}: {
  readonly shopName: string;
  readonly address: string | null;
  readonly withAddress: boolean | null;
  readonly stickers: readonly Sticker[];
  readonly colorOf: (coffee: string) => string;
  readonly own: readonly OwnSticker[];
  /** Only bags without a name, and nothing of a roast around them. */
  readonly isPlain?: boolean;
}) {
  const { shop } = useShop();
  const { busy, wrong, run } = usePress();
  const [paper, setPaper] = useKept<StickerPaper>("sticker_paper", "roll");
  const [used, setUsed] = useKept<number>("sheet_used", 0);
  const [goesOn, setGoesOn] = useState(true);
  const [from, setFrom] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const [withOwn, setWithOwn] = useState(stickers.length === 0);
  const bags = stickers.slice(from);
  const [first] = bags;
  const mine = withOwn ? own : [];
  const n = bags.length + mine.length;
  const left = ON_A_SHEET - used;
  const isSheet = paper === "sheet";
  const print = (isOne: boolean) =>
    run(async () => {
      const some = isOne ? bags.slice(0, 1) : bags;
      const begin = isSheet && used > 0 && goesOn ? used : 0;
      const done = await printStickers({
        shop: shopName,
        address: withAddress ? address : null,
        bags: some.map((sticker) => ({ sticker, color: colorOf(sticker.coffee) })),
        own: isOne ? [] : mine,
        paper,
        used: begin,
      });
      if (!done) return;
      if (isSheet) setUsed((begin + some.length + (isOne ? 0 : mine.length)) % ON_A_SHEET);
      await ask(notePrinted, { params: { shop }, body: { what: "stickers" } }).catch(() => undefined);
    });
  const says = (yes: boolean) =>
    run(async () => {
      await ask(setShopHabits, { params: { shop }, body: { stickerWithAddress: yes } });
      await renew(getStickers);
    });
  return (
    <Sheet
      title={stickers.length === 0 && own.length === 0 ? "No stickers" : w.sentence(w.count(n, "sticker"))}
      footer={
        n > 0 ? (
          <>
            <Wrong>{wrong}</Wrong>
            <Button large icon="printer" busy={busy} onPress={() => print(false)}>
              {`Print ${w.count(n, "sticker")}`}
            </Button>
            {bags.length > 1 ? (
              <Button kind="plain" onPress={() => print(true)}>
                Print one, to try
              </Button>
            ) : null}
          </>
        ) : undefined
      }
    >
      {first ? (
        <Preview sticker={first} color={isSheet ? colorOf(first.coffee) : null} />
      ) : mine[0] ? (
        <OwnPreview sticker={mine[0]} shop={shopName} color={isSheet ? mine[0].color : null} />
      ) : (
        <T tone="soft">No bag of an order from here is in this roast.</T>
      )}
      {isPlain ? null : (
        <T k="small" tone="soft" center>
          They come out in the order in which you pack. Whoever has two bags gets 1 of 2, and 2 of 2.
        </T>
      )}
      <Rows inset={62}>
        <Row
          title="Label printer"
          sub="2 × 4 in. It prints only in black"
          unmarked
          picture={<Choice on={!isSheet} />}
          ticked={!isSheet}
          onPress={() => setPaper("roll")}
        />
        <Row
          title="A sheet of labels"
          sub="Letter, ten labels of 2 × 4 in. In color"
          unmarked
          picture={<Choice on={isSheet} />}
          ticked={isSheet}
          onPress={() => setPaper("sheet")}
        />
      </Rows>
      <Rows inset={62}>
        {isSheet && used > 0 ? (
          <Row
            title="Go on with the last sheet"
            sub={`It still has ${w.count(left, "label")}`}
            picture={<Tile icon="doc" />}
            control={<Switch label="Go on with the last sheet" on={goesOn} onChange={setGoesOn} />}
          />
        ) : null}
        {stickers.length > 1 ? (
          <Unfold
            title={from === 0 ? "From the first bag on" : `From ${stickers[from]?.name ?? ""} on`}
            sub="Ran out of paper? Start with any bag"
            picture={<Tile icon="box" />}
            isOpen={isOpen}
            onPress={() => setIsOpen(!isOpen)}
          >
            <Card>
              {stickers.map((s, i) => (
                <Row
                  key={`${s.item} ${s.bag}`}
                  title={`${s.name}${s.of > 1 ? `, ${s.n} of ${s.of}` : ""}`}
                  sub={`${w.shortCoffee(s.coffee)}, ${w.grind(s.grind)}`}
                  on={i === from}
                  onPress={() => {
                    setFrom(i);
                    setIsOpen(false);
                  }}
                />
              ))}
            </Card>
          </Unfold>
        ) : null}
        {own.length > 0 && !isPlain ? (
          <Row
            title={own.length === 1 ? "Also for your own bag" : `Also for your own ${own.length} bags`}
            sub="The coffee and the date, without a name"
            picture={<Tile icon="plus" />}
            control={<Switch label="Also for your own bags" on={withOwn} onChange={setWithOwn} />}
          />
        ) : null}
        {withAddress === null ? null : (
          <Row
            title="Your name and address on it"
            sub="If your bags have no label of their own"
            picture={<Tile icon="shop" />}
            control={
              <Switch label="Your name and address on it" on={withAddress} off={busy} onChange={says} />
            }
          />
        )}
      </Rows>
      {withAddress === null ? (
        <Card gap={10}>
          <T w={600}>Do your bags have a label of their own?</T>
          <T k="small" tone="soft">
            Somewhere on every bag your name, your address and the weight have to stand. If your bags are
            plain, this sticker does it.
          </T>
          <Box row gap={8}>
            <Button kind="soft" small flex busy={busy} onPress={() => says(false)}>
              Yes, they do
            </Button>
            <Button kind="soft" small flex busy={busy} onPress={() => says(true)}>
              No, they are plain
            </Button>
          </Box>
        </Card>
      ) : null}
      {first?.roastedOn ? (
        <T k="note" tone="soft" center>
          {`No printer? The name, the grind and ${w.monthDay(first.roastedOn)} by hand are enough.`}
        </T>
      ) : null}
    </Sheet>
  );
}

const [INK, SOFT] = ["#15171A", "#4A4E55"];
/** The paper of one label. `color`: null for a printer that has only black. */
function OnPaper({ color, children }: { readonly color: string | null; readonly children: ReactNode }) {
  const { c } = useLook();
  return (
    <View style={{ backgroundColor: c.fill, borderRadius: 26, padding: 16, alignItems: "center" }}>
      <View
        style={{
          width: "100%",
          maxWidth: 380,
          aspectRatio: 2,
          backgroundColor: "#FFFFFF",
          borderRadius: 8,
          overflow: "hidden",
          paddingVertical: 14,
          paddingLeft: color ? 28 : 18,
          paddingRight: 16,
          justifyContent: "space-between",
        }}
      >
        {color ? (
          <View
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              bottom: 0,
              width: 14,
              backgroundColor: fieldOf(color).field,
            }}
          />
        ) : null}
        {children}
      </View>
    </View>
  );
}
/** As it comes out of the printer. */
function Preview({ sticker: s, color }: { readonly sticker: Sticker; readonly color: string | null }) {
  return (
    <OnPaper color={color}>
      <Box row spread="between" gap={8}>
        <T
          w={700}
          color={INK}
          lines={1}
          maxFontSizeMultiplier={1}
          style={{ fontSize: 28, lineHeight: 33, flexShrink: 1 }}
        >
          {s.called}
        </T>
        {s.of > 1 ? <T w={700} color={INK} maxFontSizeMultiplier={1}>{`${s.n} of ${s.of}`}</T> : null}
      </Box>
      <View>
        <T k="small" w={600} color={INK} lines={1} maxFontSizeMultiplier={1}>
          {s.coffee}
        </T>
        <T k="small" color={INK} lines={1} maxFontSizeMultiplier={1}>
          {`${w.bothWeights(s.size)}, ${w.grind(s.grind)}`}
        </T>
      </View>
      <Box row at="end" spread="between" gap={8}>
        <Dates of={s} />
        <View>
          <T k="tiny" w={600} color={INK} right maxFontSizeMultiplier={1}>
            {s.get === "pickup" ? "Paid" : "By mail"}
          </T>
          <T k="tiny" color={SOFT} right maxFontSizeMultiplier={1}>
            {s.number}
          </T>
        </View>
      </Box>
    </OnPaper>
  );
}
/** The same for a bag that belongs to nobody yet. */
function OwnPreview({
  sticker: s,
  shop,
  color,
}: {
  readonly sticker: OwnSticker;
  readonly shop: string;
  readonly color: string | null;
}) {
  return (
    <OnPaper color={color}>
      <T
        w={700}
        color={INK}
        lines={1}
        maxFontSizeMultiplier={1}
        style={{ fontSize: 22, lineHeight: 27, flexShrink: 1 }}
      >
        {s.coffee}
      </T>
      <T k="small" color={INK} lines={1} maxFontSizeMultiplier={1}>
        {s.size}
      </T>
      <Box row at="end" spread="between" gap={8}>
        <Dates of={s} />
        <T k="tiny" color={SOFT} right maxFontSizeMultiplier={1}>
          {shop}
        </T>
      </Box>
    </OnPaper>
  );
}
const Dates = ({ of: s }: { readonly of: Pick<Sticker, "roastedOn" | "best"> }) => (
  <View style={{ flexShrink: 1 }}>
    <T k="tiny" w={600} color={INK} maxFontSizeMultiplier={1}>
      {s.roastedOn ? `Roasted ${w.monthDayYear(s.roastedOn)}` : "Not roasted yet"}
    </T>
    <T k="tiny" color={SOFT} maxFontSizeMultiplier={1}>
      {s.best ? `Best ${w.days(s.best.from, s.best.until)}` : ""}
    </T>
  </View>
);
