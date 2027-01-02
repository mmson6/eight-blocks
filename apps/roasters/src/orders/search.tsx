import { listShopOrders, type WorkLine } from "@eightblocks/contracts";
import { isInTheShop } from "@eightblocks/core/live";
import { useAsk } from "@eightblocks/phone/api/query";
import { makeShared } from "@eightblocks/phone/api/shared";
import { Box } from "@eightblocks/phone/kit/box";
import { Instead } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { SearchBox } from "@eightblocks/phone/kit/search-box";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { useEffect, useState } from "react";
import { PersonCard } from "../kit/person-card";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { CafeCard, colorsIn, PersonOf } from "./cards";
import { doneSays } from "./done-says";
import { Empty, Heading, useShelf } from "./lists";
import { byPerson, foundPeople, nobodyCame } from "./people";
import { useChosen } from "./shown";

const MOST_LETTERS = 80;
const isOpen = (l: WorkLine): boolean => isInTheShop(l.state) && !nobodyCame(l);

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
  const here = shelf.filter((l) =>
    [l.called, l.number].some((x) => x.toLowerCase().includes(q.toLowerCase())),
  );
  if (found.isError || (found.fetchStatus === "paused" && !found.data))
    return (
      <>
        <T k="small" tone="soft" style={{ paddingHorizontal: 4 }}>
          There is no signal. This is only who has a bag on the shelf.
        </T>
        {byPerson(here).map((p) => (
          <PersonOf key={p.key} person={p} today={work.today} on={p.lines.some((l) => isOn(l.number))} />
        ))}
        {here.length === 0 ? (
          <Empty title={`“${q}” has no bag on the shelf.`}>
            Everything else can be looked for once there is a signal.
          </Empty>
        ) : null}
      </>
    );
  return (
    <Loaded of={found}>
      {({ orders, cafes }) => {
        const [open, over] = [orders.filter(isOpen), orders.filter((l) => !isOpen(l))];
        return (
          <>
            {foundPeople(open).map((p) => (
              <PersonOf key={p.key} person={p} today={work.today} on={p.lines.some((l) => isOn(l.number))} />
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
                    : doneSays(l, work.timeZone, work.today),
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

/** So often somebody wanted to type a name, and so often the keyboard came for it. */
const asked = makeShared({ times: 0 });
const answered = { times: 0 };

interface Typed {
  readonly words: string;
  readonly onChange: (words: string) => void;
}
/** On a tablet the box stands above the list. Whoever asked for it can type at once. */
export function BoxAboveTheList(typed: Typed) {
  const { times } = asked.useNow();
  return <OneBox key={times} times={times} {...typed} />;
}
/** A tablet that is turned makes the box anew, and nobody has asked for the keyboard again. */
function OneBox({ times, words, onChange }: Typed & { readonly times: number }) {
  const [isNew] = useState(() => times > answered.times);
  useEffect(() => {
    answered.times = times;
  }, [times]);
  return (
    <SearchBox value={words} onChange={onChange} says="Find a name" most={MOST_LETTERS} autoFocus={isNew} />
  );
}

/** The same as a page, on a phone. */
export function FindPage() {
  const isPhone = useShape() === "phone";
  const [words, setWords] = useState("");
  useEffect(() => {
    if (!isPhone) asked.set(({ times }) => ({ times: times + 1 }));
  }, [isPhone]);
  if (!isPhone) return <Instead to={paths.orders} />;
  return (
    <Page title="Find a name" home={paths.orders} gap={12}>
      <SearchBox value={words} onChange={setWords} says="A name, or a number" most={MOST_LETTERS} autoFocus />
      <Box gap={9}>{words.trim() ? <Found words={words} /> : null}</Box>
    </Page>
  );
}
