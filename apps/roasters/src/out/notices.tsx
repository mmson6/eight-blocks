import { listShopNotes, type ShopNote } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { useGo } from "@eightblocks/phone/kit/go";
import type { IconName } from "@eightblocks/phone/kit/icon";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { keep } from "@eightblocks/phone/platform/kept-value";
import * as w from "@eightblocks/words";
import { useEffect } from "react";
import { type Shade, Tile } from "../kit/parts";
import { toOurs } from "../links";
import { paths } from "../paths";
import { useShop } from "../shop/shop";

/** What a note is about, as a sign (packages/backend/src/mail/team-mails.ts). A kind that came after this version has the bell. */
const SIGNS: Readonly<Record<string, readonly [IconName, Shade]>> = {
  here: ["pin", "blue"],
  closed_door: ["pin", "amber"],
  set_aside: ["bag", "blue"],
  stopped: ["warning", "red"],
  question: ["clock", "amber"],
  did_you_roast: ["flame", "amber"],
  are_they_ready: ["orders", "amber"],
  did_they_leave: ["truck", "amber"],
  no_label: ["printer", "amber"],
  tablet_silent: ["tablet", "amber"],
  nobody_taps: ["bellOff", "amber"],
  its_me: ["person", "blue"],
  open_once: ["bell", "gray"],
  closes_early: ["clock", "gray"],
  next_roast: ["flame", "gray"],
  new_order: ["orders", "gray"],
  business: ["store", "gray"],
  problem: ["warning", "gray"],
  box_back: ["truck", "amber"],
  nobody_came: ["orders", "gray"],
  bags_wait: ["orders", "gray"],
  wrote_back: ["talk", "gray"],
  batch_lost: ["scale", "amber"],
  changed: ["info", "gray"],
  happened: ["info", "gray"],
  labels: ["printer", "gray"],
  week: ["chart", "gray"],
  money: ["dollar", "amber"],
  payout: ["dollar", "gray"],
  team: ["people", "gray"],
  stops_orders: ["warning", "amber"],
  orders_off: ["pause", "amber"],
  our_answer: ["talk", "gray"],
};

/** What happened in this shop in the last two weeks (roasters 2.8). On a tablet it hangs under the bell. */
export function Notices({
  onOpen,
  isPage = false,
}: {
  readonly onOpen?: () => void;
  readonly isPage?: boolean;
}) {
  const { shop, work, worksThere } = useShop();
  const go = useGo();
  const notes = useAsk(listShopNotes, { params: { shop } }, { keep: true, fresh: 0 });
  const newest = notes.data?.notes[0]?.id;
  useEffect(() => {
    if (newest) keep("seen_note", newest);
  }, [newest]);
  return (
    <>
      {isPage ? null : <T k="h2">What happened</T>}
      <Loaded of={notes}>
        {({ today, notes: all }) =>
          all.length === 0 ? (
            <T k="body" tone="soft">
              {worksThere
                ? "Nothing new today. Orders, questions and everything else of the shop stands here for two weeks."
                : "Nothing new. When we answer you, it stands here for two weeks."}
            </T>
          ) : (
            <Box gap={14}>
              {byDay(all).map(([on, some]) => (
                <Rows key={on} title={w.sentence(w.when(on, today))} inset={62}>
                  {some.map((n) => {
                    const [icon, shade] = SIGNS[n.kind] ?? ["bell", "gray"];
                    const to = toOurs(n.opens, shop);
                    return (
                      <Row
                        key={n.id}
                        title={n.title}
                        sub={[w.time(n.at, work.timeZone), n.body].filter(Boolean).join(". ")}
                        picture={<Tile icon={icon} shade={n.isOver ? "gray" : shade} />}
                        onPress={() => {
                          onOpen?.();
                          go(to);
                        }}
                      />
                    );
                  })}
                </Rows>
              ))}
            </Box>
          )
        }
      </Loaded>
    </>
  );
}

function byDay(notes: readonly ShopNote[]): readonly (readonly [string, readonly ShopNote[]])[] {
  const days = [...new Set(notes.map((n) => n.on))];
  return days.map((on) => [on, notes.filter((n) => n.on === on)] as const);
}

export function NoticesPage() {
  return (
    <Page title="What happened" home={paths.today}>
      <Notices isPage />
    </Page>
  );
}
