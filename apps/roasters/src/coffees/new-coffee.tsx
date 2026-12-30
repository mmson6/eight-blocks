import { type AnswerOf, addCoffee, type CoffeeSheet, type readLabel } from "@eightblocks/contracts";
import { ApiError, ask, sendFile } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { CameraSign } from "@eightblocks/phone/kit/camera-page";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { useBack, useGoInstead } from "@eightblocks/phone/kit/go";
import { Page } from "@eightblocks/phone/kit/page";
import { Chip } from "@eightblocks/phone/kit/pick";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { Unfold } from "@eightblocks/phone/kit/unfold";
import { useLook } from "@eightblocks/phone/look/look";
import { feel } from "@eightblocks/phone/platform/feel";
import { asJpeg } from "@eightblocks/phone/platform/photo";
import * as w from "@eightblocks/words";
import { Image } from "expo-image";
import { useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Choice } from "../kit/parts";
import { useShape } from "../kit/shape";
import { TakePicture } from "../kit/take-picture";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { renewCoffees, useCoffees } from "./coffees";

type Label = NonNullable<AnswerOf<typeof readLabel>["label"]>;
/** What we know when the form opens. */
interface Start {
  readonly label: Label | null;
  /** The photo as it is on this phone, and what our server calls it. */
  readonly picture: string | null;
  readonly upload: string | null;
  /** Why nothing was read. */
  readonly says: string | null;
}
const NOTHING: Start = { label: null, picture: null, upload: null, says: null };
const SHAPE = 5 / 4;

/** A new coffee from a photo of its label (5.5, 5.6). Whoever has no bag at hand types it. */
export function NewCoffeePage() {
  const [start, setStart] = useState<Start | null>(null);
  if (!start) return <TakeLabel onDone={setStart} />;
  return <Check start={start} onAgain={() => setStart(null)} />;
}

function TakeLabel({ onDone }: { readonly onDone: (start: Start) => void }) {
  const { shop } = useShop();
  const { width, height } = useLook();
  const isWide = useShape() === "wide";
  const { data } = useCoffees();
  const [isReading, setIsReading] = useState(false);
  const [says, setSays] = useState<string | null>(null);
  const read = async (uri: string) => {
    setIsReading(true);
    setSays("One moment. We read the label.");
    try {
      const { id } = await sendFile<{ id: string }>(
        `/v1/roaster/${shop}/pictures/coffee`,
        await asJpeg(uri, SHAPE),
        "image/jpeg",
      );
      const label = data?.readsLabels
        ? (
            await sendFile<AnswerOf<typeof readLabel>>(
              `/v1/roaster/${shop}/label`,
              await asJpeg(uri),
              "image/jpeg",
            ).catch(() => ({ label: null }))
          ).label
        : null;
      onDone({
        label,
        picture: uri,
        upload: id,
        says: label ? null : "We could not read a label on this photo. Type it in, the photo stays.",
      });
    } catch (error) {
      setIsReading(false);
      setSays(
        error instanceof ApiError && error.code === "invalid_request"
          ? "We cannot read this file. Try another photo."
          : "It did not get through. Try once more, or type it in.",
      );
    }
  };
  const frame = Math.min(isWide ? height * 0.6 : width * 0.78, height * 0.44);
  return (
    <TakePicture
      title="Take a picture of the label."
      sub={says ?? "We read the name, the origin, the notes and the weight."}
      isReading={isReading}
      home={paths.coffees}
      onTaken={read}
      orElse="Turn it on in the settings, choose a photo, or type it."
      type={{ onPress: () => onDone(NOTHING) }}
      frame={
        <Box flex at="center" spread="center">
          <View
            style={{
              height: frame,
              aspectRatio: 1 / SHAPE,
              borderRadius: 28,
              borderWidth: 3,
              borderColor: "#FFFFFF",
            }}
          />
        </Box>
      }
    />
  );
}

const TASTES = Object.keys(w.TASTES) as readonly NonNullable<CoffeeSheet["taste"]>[];
const listed = (label: Label | null): number =>
  label === null
    ? 0
    : [label.name, label.origin, label.notes.length > 0, label.grams, label.producer, label.process].filter(
        Boolean,
      ).length;

function Check({ start, onAgain }: { readonly start: Start; readonly onAgain: () => void }) {
  const { shop } = useShop();
  const { c } = useLook();
  const insets = useSafeAreaInsets();
  const isPhone = useShape() === "phone";
  const isWide = useShape() === "wide";
  const back = useBack(paths.coffees);
  const instead = useGoInstead();
  const { busy, wrong, run } = usePress();
  const { data } = useCoffees();
  const { label } = start;
  const [name, setName] = useState(label?.name ?? "");
  const [origin, setOrigin] = useState(label?.origin ?? "");
  const [notes, setNotes] = useState(label?.notes.join(", ") ?? "");
  const [size, setSize] = useState(label?.grams ? w.weight(label.grams) : "12 oz");
  const [price, setPrice] = useState("");
  const [taste, setTaste] = useState<CoffeeSheet["taste"]>(null);
  const [days, setDays] = useState<readonly string[] | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const all = data?.days ?? [];
  // Most shops roast everything on each of their days.
  const on = days ?? all.map((d) => d.id);
  const grams = w.gramsTyped(size);
  const cents = w.centsTyped(price);
  const missing = [
    ...(name.trim() ? [] : ["a name"]),
    ...(taste ? [] : ["how it tastes"]),
    ...(cents ? [] : ["a price"]),
    ...(grams ? [] : ["its weight"]),
    ...(on.length > 0 ? [] : ["a roast day"]),
  ];
  const save = (publish: boolean) =>
    run(async () => {
      const { id, status } = await ask(addCoffee, {
        params: { shop },
        body: {
          name: name.trim(),
          taste,
          notes: notes
            .split(",")
            .map((n) => n.trim())
            .filter(Boolean)
            .slice(0, 6),
          cents,
          grams: grams ?? 340,
          days: [...on],
          publish,
          origin: origin.trim() || null,
          producer: label?.producer ?? null,
          process: label?.process ?? null,
          variety: label?.variety ?? null,
          roastLevel: label?.roastLevel ?? null,
          upload: start.upload,
        },
      });
      await renewCoffees();
      feel.done();
      say(status === "published" ? `${name.trim()} is on sale.` : `${name.trim()} is a draft.`);
      instead(paths.coffee(id));
    });
  const n = listed(label);
  const title = label ? `We read ${w.numberWord(n)} ${n === 1 ? "thing" : "things"}.` : "A new coffee.";
  const sub = label
    ? `Check them once.${missing.length > 0 ? ` Still missing: ${w.list(missing)}.` : ""}`
    : (start.says ?? "Four things are enough to sell it.");
  const picture = start.picture ? (
    <Image
      source={start.picture}
      contentFit="cover"
      accessibilityLabel="Your photo of the bag"
      style={isPhone ? { width: 72, height: 90, borderRadius: 14 } : { width: "100%", height: "100%" }}
    />
  ) : null;
  const form = (
    <>
      <Box row gap={16} at="start">
        {isPhone ? picture : null}
        <Box flex gap={4}>
          <T k={isPhone ? "h2" : "h1"}>{title}</T>
          <T tone="soft">{sub}</T>
        </Box>
      </Box>
      <Fields>
        <Field name="Name" value={name} onChange={setName} maxLength={80} />
        <Field name="Origin" value={origin} onChange={setOrigin} maxLength={120} />
        <Field
          name="Notes"
          value={notes}
          onChange={setNotes}
          placeholder="Honey, almond, plum"
          maxLength={240}
        />
      </Fields>
      <Rows>
        <Unfold
          title="How does it taste?"
          end={taste ? w.taste(taste) : "Choose one"}
          isOpen={isOpen}
          onPress={() => setIsOpen(!isOpen)}
          flush
        >
          {TASTES.map((key) => (
            <Row
              key={key}
              title={w.taste(key)}
              on={taste === key}
              unmarked
              picture={<Choice on={taste === key} />}
              onPress={() => {
                feel.tick();
                setTaste(key);
                setIsOpen(false);
              }}
            />
          ))}
        </Unfold>
      </Rows>
      <Fields>
        <Field
          name="Price"
          value={price}
          onChange={setPrice}
          keyboardType="decimal-pad"
          placeholder="22.00"
          maxLength={8}
        />
        <Field
          name="Weight of the bag"
          value={size}
          onChange={setSize}
          maxLength={12}
          wrong={size.trim() && !grams ? "Write it as it stands on the bag: 12 oz, 2 lb, 250 g." : undefined}
        />
      </Fields>
      {all.length > 0 ? (
        <Card gap={12}>
          <T k="row" w={600}>
            Roasted on
          </T>
          <Box row wrap gap={8}>
            {all.map((d) => (
              <Chip
                key={d.id}
                on={on.includes(d.id)}
                onPress={() => setDays(on.includes(d.id) ? on.filter((x) => x !== d.id) : [...on, d.id])}
              >
                {w.weekdayLong(d.weekday)}
              </Chip>
            ))}
          </Box>
        </Card>
      ) : null}
      {start.picture ? (
        <Button kind="plain" onPress={onAgain}>
          Another photo
        </Button>
      ) : null}
    </>
  );
  const footer = (
    <>
      <Wrong>{wrong}</Wrong>
      <T k="small" tone="soft" center>
        Whoever follows you hears about it at 8:00 am.
      </T>
      <Button large busy={busy} off={missing.length > 0} onPress={() => void save(true)}>
        Put it on sale
      </Button>
      <Button kind="plain" busy={busy} off={!name.trim()} onPress={() => void save(false)}>
        Keep it as a draft
      </Button>
    </>
  );
  const page = (
    <Page
      leave={isWide && picture ? "none" : "close"}
      onLeave={back}
      home={paths.coffees}
      gap={16}
      wide={isWide && picture !== null}
      footer={footer}
    >
      {form}
    </Page>
  );
  if (!isWide || !picture) return page;
  return (
    <View style={{ flex: 1, flexDirection: "row" }}>
      <View style={{ flex: 0.72, backgroundColor: c.fill }}>
        {picture}
        <View style={{ position: "absolute", left: 20, top: insets.top + 14 }}>
          <CameraSign icon="close" label="Close" onPress={back} />
        </View>
      </View>
      <View style={{ flex: 1 }}>{page}</View>
    </View>
  );
}
