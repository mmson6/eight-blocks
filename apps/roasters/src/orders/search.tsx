import { listShopOrders } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { makeShared } from "@eightblocks/phone/api/shared";
import { Box } from "@eightblocks/phone/kit/box";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { SearchBox } from "@eightblocks/phone/kit/search-box";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import { PersonCard } from "../kit/person-card";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { CafeCard, colorsIn, PersonOf } from "./cards";
import { doneSays, Empty, Heading, useShelf } from "./lists";
import { useChosen } from "./shown";

export const MOST_LETTERS = 80;
const IS_OPEN = ["placed", "scheduled", "roasted", "ready"];

/** Whoever has this name, or one that sounds like it, and orders with this number (3.2). Without a signal: only who is on the shelf. */
export function Found({ words }: { readonly words: string }) {
  const { shop, work } = useShop();
  const isOn = useChosen();
  const { all: shelf } = useShelf();
  const q = words.trim();
  const found = useAsk(
    listShopOrders,
    { params: { shop }, query: { show: "open", q } },
    { when: q.length > 0, last: true, fresh: 30 },
  );
  const here = shelf.filter((l) => l.called.toLowerCase().includes(q.toLowerCase()));
  if (found.isError || (found.fetchStatus === "paused" && !found.data))
    return (
      <>
        <T k="small" tone="soft" style={{ paddingHorizontal: 4 }}>
          There is no signal. This is only who has a bag on the shelf.
        </T>
        {here.map((l) => (
          <PersonOf
            key={l.number}
            person={{ key: l.number, name: l.name, called: l.called, lines: [l] }}
            today={work.today}
            on={isOn(l.number)}
          />
        ))}
      </>
    );
  return (
    <Loaded of={found}>
      {({ orders, cafes }) => {
        const [open, over] = [
          orders.filter((l) => IS_OPEN.includes(l.status)),
          orders.filter((l) => !IS_OPEN.includes(l.status)),
        ];
        return (
          <>
            {open.map((l) => (
              <PersonOf
                key={l.number}
                person={{ key: l.number, name: l.name, called: l.called, lines: [l] }}
                today={work.today}
                on={isOn(l.number)}
              />
            ))}
            {cafes.map((b) => (
              <CafeCard key={b.number} bags={b} on={isOn(b.number)} />
            ))}
            {over.length > 0 ? <Heading>Done before</Heading> : null}
            {over.map((l) => (
              <PersonCard
                key={l.number}
                name={l.name}
                size={21}
                lines={[
                  l.handed
                    ? `Picked up ${w.when(w.dayAt(l.handed.at, work.timeZone), work.today)}`
                    : doneSays(l, work.timeZone),
                ]}
                colors={colorsIn([l])}
                to={paths.order(l.number)}
                on={isOn(l.number)}
              />
            ))}
            {orders.length + cafes.length === 0 ? (
              <Empty title={`Nobody here is called “${q}”.`}>
                Ask for the code on their phone. Perhaps somebody else has ordered for them, or they ordered
                on your own website.
              </Empty>
            ) : null}
          </>
        );
      }}
    </Loaded>
  );
}

/** Somebody wants to type a name: on a tablet that is the box above the list. */
const asked = makeShared({ times: 0 });
const answered = { times: 0 };
/** How often somebody asked, and whether the keyboard has to come for it. It comes once: a tablet that is turned makes the box anew. */
export function useAskedToFind(): readonly [times: number, isNew: boolean] {
  const { times } = asked.useNow();
  const [before] = useState(() => answered.times);
  useEffect(() => {
    answered.times = times;
  }, [times]);
  return [times, times > before];
}

/** The same as a page, on a phone. */
export function FindPage() {
  const isPhone = useShape() === "phone";
  const [words, setWords] = useState("");
  useEffect(() => {
    if (!isPhone) asked.set(({ times }) => ({ times: times + 1 }));
  }, [isPhone]);
  if (!isPhone) return <Redirect href={paths.orders} />;
  return (
    <Page title="Find a name" home={paths.orders} gap={12}>
      <SearchBox value={words} onChange={setWords} says="A name, or a number" most={MOST_LETTERS} autoFocus />
      <Box gap={9}>{words.trim() ? <Found words={words} /> : null}</Box>
    </Page>
  );
}
