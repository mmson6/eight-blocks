import type { Order } from "@eightblocks/contracts";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useRouter } from "expo-router";
import { useState } from "react";
import { daysBetween } from "../orders/words";
import { paths } from "../paths";
import { TooLate } from "./cannot";
import { useLookAt } from "./look-at";
import { Photos, usePhotos } from "./photos";
import { useReport } from "./use-report";
import { PersonFirst, type Wants, WantsRows, wantsLines, wantsNow } from "./wants";

const SMELLS = [
  ["burnt", "Burnt or smoky"],
  ["flat", "Flat, stale, like paper"],
  ["broken", "Many broken or pale beans"],
] as const;

/** "What is off?" with the beans (App 5.39). */
export function Beans({ order: o, item }: { readonly order: Order; readonly item: Order["items"][number] }) {
  const router = useRouter();
  const go = useGo();
  const look = useLookAt(o, "burnt_or_stale", item.id);
  const [smell, setSmell] = useState<(typeof SMELLS)[number][0]>("burnt");
  const [wants, setWants] = useState<Wants | null>(null);
  const photos = usePhotos(`${o.number}/${item.id}/beans`);
  const { busy, wrong, send } = useReport(o);
  const page = look.data;
  if (page && !page.possible) return <TooLate order={o} until={page.until} />;
  const best = page?.best && page.best.from > o.today && item.roastedOn ? page.best : null;
  const ago = item.roastedOn ? daysBetween(item.roastedOn, o.today) : 0;
  const lines = page ? wantsLines(o, page, 1) : [];
  const now = wantsNow(lines, wants);
  return (
    <Page
      title="What is off?"
      sub={`${w.shortCoffee(item.name)}, ${o.number}`}
      home={paths.problem(o.number)}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button
            busy={busy || photos.isSending}
            off={!page}
            onPress={() =>
              void send({
                kind: "burnt_or_stale",
                item: item.id,
                wants: now,
                photos: photos.ids,
                answers: { smell },
              })
            }
          >
            Send
          </Button>
        </>
      }
    >
      <Rows>
        {SMELLS.map(([value, title]) => (
          <Row
            key={value}
            title={title}
            on={smell === value}
            onPress={() => {
              feel.tick();
              setSmell(value);
            }}
          />
        ))}
        <Row
          title="A strange smell, or something in it"
          tone="danger"
          onPress={() => go(paths.problemOf(o.number, "safety", { item: item.id }))}
        />
      </Rows>
      {best ? (
        <Card gap={12}>
          <T k="row" w={600}>
            {`Roasted ${ago <= 0 ? "today" : ago === 1 ? "yesterday" : `${w.numberWord(ago)} days ago`}`}
          </T>
          <T tone="soft">
            {`Coffee this fresh often tastes sharp. It is at its best from ${w.longDay(best.from)}.${
              page?.until ? ` You can still tell us until ${w.monthDay(page.until)}.` : ""
            }`}
          </T>
          <Button kind="soft" onPress={() => router.dismissTo(paths.order(o.number))}>
            {`I wait until ${w.monthDay(best.from)}`}
          </Button>
        </Card>
      ) : null}
      <Photos number={o.number} help="Beans on a white plate, near a window" />
      <Loaded of={look}>{() => <WantsRows lines={lines} value={now} onChange={setWants} />}</Loaded>
      {page ? <PersonFirst page={page} order={o} /> : null}
    </Page>
  );
}
