import { type BrewVerdict, saveBrew } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Page } from "@eightblocks/phone/kit/page";
import { Segments } from "@eightblocks/phone/kit/pick";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useRouter } from "expo-router";
import { useState } from "react";
import { paths } from "../paths";
import { Gone } from "../screens/gone";
import { aboutBag } from "../shelf/note";
import { renewShelf, useShelf } from "../shelf/use-shelf";
import { timeSays } from "./clock";
import { cupsOf, type Guide, guideByKey, nextTime } from "./guides";
import { type Cup, lastCup } from "./result";
import { type Source, useBrewSource } from "./source";

/** "2:48. Right on time." (App 6.13), and how it was. */
export function BrewedScreen() {
  const [cup] = useState(lastCup);
  const source = useBrewSource(cup?.from ?? {});
  const guide = cup ? guideByKey(source.guides, cup.guide) : undefined;
  if (cup && guide) return <OneCup cup={cup} guide={guide} source={source} />;
  if (cup && source.waits) return null;
  return (
    <Gone
      title="Nothing was brewed yet."
      text="Start with one of the guides."
      home={paths.brewGuides}
      go="See the guides"
    />
  );
}

const VERDICTS: readonly { readonly key: BrewVerdict; readonly name: string }[] = [
  { key: "sour", name: "Sour" },
  { key: "right", name: "Just right" },
  { key: "bitter", name: "Bitter" },
];

function OneCup({
  cup,
  guide: g,
  source,
}: {
  readonly cup: Cup;
  readonly guide: Guide;
  readonly source: Source;
}) {
  const { bag, last } = source;
  const router = useRouter();
  const back = useBack(bag ? paths.shelfBag(bag.id) : paths.brewGuides);
  const shelf = useShelf().data;
  const about = bag ? aboutBag(shelf, bag.id) : null;
  const [verdict, setVerdict] = useState<BrewVerdict | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const note = typed ?? about?.note ?? "";
  const { busy, wrong, run } = usePress();
  const left = bag ? Math.max(0, bag.cups - cupsOf(g.coffeeGrams)) : null;
  const title =
    cup.seconds === null
      ? "Enjoy it."
      : [`${w.minutesAndSeconds(cup.seconds)}.`, timeSays(cup.seconds, g.seconds)].filter(Boolean).join(" ");
  const save = async () => {
    if (!bag) return back();
    const isDone = await run(async (key) => {
      await ask(
        saveBrew,
        {
          body: {
            bag: bag.id,
            method: g.method,
            coffeeGrams: g.coffeeGrams,
            ...(verdict ? { verdict } : {}),
          },
        },
        { key },
      );
      if (about && note.trim() !== about.note.trim()) await about.save(about.again, note.trim());
      await renewShelf();
    });
    if (!isDone) return;
    feel.done();
    say({ text: "Saved with this bag", look: bag.look });
    // There it stands: a cup less, and the note.
    router.dismissTo(paths.shelfBag(bag.id));
  };
  return (
    <Page
      title={title}
      leave="close"
      home={paths.shelf}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button onPress={() => void save()} busy={busy}>
            {bag ? "Save" : "Done"}
          </Button>
        </>
      }
    >
      <T k="body" tone="soft">
        {last.isWhole
          ? "How was it? Your answer changes the grind we suggest next time."
          : "How was it? Your answer changes what we suggest next time."}
      </T>
      <Segments label="How was it?" options={VERDICTS} value={verdict} onChange={setVerdict} />
      {bag ? (
        <Fields>
          <Field
            name="A note for yourself"
            tall
            value={note}
            onChange={setTyped}
            placeholder="A note for yourself"
            maxLength={500}
          />
        </Fields>
      ) : null}
      {bag || verdict ? (
        <Rows>
          {left === null ? null : <Row title="Cups left" end={String(left)} />}
          {verdict ? <Row title="Next time" end={nextTime(verdict, last.isWhole, g.method)} /> : null}
        </Rows>
      ) : null}
    </Page>
  );
}
