import { CoffeeColor, type CoffeeSheet, changeCoffee, setCoffeePhotos } from "@eightblocks/contracts";
import { isOnPage } from "@eightblocks/core/live";
import { ask, sendFile } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { BagPicture } from "@eightblocks/phone/kit/coffee";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Icon } from "@eightblocks/phone/kit/icon";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Press } from "@eightblocks/phone/kit/press";
import { CARD_ROUND } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { On, T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { feel } from "@eightblocks/phone/platform/feel";
import { asJpeg, choosePhotos, takePhoto } from "@eightblocks/phone/platform/photo";
import * as w from "@eightblocks/words";
import { Image } from "expo-image";
import { useState } from "react";
import { View } from "react-native";
import { useLeave } from "../kit/beside";
import { Pane } from "../kit/pane";
import { Hint } from "../kit/parts";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { bagIsLost, renewCoffees, useCoffee, useCoffees } from "./coffees";

/** Its picture, and the color on which it stands everywhere (5.8). */
export function PhotoPage({ id = "" }: { readonly id?: string }) {
  const of = useCoffee(id);
  if (!of.data)
    return (
      <Pane title="Photo" leave="close" home={paths.coffees}>
        <Loaded of={of} needs="Its photo">
          {() => null}
        </Loaded>
      </Pane>
    );
  return <Look key={id} coffee={of.data} />;
}

/** The pictures of our pages are four wide and five high. */
const SHAPE = 5 / 4;
const MOST = 8;

function Look({ coffee: c }: { readonly coffee: CoffeeSheet }) {
  const { shop } = useShop();
  const isPhone = useShape() === "phone";
  const { data: list } = useCoffees();
  const leave = useLeave(paths.coffee(c.id));
  const { busy, wrong, run } = usePress();
  const [picture, setPicture] = useState<string | null>(null);
  /** null: as it tastes. */
  const [chosen, setChosen] = useState<CoffeeSheet["color"]>(c.color);
  const color = chosen ?? c.colorByTaste;
  const field = fieldOf(color);
  const taken = new Set(
    (list?.coffees ?? []).filter((x) => x.id !== c.id && isOnPage(x.state)).map((x) => x.look.color),
  );
  const isNew = picture !== null || chosen !== c.color;
  const get = async (from: "camera" | "photos") => {
    const uri = from === "camera" ? await takePhoto() : ((await choosePhotos(1))[0] ?? null);
    if (uri) setPicture(uri);
  };
  const save = () =>
    run(async () => {
      if (picture) {
        const { id: upload } = await sendFile<{ id: string }>(
          `/v1/roaster/${shop}/pictures/coffee`,
          await asJpeg(picture, SHAPE),
          "image/jpeg",
        );
        const others = c.photos.map((p) => ({ id: p.id }));
        await ask(setCoffeePhotos, {
          params: { shop, id: c.id },
          body: { photos: [{ upload }, ...others].slice(0, MOST) },
        });
      }
      if (chosen !== c.color)
        await ask(changeCoffee, { params: { shop, id: c.id }, body: { color: chosen } });
      await renewCoffees();
      feel.done();
      say(
        picture
          ? "Your page shows the new photo. In the app the bag stands alone in a few minutes."
          : "Saved.",
      );
      leave();
    });
  const why =
    chosen === null
      ? c.notes.length > 0
        ? `${w.sentence(color)}, from your first tasting note.`
        : `${w.sentence(color)}, until there are tasting notes.`
      : `${w.sentence(color)}, because you chose it.`;
  return (
    <Pane
      title="Photo"
      leave="close"
      home={paths.coffee(c.id)}
      gap={14}
      long
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button large busy={busy} off={!isNew} onPress={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      <On field={field}>
        <View
          style={{
            height: isPhone ? 262 : 330,
            borderRadius: CARD_ROUND,
            backgroundColor: field.field,
            alignItems: "center",
            justifyContent: "flex-end",
            overflow: "hidden",
          }}
        >
          {picture ? (
            <Image
              source={picture}
              contentFit="cover"
              accessibilityLabel="Your new photo"
              style={{
                height: isPhone ? 222 : 290,
                aspectRatio: 1 / SHAPE,
                borderRadius: 14,
                marginBottom: 20,
              }}
            />
          ) : (
            <BagPicture look={{ ...c.look, color }} height={isPhone ? 236 : 304} alt={`A bag of ${c.name}`} />
          )}
        </View>
      </On>
      <Box row gap={10}>
        <Button kind="soft" icon="camera" flex onPress={() => void get("camera")}>
          Take a photo
        </Button>
        <Button kind="soft" icon="photo" flex onPress={() => void get("photos")}>
          Choose one
        </Button>
      </Box>
      {picture === null && bagIsLost(c) ? (
        <Hint icon="camera" shade="amber">
          We could not find the bag in your photo, so the app shows a drawn one. Take it once more, in front
          of a plain wall.
        </Hint>
      ) : (
        <T k="small" tone="soft">
          We cut the bag out for the app. A plain wall behind it helps. Your page shows the whole photo.
        </T>
      )}
      <T k="h2" style={{ marginTop: 6 }}>
        What color does it taste like?
      </T>
      <Colors chosen={color} taken={taken} onChoose={(next) => setChosen(next)} />
      <T k="small" tone="soft">
        {`${why} A small bag means that another coffee of yours has this color.`}
      </T>
      {chosen === null ? null : (
        <Button kind="plain" onPress={() => setChosen(null)}>
          Let its taste decide
        </Button>
      )}
    </Pane>
  );
}

function Colors({
  chosen,
  taken,
  onChoose,
}: {
  readonly chosen: string;
  readonly taken: ReadonlySet<string>;
  readonly onChoose: (color: NonNullable<CoffeeSheet["color"]>) => void;
}) {
  const { c } = useLook();
  const inRow = useShape() === "phone" ? 6 : 9;
  const all = CoffeeColor.options as readonly NonNullable<CoffeeSheet["color"]>[];
  const rows = Array.from({ length: Math.ceil(all.length / inRow) }, (_, i) =>
    all.slice(i * inRow, (i + 1) * inRow),
  );
  return (
    <Box gap={8} role="radiogroup" aria-label="Color">
      {rows.map((row) => (
        <Box key={row[0]} row gap={8}>
          {row.map((color) => {
            const field = fieldOf(color);
            const on = color === chosen;
            return (
              <Press
                key={color}
                role="radio"
                on={on}
                label={`${w.sentence(color)}${taken.has(color) ? ", another coffee has it" : ""}${color === "sage" ? ", for decaf" : ""}`}
                round={18}
                onPress={() => {
                  feel.tick();
                  onChoose(color);
                }}
                style={{
                  flex: 1,
                  height: 52,
                  padding: 4,
                  borderRadius: 18,
                  borderWidth: 3,
                  borderColor: on ? c.ink : "transparent",
                }}
              >
                <View
                  style={{
                    flex: 1,
                    borderRadius: 12,
                    backgroundColor: field.field,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {taken.has(color) ? (
                    <Icon name="bag" size={18} color={field.ink} stroke={2} />
                  ) : color === "sage" ? (
                    <T k="tiny" w={600} color={field.ink} maxFontSizeMultiplier={1}>
                      Decaf
                    </T>
                  ) : null}
                </View>
              </Press>
            );
          })}
        </Box>
      ))}
    </Box>
  );
}
