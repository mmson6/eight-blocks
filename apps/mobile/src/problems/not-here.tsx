import type { Order } from "@eightblocks/contracts";
import { bagOf } from "@eightblocks/core/live";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { nameOf, zoneOf } from "../orders/words";
import { paths } from "../paths";
import { CannotNow } from "./cannot";
import { useLookAt } from "./look-at";
import { useReport } from "./use-report";
import { PersonFirst, type Wants, WantsRows, wantsLines, wantsNow } from "./wants";

const PLACES = [
  "The side door or the mail room",
  "A neighbor or the front desk",
  "Someone at home took it in",
] as const;

/** "It says delivered, but it is not here" (App 5.35). */
export function NotHere({ order: o }: { readonly order: Order }) {
  const look = useLookAt(o, "not_here");
  const [looked, setLooked] = useState<readonly number[]>([]);
  const [wants, setWants] = useState<Wants | null>(null);
  const { busy, wrong, send } = useReport(o);
  const page = look.data;
  if (page && !page.possible) return <NotThereYet order={o} />;
  const bags = o.items.reduce((n, i) => n + i.quantity, 0);
  const lines = page
    ? wantsLines(o, page, 1).map((l) =>
        l.value === "new_bag" ? { ...l, title: `Send ${w.newBags(bags)}` } : l,
      )
    : [];
  const now = wantsNow(lines, wants);
  const says = o.box?.news?.replace(/[.]$/, "");
  return (
    <Page
      title="Let us find it"
      sub={nameOf(o)}
      home={paths.problem(o.number)}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button
            busy={busy}
            off={!page}
            onPress={() =>
              void send({
                kind: "not_here",
                bags,
                wants: now,
                answers: { looked: "yes", places: looked.join(",") },
              })
            }
          >
            I looked. It is not here
          </Button>
        </>
      }
    >
      <Card gap={2}>
        <T k="row" w={600}>
          {says || "USPS says it was delivered"}
        </T>
        {o.gotItAt ? (
          <T k="small" tone="soft">
            {`${w.dayAndTime(o.gotItAt, zoneOf(o), o.today)}${says ? ", says USPS" : ""}`}
          </T>
        ) : null}
      </Card>
      <Rows title="Look here first">
        {PLACES.map((p, i) => (
          <Row
            key={p}
            title={p}
            on={looked.includes(i)}
            onPress={() => {
              feel.tick();
              setLooked((all) => (all.includes(i) ? all.filter((x) => x !== i) : [...all, i]));
            }}
          />
        ))}
      </Rows>
      <T tone="soft">
        Boxes marked delivered often turn up the next day. If you would rather not wait, tell us now.
      </T>
      <Loaded of={look}>{() => <WantsRows lines={lines} value={now} onChange={setWants} />}</Loaded>
      {page ? <PersonFirst page={page} order={o} /> : null}
    </Page>
  );
}

/** "It did not arrive", and the mail does not say that it did. */
function NotThereYet({ order: o }: { readonly order: Order }) {
  const due = o.box?.expectedOn ?? o.arrives?.until ?? null;
  const hasLeft = bagOf(o.state) === "with_the_mail";
  return (
    <CannotNow
      order={o}
      first="back"
      title={hasLeft ? "It is still on its way" : "It has not left yet"}
      text={
        hasLeft
          ? `USPS has the box${due ? ` and plans it for ${w.day(due, o.today)}` : ""}. If it is ${w.daysLong(o.promises.lateDays)} late, we ask you what you want: your money back, a new bag, or wait. You do not have to watch it.`
          : `${o.shop.name} gives it to the mail${o.roastOn ? ` after the roast on ${w.day(o.roastOn, o.today)}` : " soon"}. You get a notice the moment it leaves.`
      }
    />
  );
}
