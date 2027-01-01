import { getWholesaleOrder, wholesaleNotOut } from "@eightblocks/contracts";
import { businessOrderMayGo, UNDO_OUT_MINUTES } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { useTyped } from "@eightblocks/phone/platform/typed";
import * as w from "@eightblocks/words";
import { Linking } from "react-native";
import { Pane } from "../kit/pane";
import { Hint, Tile } from "../kit/parts";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { printSlip } from "../print/slip";
import { serverNow } from "../shop/pulse";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";
import { useTaps } from "../taps/queue";
import { useTap } from "../taps/use-tap";
import { useWork } from "../today/work";
import { CafeCard } from "./cards";
import { useReadParcel } from "./parcel";
import { inFours } from "./parcel-number";
import { useChosen } from "./shown";
import { useLeftToUndo } from "./theirs";

/** Title and text in one card. */
const sentencesOf = (s: { readonly title: string; readonly text: string }) => `${s.title}. ${s.text}`;
const OUT = w.WENT_OUT;

/** 5 lb bags for a café or an office: where they go, whom to call, and "It went out" (3.17). */
export function BusinessPage({ number = "" }: { readonly number?: string }) {
  const { shop, work, can } = useShop();
  const { day } = useWork();
  const isOn = useChosen();
  const hasListBeside = useShape() === "wide";
  const order = useAsk(getWholesaleOrder, { params: { shop, number } }, { fresh: 10, keep: true });
  const { busy, wrong, run } = useTap();
  const back = usePress();
  const taps = useTaps();
  const o = order.data;
  const wentHere = taps.some(
    (t) => t.shop === shop && t.tap.what === "went_out" && t.tap.numbers.includes(number),
  );
  const brief = (day.data?.forBusinesses ?? []).find((b) => b.number === number);
  const now = o?.state ?? brief?.state;
  const until = now?.is === "went_out" && now.undoUntil ? Date.parse(now.undoUntil) : null;
  const left = useLeftToUndo(until !== null && until > serverNow() ? until : null);
  const others = (day.data?.forBusinesses ?? []).filter((b) => b.number !== number);
  const name = o?.company.name ?? brief?.company ?? number;
  const isOut = now?.is === "went_out" || wentHere;
  const staysHere = !isOut && now?.is === "stays_in_shop";
  const mayGo = now !== undefined && businessOrderMayGo(now);
  const getsThere = o?.getsThere ?? brief?.getsThere ?? "delivery";
  const [typed, setTyped, wasSent] = useTyped(`parcel/${number}`, "");
  const read = useReadParcel(number);
  const parcel = typed || read || "";
  const out = async () => {
    const tracking = getsThere === "shipping" ? parcel.replace(/\s/g, "") || null : null;
    if (!(await run({ what: "went_out", numbers: [number], tracking }))) return;
    wasSent();
    await renew(getWholesaleOrder);
    say(`${name} hears it in ${w.minutesLong(UNDO_OUT_MINUTES)}.`);
  };
  const notOut = () =>
    back.run(async () => {
      await ask(wholesaleNotOut, { params: { shop, number } });
      await Promise.all([renewWork(), renew(getWholesaleOrder)]);
    });
  const address = o
    ? [o.shipTo.street, o.shipTo.unit, `${o.shipTo.city}, ${o.shipTo.region}`].filter(Boolean).join(", ")
    : null;
  return (
    <Pane
      title={name}
      sub={(o?.lines ?? brief?.lines)
        ?.map((l) => `${l.bags > 1 ? `${l.bags} × ` : ""}${w.shortCoffee(l.name)}, 5 lb`)
        .join(", ")}
      home={paths.ship}
      long
      footer={
        isOut ? (
          left ? (
            <Button kind="soft" large icon="undo" busy={back.busy} onPress={notOut} label="Take it back">
              {`Take it back, ${left} left`}
            </Button>
          ) : undefined
        ) : mayGo ? (
          <Button large busy={busy} onPress={() => void out()}>
            {OUT[getsThere]}
          </Button>
        ) : undefined
      }
    >
      <Wrong>{wrong ?? back.wrong}</Wrong>
      {isOut ? (
        <Hint icon="check" shade="green">{`${OUT[getsThere]}. It stands on the invoice of this month.`}</Hint>
      ) : null}
      {staysHere ? (
        <Hint icon="warning" shade="red">
          {o
            ? sentencesOf(
                w.keepItHere({
                  stopped: o.stopped,
                  company: name,
                  hasRest: o.lines.length > o.stopped.length,
                  today: work.today,
                }),
              )
            : `${w.keepHere(brief?.stopped ?? [])}.`}
        </Hint>
      ) : null}
      {isOut && o && o.stopped.length > 0 ? (
        <Hint icon="warning" shade="red">
          {`The ${w.list(o.stopped.map((s) => w.shortCoffee(s.coffee)))} in it ${o.stopped.length === 1 ? "was" : "were"} stopped. Call them: they pour it all day. ${o.stopped.every((s) => s.message !== null) ? "We have told them, and it is off their invoice." : "We tell them, and then it comes off their invoice."}`}
        </Hint>
      ) : null}
      {getsThere === "shipping" && !isOut && mayGo ? (
        <>
          <Fields note="With it they see where the box is. It works without a number, too.">
            <Field
              name="Number on the label of USPS"
              value={typed || (read ? inFours(read) : "")}
              onChange={setTyped}
              keyboardType="numbers-and-punctuation"
              placeholder="9400 1000 0000 0000 0000 00"
              maxLength={34}
            />
          </Fields>
          <Button kind="soft" icon="scan" to={paths.parcel(number)}>
            Read it with the camera
          </Button>
        </>
      ) : null}
      <Loaded of={order} needs="The address">
        {(x) => (
          <Rows inset={62}>
            <Row
              strong
              title={address ?? ""}
              sub={
                x.deliverNote ??
                (x.getsThere === "pickup"
                  ? "They pick it up"
                  : x.getsThere === "shipping"
                    ? "It goes by mail"
                    : undefined)
              }
              picture={<Tile icon="pin" />}
              hasWords
              control={
                x.getsThere === "delivery" ? (
                  <Button
                    small
                    narrow
                    kind="soft"
                    onPress={() => void Linking.openURL(w.directions(address ?? ""))}
                    label={`Go to ${x.company.name}`}
                  >
                    Go
                  </Button>
                ) : undefined
              }
            />
            {x.phone ? (
              <Row
                strong
                title={`${x.shipTo.recipient}, ${w.phoneNumber(x.phone).replace(" ", "\u00a0")}`}
                picture={<Tile icon="phone" />}
                hasWords
                control={
                  <Button
                    small
                    narrow
                    kind="soft"
                    onPress={() => void Linking.openURL(`tel:${x.phone?.replace(/[^\d+]/g, "")}`)}
                    label={`Call ${x.shipTo.recipient}`}
                  >
                    Call
                  </Button>
                }
              />
            ) : (
              <Row title={x.shipTo.recipient} sub={x.email} picture={<Tile icon="person" />} />
            )}
            <Row
              title="Packing slip"
              sub="Without prices"
              picture={<Tile icon="printer" />}
              onPress={() => void printSlip(work.name, x)}
            />
            {can.manager && x.state.is === "went_out" ? (
              <Row
                title="Something was wrong"
                sub="Money off the next invoice, on the website"
                picture={<Tile icon="warning" />}
                to={paths.web(`/wholesale/orders/${number}`)}
              />
            ) : null}
            <Row
              title="An order by phone or text"
              sub="Type it for them, on the website"
              picture={<Tile icon="plus" />}
              to={paths.web("/wholesale")}
            />
          </Rows>
        )}
      </Loaded>
      {/* On a tablet that lies the list of them stands at the left. */}
      {others.length > 0 && !hasListBeside ? (
        <Box gap={9}>
          <T k="small" tone="soft">
            Also today
          </T>
          {others.map((b) => (
            <CafeCard key={b.number} bags={b} on={isOn(b.number)} />
          ))}
        </Box>
      ) : null}
      {isOut || staysHere ? null : (
        <Hint icon="receipt">
          {`“${OUT[getsThere]}” puts it on this month’s invoice and tells the company. You can take it back for ${w.minutesLong(UNDO_OUT_MINUTES)}.`}
        </Hint>
      )}
    </Pane>
  );
}
