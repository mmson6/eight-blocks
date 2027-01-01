import { type CoffeeLine, getGreen, getGreenHere } from "@eightblocks/contracts";
import { isOnPage } from "@eightblocks/core/live";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Icon } from "@eightblocks/phone/kit/icon";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Press } from "@eightblocks/phone/kit/press";
import { Round } from "@eightblocks/phone/kit/round";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { View } from "react-native";
import { PhoneSigns, ShopPill } from "../kit/bars";
import { useOpenIn } from "../kit/beside";
import { Cards, InTab, ListColumn } from "../kit/in-tab";
import { Tile, useShade } from "../kit/parts";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { NoSignalCard, SaysNoSignal } from "../shop/no-signal";
import { useShop } from "../shop/shop";
import { pageAt } from "../where";
import { CoffeePage } from "./coffee";
import { isForSale, nextOf, pillOf, pricesOf, renewCoffees, useCoffees } from "./coffees";

/** The fourth tab: what is for sale, and what is on the shelf behind it (roasters 5). */
export function CoffeesTab() {
  return <SaysNoSignal>{useShape() === "phone" ? <OnPhone /> : <OnTablet />}</SaysNoSignal>;
}

const Add = () => <Round icon="plus" label="A new coffee" to={paths.newCoffee} />;

function OnPhone() {
  const { can } = useShop();
  return (
    <Page
      isTab
      leave="none"
      left={<ShopPill />}
      right={<PhoneSigns />}
      more={can.manager ? <Add /> : undefined}
      title="Coffees"
      gap={12}
      onRefresh={renewCoffees}
    >
      <List />
    </Page>
  );
}

function OnTablet() {
  const { can } = useShop();
  const of = useCoffees();
  const open = useOpenIn("coffees").at(-1);
  // A set has its page on the website, so it cannot stand beside the list by itself.
  const own = of.data?.coffees.filter((c) => c.kind !== "set") ?? [];
  const first = own.find(isForSale) ?? own[0];
  const shown = open ? (pageAt(open)?.params.id ?? null) : (first?.id ?? null);
  const list = (
    <ListColumn
      head={
        <Box row spread="between" pb={4}>
          <T k="h1">Coffees</T>
          {can.manager ? <Add /> : null}
        </Box>
      }
    >
      <List on={shown} />
    </ListColumn>
  );
  return <InTab tab="coffees" list={list} first={first ? <CoffeePage id={first.id} /> : <View />} />;
}

function List({ on = null }: { readonly on?: string | null }) {
  const { can } = useShop();
  const isPhone = useShape() === "phone";
  const of = useCoffees();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <NoSignalCard />
      <Loaded of={of} needs="Your coffees">
        {({ coffees }) => {
          const [sold, others] = [coffees.filter(isForSale), coffees.filter((c) => !isForSale(c))];
          if (coffees.length === 0) return <NoCoffee />;
          const line = (c: CoffeeLine) => <CoffeeRow key={c.id} coffee={c} isOn={c.id === on} />;
          return (
            <>
              {isPhone ? (
                sold.length > 0 ? (
                  <Rows inset={byOs(80, 84)}>{sold.map(line)}</Rows>
                ) : null
              ) : (
                <Cards gap={8}>{sold.map(line)}</Cards>
              )}
              <Rows inset={62}>
                <GreenRows />
                {others.length > 0 && can.manager ? (
                  <Row
                    title="Not for sale now"
                    sub={saysOthers(others)}
                    picture={<Tile icon="leaf" />}
                    onPress={() => setIsOpen(!isOpen)}
                    end={isOpen ? "Hide" : ""}
                  />
                ) : null}
              </Rows>
              {isOpen ? (
                isPhone ? (
                  <Rows inset={byOs(80, 84)}>{others.map(line)}</Rows>
                ) : (
                  <Cards gap={8}>{others.map(line)}</Cards>
                )
              ) : null}
            </>
          );
        }}
      </Loaded>
    </>
  );
}

/** "1 draft, and 1 over for the season" */
function saysOthers(all: readonly CoffeeLine[]): string {
  const [drafts, archived] = [
    all.filter((c) => c.state.is === "draft").length,
    all.filter((c) => c.state.is === "archived").length,
  ];
  const over = all.length - drafts - archived;
  return w.sentence(
    w.list([
      ...(drafts > 0 ? [w.count(drafts, "draft")] : []),
      ...(over > 0 ? [`${over} over for the season`] : []),
      ...(archived > 0 ? [`${archived} archived`] : []),
    ]),
  );
}

/** How much green coffee is there. Whoever sees no amounts of money still counts it, and takes it in. */
function GreenRows() {
  const { shop, can } = useShop();
  const { data: green } = useAsk(
    getGreen,
    { params: { shop } },
    { keep: true, fresh: 300, when: can.numbers },
  );
  // Also for whoever sees amounts: the page for a delivery opens with it when there is no signal.
  const { data: here } = useAsk(getGreenHere, { params: { shop } }, { keep: true, fresh: 300 });
  if (can.numbers) {
    const first = green?.lots.find((l) => l.id === green.firstToRunOut) ?? green?.lots[0];
    return (
      <Row
        title="Green on the shelf"
        sub={
          first?.runsOutOn
            ? `${w.shortCoffee(first.word)} lasts until ${w.dateName(first.runsOutOn)}`
            : "How long it lasts, and what to order"
        }
        picture={<Tile icon="bean" />}
        to={paths.green}
      />
    );
  }
  const [next] = here?.waits ?? [];
  return (
    <>
      <Row
        title="Green coffee came in"
        sub={next ? `${lb(next.pounds)} of ${next.name} is on the way` : "Say what it is, and how much"}
        picture={<Tile icon="truck" />}
        to={paths.arrived}
      />
      <Row title="Count the green coffee" picture={<Tile icon="bean" />} to={paths.count} />
    </>
  );
}
export const lb = (pounds: number): string => `${Math.round(pounds).toLocaleString("en-US")} lb`;

function NoCoffee() {
  const { can } = useShop();
  return (
    <Card gap={14}>
      <Box gap={4}>
        <T k="card">No coffee yet.</T>
        {can.manager ? (
          <T tone="soft">Take a picture of a bag. We read its label, and you check it.</T>
        ) : null}
      </Box>
      {can.manager ? (
        <>
          <Button icon="camera" to={paths.newCoffee}>
            A new coffee
          </Button>
          <Button kind="soft" to={paths.web("/coffees/import")}>
            Bring in all my coffees
          </Button>
        </>
      ) : null}
    </Card>
  );
}

/** Its bag, its price, and at the end how it stands. That end is a button of its own: "sold out" is said more often than anything else. */
function CoffeeRow({ coffee: c, isOn }: { readonly coffee: CoffeeLine; readonly isOn: boolean }) {
  const { c: colors, large } = useLook();
  const { work, can } = useShop();
  const isPhone = useShape() === "phone";
  const pill = pillOf(c);
  const name = w.shortCoffee(c.name);
  const to = c.kind === "set" ? paths.web(`/coffees/sets/${c.id}`) : paths.coffee(c.id);
  // Behind the counter nobody asks for the price list. They ask when it is there again.
  const sub = can.manager ? pricesOf(c) : nextOf(c, work.today);
  const end = isOnPage(c.state) ? (
    <Pill {...pill} label={`${name}: ${pill.says}. Change it`} id={c.id} />
  ) : (
    <Pill {...pill} />
  );
  if (isPhone)
    return <Row title={name} sub={sub} picture={<Thumb look={c.look} />} to={to} control={end} hasWords />;
  return (
    <Box
      row={!large}
      gap={large ? 0 : 6}
      bg={colors.card}
      round={byOs(20, 18)}
      style={{
        paddingRight: 12,
        borderWidth: 2.5,
        borderColor: isOn ? colors.ink : colors.card,
      }}
    >
      <Press
        to={to}
        on={isOn}
        round={byOs(18, 16)}
        style={{
          ...(large ? {} : { flex: 1 }),
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          paddingVertical: 10,
          paddingLeft: 12,
        }}
      >
        <Thumb look={c.look} size={46} />
        <Box flex gap={1}>
          <T k="row" w={600} {...(large ? {} : { lines: 2 })}>
            {name}
          </T>
          <T k="rowSub" tone="soft" {...(large ? {} : { lines: 1 })}>
            {sub}
          </T>
        </Box>
      </Press>
      {large ? (
        <Box at="start" style={{ paddingLeft: 70, paddingBottom: 12 }}>
          {end}
        </Box>
      ) : (
        end
      )}
    </Box>
  );
}

function Pill({
  says,
  shade,
  label,
  id,
}: {
  readonly says: string;
  readonly shade: Parameters<typeof useShade>[0];
  readonly label?: string;
  /** Without it nothing can be changed here. */
  readonly id?: string;
}) {
  const [ground, ink] = useShade(shade);
  const inside = (
    <>
      <T k="small" w={600} color={ink} maxFontSizeMultiplier={1.5}>
        {says}
      </T>
      {id ? <Icon name="down" size={14} color={ink} stroke={2.4} /> : null}
    </>
  );
  const style = {
    minHeight: 34,
    borderRadius: 17,
    paddingHorizontal: 12,
    gap: 4,
    backgroundColor: ground,
    flexDirection: "row",
    alignItems: "center",
  } as const;
  return id ? (
    <Press to={paths.soldOut(id)} round={17} style={style} {...(label ? { label } : {})}>
      {inside}
    </Press>
  ) : (
    <View style={style}>{inside}</View>
  );
}
