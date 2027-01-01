import { disagreeWithProblem, getShopProblem } from "@eightblocks/contracts";
import { DISAGREE_DAYS, givenFrom, SECOND_LOOK_DAYS } from "@eightblocks/core/live";
import { ask, sendFile } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { StillComing } from "@eightblocks/phone/kit/loaded";
import { Photo } from "@eightblocks/phone/kit/photo";
import { Press } from "@eightblocks/phone/kit/press";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import { asJpeg, choosePhotos, takePhoto } from "@eightblocks/phone/platform/photo";
import { useTyped } from "@eightblocks/phone/platform/typed";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Hint } from "../kit/parts";
import { paths } from "../paths";
import { usePersonPress } from "../shop/person-press";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";

const MOST_PHOTOS = 6;

/** The other side of the story (7.4). A person of ours reads both. */
export function DisagreeSheet() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const { shop } = useShop();
  const of = useAsk(getShopProblem, { params: { shop, id } }, { keep: true });
  const back = useBack(paths.problem(id));
  const { busy, wrong, run } = usePersonPress();
  const [note, setNote, wasSent] = useTyped(`disagree/${id}`, "");
  const [photos, setPhotos] = useState<readonly string[]>([]);
  const p = of.data;
  if (!p)
    return (
      <Sheet title="I disagree">
        <StillComing of={[of]} />
      </Sheet>
    );
  const first = w.firstName(p.name);
  const { state } = p;
  if (!p.disagreeBy)
    return (
      <Sheet title="I disagree">
        <T k="body">
          {state.is === "disagreed" || state.is === "settled"
            ? "You have said so already. One of us reads both sides again."
            : p.pays !== "roastery"
              ? "This one costs you nothing."
              : `More than ${w.span(DISAGREE_DAYS)} have passed, so this one is closed. Write to us if something is still wrong.`}
        </T>
      </Sheet>
    );
  const add = async (from: "camera" | "photos") => {
    const uris =
      from === "camera"
        ? [await takePhoto()].filter((x) => x !== null)
        : await choosePhotos(MOST_PHOTOS - photos.length);
    setPhotos((now) => [...now, ...uris].slice(0, MOST_PHOTOS));
  };
  const send = () =>
    run(
      async () => {
        const ids: string[] = [];
        for (const uri of photos) {
          const { id: photo } = await sendFile<{ id: string }>(
            `/v1/roaster/${shop}/photos`,
            await asJpeg(uri),
            "image/jpeg",
          );
          ids.push(photo);
        }
        await ask(disagreeWithProblem, { params: { shop, id }, body: { note: note.trim(), photos: ids } });
        wasSent();
        await renewWork();
        feel.done();
        say("Thank you. A person reads both sides again.");
        back();
      },
      (error) => (error.code === "too_late" ? "This one is closed already." : null),
    );
  return (
    <Sheet
      title="I disagree"
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button large busy={busy} off={note.trim().length < 3} onPress={() => void send()}>
            Send it
          </Button>
        </>
      }
    >
      <T k="h2">What do you see differently?</T>
      <Fields>
        <Field
          name="What happened"
          value={note}
          onChange={setNote}
          named
          tall={110}
          maxLength={2000}
          placeholder="The sticker on the bag says whole bean."
        />
      </Fields>
      {photos.length > 0 ? (
        <Box row wrap gap={10}>
          {photos.map((uri, i) => (
            <Press
              key={uri}
              label={`Take picture ${i + 1} out`}
              round={16}
              onPress={() => setPhotos((now) => now.filter((x) => x !== uri))}
              style={{ width: 76, height: 76, overflow: "hidden" }}
            >
              <Photo source={uri} alt="" style={{ flex: 1 }} />
            </Press>
          ))}
        </Box>
      ) : null}
      {photos.length < MOST_PHOTOS ? (
        <Box row wrap gap={8}>
          <Button kind="soft" small narrow icon="camera" onPress={() => void add("camera")}>
            Add a photo
          </Button>
          <Button kind="soft" small narrow icon="photo" onPress={() => void add("photos")}>
            From your pictures
          </Button>
        </Box>
      ) : null}
      <Hint>
        {`A person reads both sides again within ${w.numberWord(SECOND_LOOK_DAYS)} working days. ${first} keeps the ${givenFrom(state) === "new_bag" ? "new bag" : "money"} either way. If you are right, the money is in your next payout.`}
      </Hint>
    </Sheet>
  );
}
