import { buyItAgain, listNotes } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Loaded, TroubleCard } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Segments } from "@eightblocks/phone/kit/pick";
import { Round } from "@eightblocks/phone/kit/round";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { renewOrders } from "../orders/use-order";
import { paths } from "../paths";
import { changeBagAtHome, renewShelf, useShelf } from "./use-shelf";

export interface About {
  readonly name: string;
  readonly again: boolean | null;
  readonly note: string;
  /** The coffees of a set have no answer of their own. */
  readonly canSay: boolean;
  /** Without an answer a note can only stay with a bag. */
  readonly needsAnswer: boolean;
  readonly save: (again: boolean | null, note: string) => Promise<unknown>;
}

/** What somebody thinks of a coffee (App 6.17): of a bag at home, or of one they had. */
export function NoteScreen() {
  const { bag, number, item } = useLocalSearchParams<{ bag?: string; number?: string; item?: string }>();
  const shelf = useShelf();
  const notes = useAsk(listNotes, {}, { keep: true, when: !bag });
  const page = bag ? shelf : notes;
  const about = bag
    ? aboutBag(shelf.data, bag)
    : aboutCoffee(notes.data?.coffees.find((n) => n.number === number && n.item === item));
  if (!about)
    return (
      <Page home={paths.tried}>
        {page.data ? (
          <TroubleCard trouble="gone" title="This coffee is not in your notes." again={() => undefined} />
        ) : (
          <Loaded of={page as typeof shelf}>{() => null}</Loaded>
        )}
      </Page>
    );
  return <Edit key={about.name} about={about} home={bag ? paths.shelfBag(bag) : paths.tried} />;
}

const answer = (
  o: { readonly number: string; readonly item: string },
  again: boolean,
  note: string,
  because: "too_sour" | "too_bitter" | "too_dark" | "too_light" | "tasted_old" | null = null,
) =>
  ask(buyItAgain, {
    params: { number: o.number },
    body: { item: o.item, again, note, because: again ? null : because },
  });

export function aboutBag(shelf: ReturnType<typeof useShelf>["data"], id: string): About | null {
  const open = shelf?.bags.find((b) => b.id === id);
  if (open) {
    const order = open.order?.item ? { number: open.order.number, item: open.order.item } : null;
    return {
      name: w.shortCoffee(open.name),
      again: open.again,
      note: open.note ?? "",
      canSay: order !== null || open.order === null,
      needsAnswer: false,
      save: (again, note) =>
        order && again !== null
          ? answer(order, again, note)
          : changeBagAtHome(id, { note, ...(again === null || order ? {} : { again }) }),
    };
  }
  const old = shelf?.byHand.find((b) => b.id === id);
  if (!old) return null;
  return {
    name: w.shortCoffee(old.name),
    again: old.again,
    note: old.note ?? "",
    canSay: true,
    needsAnswer: false,
    save: (again, note) => changeBagAtHome(id, { note, ...(again === null ? {} : { again }) }),
  };
}

type Note = NonNullable<ReturnType<typeof useAsk<typeof listNotes>>["data"]>["coffees"][number];
function aboutCoffee(n: Note | undefined): About | null {
  if (!n) return null;
  return {
    name: w.shortCoffee(n.name),
    again: n.opinion?.again ?? null,
    note: n.note ?? "",
    canSay: true,
    needsAnswer: true,
    save: (again, note) => answer(n, again ?? true, note, n.because),
  };
}

type Say = "no" | "yes";
function Edit({
  about: a,
  home,
}: {
  readonly about: About;
  readonly home: ReturnType<typeof paths.shelfBag>;
}) {
  const back = useBack(home);
  const first: Say | null = a.again === null ? null : a.again ? "yes" : "no";
  const [say, setSay] = useState(first);
  const [note, setNote] = useState(a.note);
  const { busy, wrong, run, say: tell } = usePress();
  /** Whoever goes back has written it, too. Nothing is lost. */
  const leave = async () => {
    if (busy) return;
    if (say === first && note.trim() === a.note.trim()) return back();
    if (say === null && a.needsAnswer) {
      feel.no();
      return tell("Again, or not for you? One tap is enough.");
    }
    const isDone = await run(async () => {
      await a.save(say === null ? null : say === "yes", note.trim());
      await Promise.all([renewShelf(), renewOrders()]);
    });
    if (!isDone) return;
    feel.done();
    back();
  };
  return (
    <Page
      title={a.name}
      home={home}
      onLeave={() => void leave()}
      right={<Round words="Done" label="Done" saves onPress={() => void leave()} />}
    >
      {a.canSay ? (
        <Segments
          label="Would you buy it again?"
          options={[
            { key: "no", name: "Not for me" },
            { key: "yes", name: "Again" },
          ]}
          value={say}
          onChange={setSay}
        />
      ) : null}
      <Fields note="Only you see your notes.">
        <Field
          name="My note"
          tall={150}
          value={note}
          onChange={setNote}
          placeholder="Peachy as pour-over. Too light for milk."
          maxLength={500}
        />
      </Fields>
      <Wrong>{wrong}</Wrong>
      {busy ? (
        <T k="small" tone="soft" accessibilityLiveRegion="polite">
          Saving
        </T>
      ) : null}
    </Page>
  );
}
