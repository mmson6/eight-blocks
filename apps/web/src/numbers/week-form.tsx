"use client";

import { type OwnPlace, saveTypedWeek, type WeekToType } from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Field,
  Grid,
  Inline,
  Muted,
  Note,
  placeColor,
  Row,
  Stack,
  Text,
  TextArea,
  Toggle,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { PlaceMark } from "./todo";
import { centsOf, inField, poundsOf } from "./typed";

const PLACE: Readonly<
  Record<OwnPlace, { readonly name: string; readonly help: string; readonly color: string }>
> = {
  counter: {
    name: "Counter",
    help: "The total from your register, without sales tax and tips. In Square it is called “Net sales”.",
    color: placeColor.counter,
  },
  website: { name: "Your own website", help: "Without shipping and tax", color: placeColor.website },
  wholesale: {
    name: "Wholesale",
    help: "What went out to cafés and offices, paid or not",
    color: placeColor.wholesale,
  },
};
interface Odd {
  readonly place: OwnPlace;
  readonly typed: number;
  readonly usual: number;
}

function AmountRow({
  color,
  name,
  help,
  children,
}: {
  readonly color?: string;
  readonly name: string;
  readonly help: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <li>
      <span className="amount-rows__words">
        <strong>{color ? <PlaceMark color={color}>{name}</PlaceMark> : name}</strong>
        <small>{help}</small>
      </span>
      {children}
    </li>
  );
}

/** A week in a few numbers: the last step of the set-up (Web 18.4), and two minutes every Monday (18.8). */
export function WeekForm({
  shop,
  week: p,
  first,
}: {
  readonly shop: string;
  readonly week: WeekToType;
  readonly first: boolean;
}) {
  const router = useRouter();
  const [places, setPlaces] = useState<Readonly<Partial<Record<OwnPlace, string>>>>(() =>
    Object.fromEntries(p.places.map((x) => [x.place, x.fromFile ? "" : inField(x.cents)])),
  );
  const [drinks, setDrinks] = useState(inField(p.drinks));
  const [sellsDrinks, setSellsDrinks] = useState(p.sellsDrinks);
  const [goods, setGoods] = useState(p.goods ? inField(p.goods) : "");
  const [balance, setBalance] = useState(p.typedToday && p.balance ? inField(p.balance.cents) : "");
  const [note, setNote] = useState(p.note ?? "");
  const [notSold, setNotSold] = useState("");
  const [more, setMore] = useState(false);
  const [odd, setOdd] = useState<readonly Odd[]>([]);
  const [tried, setTried] = useState(false);
  const { busy, wrong, setWrong, run } = useCall();

  const seldom = p.places.filter((x) => !x.sells && x.cents === null);
  const shown =
    first || more || seldom.length === p.places.length
      ? p.places
      : p.places.filter((x) => !seldom.includes(x));
  const bad = (text: string) =>
    text.trim() !== "" && centsOf(text) === null ? "Type an amount, like $1,444." : null;
  const pounds = notSold.trim() === "" ? null : poundsOf(notSold);
  const poundsWrong = notSold.trim() !== "" && pounds === null ? "Type a weight, like 2.5." : null;
  const wrongs = [
    ...shown.map((x) => bad(places[x.place] ?? "")),
    bad(drinks),
    bad(goods),
    bad(balance),
    poundsWrong,
  ].some(Boolean);
  const amount = (text: string) => (text.trim() === "" ? null : centsOf(text));

  const save = (sure: boolean) => {
    setTried(true);
    setOdd([]);
    if (wrongs) return;
    const typed = Object.fromEntries(
      shown.filter((x) => !x.fromFile).map((x) => [x.place, amount(places[x.place] ?? "")]),
    );
    if (first && Object.values(typed).every((v) => v === null) && p.here === 0) {
      setWrong("Type at least one number. A zero is a number, too.");
      return;
    }
    void run(
      async () => {
        await askApi(saveTypedWeek, {
          params: { shop, week: p.from },
          body: {
            places: typed,
            sellsDrinks,
            ...(sellsDrinks && p.drinksFromFile === null ? { drinks: amount(drinks) } : {}),
            goods: amount(goods),
            ...(amount(balance) === null ? {} : { balance: amount(balance) }),
            note: note.trim() || null,
            ...(pounds === null ? {} : { notSoldLb: pounds }),
            ...(sure ? { sure } : {}),
          },
        });
        router.push(
          paths.shop(shop, first ? "review/start/done" : "review", first || p.isLast ? {} : { week: p.from }),
        );
        router.refresh();
      },
      (error) => {
        if (error.code !== "are_you_sure") return null;
        setOdd((error.details.odd ?? []) as Odd[]);
        return " ";
      },
    );
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(false);
      }}
    >
      <Stack gap={[24, 28]}>
        <ul className="amount-rows">
          {shown.map((x) => {
            const place = PLACE[x.place];
            return (
              <AmountRow
                key={x.place}
                color={place.color}
                name={place.name}
                help={
                  x.waits ? (
                    <>
                      {w.count(x.waits.count, "order")}
                      {x.connected ? ` from ${w.SOURCE_NAMES[x.connected]}` : ""}{" "}
                      {x.waits.count === 1 ? "waits" : "wait"} for one word.{" "}
                      <Inline to={paths.shop(shop, `review/files/${x.waits.fileId}`)}>Say it now</Inline>
                    </>
                  ) : x.fromFile ? (
                    x.connected ? (
                      `From ${w.SOURCE_NAMES[x.connected]}, by itself`
                    ) : (
                      "From your file"
                    )
                  ) : first || x.before === null ? (
                    place.help
                  ) : (
                    <>
                      The week before {w.whole(x.before)}.{" "}
                      {x.place === "wholesale" || x.connected ? null : (
                        <Inline to={paths.shop(shop, "review/files/new", { place: x.place })}>
                          Upload the file instead
                        </Inline>
                      )}
                    </>
                  )
                }
              >
                {x.fromFile ? (
                  <Text strong size={18} className="num">
                    {w.whole(x.cents ?? 0)}
                  </Text>
                ) : (
                  <Field
                    hideLabel
                    className="amount-rows__field"
                    label={`${place.name}, ${w.weekName(p.from, p.until)}`}
                    inputMode="decimal"
                    placeholder="$0"
                    value={places[x.place] ?? ""}
                    onChange={(e) => setPlaces({ ...places, [x.place]: e.target.value })}
                    wrong={tried ? bad(places[x.place] ?? "") : null}
                  />
                )}
              </AmountRow>
            );
          })}
          <AmountRow color={placeColor.eightblocks} name="Eight Blocks" help="We already know this one">
            <Text strong size={18} className="num">
              {w.whole(p.here)}
            </Text>
          </AmountRow>
          {sellsDrinks ? (
            <AmountRow
              color="#8A7F73"
              name="Drinks and food"
              help={
                <>
                  {p.drinksFromFile === null ? "Without sales tax and tips." : "From your file."} We take off{" "}
                  {Math.round(p.drinksCostBps / 100)}¢ of each dollar for milk and cups.{" "}
                  <Inline to={paths.shop(shop, "review/drinks")}>How we count them</Inline>
                </>
              }
            >
              {p.drinksFromFile === null ? (
                <Field
                  hideLabel
                  className="amount-rows__field"
                  label={`Drinks and food, ${w.weekName(p.from, p.until)}`}
                  inputMode="decimal"
                  placeholder="$0"
                  value={drinks}
                  onChange={(e) => setDrinks(e.target.value)}
                  wrong={tried ? bad(drinks) : null}
                />
              ) : (
                <Text strong size={18} className="num">
                  {w.whole(p.drinksFromFile)}
                </Text>
              )}
            </AmountRow>
          ) : null}
          {p.isLast && !first ? (
            <AmountRow
              name="In the bank this morning"
              help={
                p.balance && !p.typedToday
                  ? `For the cash plan. On ${w.monthDay(p.balance.on)} it was ${w.whole(p.balance.cents)}`
                  : "For the cash plan"
              }
            >
              <Field
                hideLabel
                className="amount-rows__field"
                label="In the bank this morning"
                inputMode="decimal"
                placeholder="$0"
                value={balance}
                onChange={(e) => setBalance(e.target.value)}
                wrong={tried ? bad(balance) : null}
              />
            </AmountRow>
          ) : null}
        </ul>
        {!first && !more && seldom.length > 0 && seldom.length < p.places.length ? (
          <Row>
            <Button look="quiet" small onClick={() => setMore(true)}>
              We also sold somewhere else
            </Button>
          </Row>
        ) : null}
        {first || p.sellsDrinks === false ? (
          <div className="lined-toggle">
            <Toggle
              label="We also sell drinks or food"
              sub={
                <>
                  They help to pay the rent, so they belong in here.{" "}
                  <Inline to={paths.shop(shop, "review/drinks")}>How we count them</Inline>
                </>
              }
              on={sellsDrinks}
              onChange={setSellsDrinks}
            />
          </div>
        ) : null}
        {first ? null : (
          <Stack gap={18}>
            <TextArea
              label={p.isLast ? "Anything odd last week?" : "Anything odd in this week?"}
              optional
              rows={2}
              maxLength={500}
              placeholder="Rain all Saturday. The market next door did not open."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <Grid cols={[1, 2]} gap={14}>
              <Field
                label={p.notSoldLb > 0 ? "More coffee you did not sell" : "Coffee you did not sell"}
                optional
                inputMode="decimal"
                beside="lb"
                help={
                  p.notSoldLb > 0
                    ? `${p.notSoldLb} lb are written down for this week already.`
                    : "Tastings, gifts, a burnt batch. The beans cost money too."
                }
                value={notSold}
                onChange={(e) => setNotSold(e.target.value)}
                wrong={tried ? poundsWrong : null}
              />
              <Field
                label="Mugs, filters, and the like"
                optional
                inputMode="decimal"
                placeholder="$0"
                help={
                  p.goodsFromFile === null
                    ? "Taxed differently, so we keep them apart."
                    : `${w.whole(p.goodsFromFile)} came with your files. Type only what is not in them.`
                }
                value={goods}
                onChange={(e) => setGoods(e.target.value)}
                wrong={tried ? bad(goods) : null}
              />
            </Grid>
          </Stack>
        )}
        {odd.length > 0 ? (
          <Note kind="look" title="Is this right?">
            {odd.map((o) => (
              <span key={o.place}>
                {PLACE[o.place].name}: you typed {w.whole(o.typed)}. Usually it is about {w.whole(o.usual)}.
              </span>
            ))}
            <span>
              <Button look="second" small busy={busy} onClick={() => save(true)}>
                Yes, save it
              </Button>
            </span>
          </Note>
        ) : (
          <Wrong>{wrong.trim()}</Wrong>
        )}
        <Row gap={10} wrap>
          <Button type="submit" busy={busy} full="phone">
            {first ? "Show me what I kept" : p.isLast ? "Save and see my week" : "Save"}
          </Button>
          <ButtonLink
            look="second"
            full="phone"
            to={paths.shop(shop, first ? "review/start/shop" : "review")}
          >
            {first ? "Back" : "Cancel"}
          </ButtonLink>
        </Row>
        {first ? (
          <Muted>
            One number tells us about how much you kept. A file from your store or register also shows days,
            hours, and each coffee. You can send it later.
          </Muted>
        ) : null}
      </Stack>
    </form>
  );
}
