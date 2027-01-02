import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { CameraPage, CameraWords } from "@eightblocks/phone/kit/camera-page";
import { useBack, useGo } from "@eightblocks/phone/kit/go";
import type { Camera } from "@eightblocks/phone/platform/camera";
import { feel } from "@eightblocks/phone/platform/feel";
import { choosePhotos } from "@eightblocks/phone/platform/photo";
import { useIsFocused } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { paths } from "../paths";
import { readPicture } from "../platform/read-picture";
import { todayHere } from "./bag-facts";
import { type Draft, EMPTY_DRAFT, keepDraft, USUAL_GRAMS } from "./draft";
import { type KnownCoffee, useKnownCoffees } from "./known";
import { type Label, type ReadLine, readLabel } from "./label";

/** From one look to the next. A phone needs about half of it to read a picture. */
const EVERY_MS = 700;
/** So many looks more for the roast date, once the name is clear. Then somebody types the date in. */
const LOOKS_MORE = 4;
const NOTHING: Label<KnownCoffee> = { coffee: null, name: null, roastedOn: null, grams: null };

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

const asDraft = (l: Label<KnownCoffee>): Draft => ({
  ...EMPTY_DRAFT,
  coffeeId: l.coffee?.id ?? null,
  look: l.coffee?.look ?? null,
  name: l.name ?? "",
  roaster: l.coffee?.shop ?? "",
  roastedOn: l.roastedOn,
  grams: l.grams ?? USUAL_GRAMS,
});

/** Any bag, also one from a shop that is not here (App 6.6). Nobody presses a button: the phone looks until it has read it. */
export function ScanScreen() {
  const go = useGo();
  const back = useBack(paths.shelf);
  const camera = useRef<Camera>(null);
  const isHere = useIsFocused();
  const known = useKnownCoffees();
  const knownNow = useRef(known);
  const [says, setSays] = useState("We read the name and the roast date");
  useEffect(() => {
    knownNow.current = known;
  }, [known]);

  /** A coffee that we know is a question. Of another one we know only what stands on it, so somebody fills in the rest. */
  const open = (label: Label<KnownCoffee>) => {
    feel.done();
    keepDraft(asDraft(label));
    go(label.coffee ? paths.scanned : paths.addBag);
  };
  const openNow = useRef(open);
  useEffect(() => {
    openNow.current = open;
  });

  useEffect(() => {
    if (!isHere) return;
    let goes = true;
    let best = NOTHING;
    let looksWithName = 0;
    /** One picture may show the name and the next one the date, so what was read stays. */
    const see = (lines: readonly ReadLine[]): boolean => {
      const now = readLabel(lines, knownNow.current, todayHere());
      best = {
        coffee: now.coffee ?? best.coffee,
        name: now.coffee?.name ?? best.coffee?.name ?? now.name ?? best.name,
        roastedOn: now.roastedOn ?? best.roastedOn,
        grams: now.grams ?? best.grams,
      };
      if (!best.coffee && !(best.name && best.roastedOn)) return false;
      looksWithName++;
      // Without a coffee that we know, one more look: the first picture is often not sharp yet.
      return best.coffee ? best.roastedOn !== null || looksWithName > LOOKS_MORE : looksWithName > 2;
    };
    const look = async () => {
      while (goes) {
        await wait(EVERY_MS);
        const uri = goes ? await camera.current?.take() : null;
        if (!uri) continue;
        const lines = await readPicture(uri, true);
        if (goes && see(lines)) return openNow.current(best);
      }
    };
    void look();
    return () => {
      goes = false;
    };
  }, [isHere]);

  const choose = async () => {
    const [uri] = await choosePhotos(1);
    if (!uri) return;
    const label = readLabel(await readPicture(uri, false), knownNow.current, todayHere());
    if (label.coffee || label.name) return open(label);
    feel.no();
    setSays("We cannot read this photo. Try another one, or type it in");
  };
  const typeIt = () => {
    keepDraft(null);
    go(paths.addBag);
  };
  return (
    <CameraPage
      camera={camera}
      reads
      frame={{ side: 52, top: 120, height: 420 }}
      onClose={back}
      onChoose={() => void choose()}
      orElse={{ name: "Type it in", run: typeIt }}
    >
      <CameraWords title="Point at the label" sub={says} />
      <Box row gap={10}>
        <Button kind="onPicture" flex onPress={() => void choose()}>
          Pick a photo
        </Button>
        <Button kind="onPicture" flex onPress={typeIt}>
          Type it in
        </Button>
      </Box>
    </CameraPage>
  );
}
