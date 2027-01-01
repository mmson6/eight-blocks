"use client";

import {
  type AnswerOf,
  addCoffee,
  type CoffeeLine,
  pathOf,
  readLabel,
  sendShopPicture,
} from "@eightblocks/contracts";
import { LARGEST_FILE_MB } from "@eightblocks/core/live";
import {
  Button,
  Field,
  Grid,
  Icon,
  Muted,
  Panel,
  Row,
  Select,
  SmallTitle,
  Split,
  Stack,
  Text,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError, askApi } from "../browser/api";
import { type SentPhoto, sendPicture } from "../browser/photos";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { centsFrom } from "./shelf-words";

type Label = NonNullable<AnswerOf<typeof readLabel>["label"]>;

/** Four things are enough: name, taste, a price, a roast day (Web 8.12). */
export function NewCoffee({
  shop,
  days,
  coffees,
  readsLabels,
}: {
  readonly shop: string;
  readonly days: readonly { readonly id: string; readonly weekday: number }[];
  readonly coffees: readonly CoffeeLine[];
  readonly readsLabels: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [taste, setTaste] = useState("");
  const [notes, setNotes] = useState("");
  const [price, setPrice] = useState("");
  const [on, setOn] = useState(days[0]?.id ?? "");
  const [photo, setPhoto] = useState<SentPhoto | null>(null);
  const [label, setLabel] = useState<Label | null>(null);
  const [reading, setReading] = useState<"" | "busy" | "nothing">("");
  const { busy, wrong, setWrong, run } = useCall();
  const grams = label?.grams ?? 340;

  const read = async (file: File | undefined) => {
    if (!file) return;
    setReading("busy");
    setWrong("");
    try {
      const sent = await sendPicture(pathOf(sendShopPicture, { params: { shop, what: "coffee" } }), file);
      setPhoto(sent);
      const { label: found } = (await sendPicture(
        pathOf(readLabel, { params: { shop } }),
        file,
      )) as unknown as AnswerOf<typeof readLabel>;
      setLabel(found);
      setReading(found ? "" : "nothing");
      if (found?.name) setName(found.name);
      if (found && found.notes.length > 0) setNotes(found.notes.join(", "));
    } catch (error) {
      setReading("");
      setWrong(
        error instanceof ApiError && error.code === "invalid_request"
          ? `We cannot read this file. Please send a photo, JPG or PNG, up to ${LARGEST_FILE_MB} MB.`
          : "We cannot read labels right now. Please type it in, it is short.",
      );
    }
  };

  const save = (publish: boolean) => {
    const cents = centsFrom(price);
    if (price.trim() !== "" && !cents) return setWrong("Write the price like 21.00.");
    if (name.trim() === "") return setWrong("Give it a name.");
    void run(async () => {
      const { id, isOnPage } = await askApi(addCoffee, {
        params: { shop },
        body: {
          name: name.trim(),
          taste: (taste || null) as CoffeeLine["taste"],
          notes: notes
            .split(/[,;]/)
            .map((n) => n.trim())
            .filter(Boolean)
            .slice(0, 6),
          cents,
          grams,
          days: on === "all" ? days.map((d) => d.id) : on ? [on] : [],
          publish,
          origin: label?.origin,
          producer: label?.producer,
          process: label?.process,
          variety: label?.variety,
          roastLevel: label?.roastLevel,
          upload: photo?.id,
        },
      });
      // Whatever is still needed stands on its page.
      router.push(paths.shop(shop, isOnPage ? "coffees" : `coffees/${id}`));
      router.refresh();
    });
  };
  const copy = (from: string) =>
    run(async () => {
      const source = coffees.find((c) => c.id === from);
      const { id } = await askApi(addCoffee, {
        params: { shop },
        body: { name: `${source?.name ?? ""}, copy`.slice(0, 80), copyOf: from },
      });
      router.push(paths.shop(shop, `coffees/${id}`));
    });

  const missing = [
    name.trim() ? null : ["A name", null],
    taste ? null : ["Taste", "Customers filter by it."],
    centsFrom(price) ? null : ["A price", null],
    on ? null : ["A roast day", "Coffee without a date is never sold here."],
    photo ? null : ["A photo", "You can sell without one. But it is the first thing people look at."],
  ].filter((m) => m !== null) as [string, string | null][];
  const copyable = coffees.filter((c) => c.kind === "coffee" && c.state.is !== "archived");
  return (
    <Split
      width={320}
      gap={[28, 56]}
      side={
        <Stack gap={16}>
          <Panel>
            <Stack gap={8}>
              <SmallTitle as="h2">Four things are enough</SmallTitle>
              <Muted as="p">
                Name, taste, a price, a roast day. Notes, origin, recipe, and more sizes can come later.
              </Muted>
            </Stack>
          </Panel>
          <Panel>
            <Stack gap={8}>
              <SmallTitle as="h2">Still missing</SmallTitle>
              {missing.length === 0 ? (
                <Muted as="p">Nothing. It can go on sale.</Muted>
              ) : (
                <ul className="plain-list">
                  {missing.map(([what, why]) => (
                    <li key={what}>
                      <Text strong size={15}>
                        {what}
                      </Text>
                      {why ? (
                        <Muted as="p" size={14}>
                          {why}
                        </Muted>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </Stack>
          </Panel>
          {copyable.length > 0 ? (
            <Select
              label="Or copy one of my coffees"
              value=""
              disabled={busy}
              onChange={(e) => e.target.value && copy(e.target.value)}
              options={[
                { value: "", label: "Choose one" },
                ...copyable.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
          ) : null}
        </Stack>
      }
    >
      <Stack gap={[24, 32]}>
        {readsLabels ? (
          <Panel>
            <div className="label-card">
              <div>
                {photo ? <img src={photo.url} alt="" className="label-photo" /> : null}
                <Stack gap={2}>
                  <SmallTitle as="h2">Take a photo of the bag</SmallTitle>
                  <Muted as="p">
                    {reading === "nothing"
                      ? "We see no label in this photo. Type it in, the photo stays."
                      : label
                        ? "This is what we read. Please check it."
                        : "We read name, origin, notes, and size from the label. You check it."}
                  </Muted>
                </Stack>
              </div>
              <label className="btn btn--second btn--small" aria-busy={reading === "busy" || undefined}>
                <Icon name="cam" size={18} />
                {reading === "busy" ? "Reading…" : photo ? "Another photo" : "Choose a photo"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => {
                    void read(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          </Panel>
        ) : null}
        <Stack gap={16}>
          <Field
            label="Name"
            placeholder="Peru La Coipa"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Grid cols={[1, 2]} gap={14}>
            <Select
              label="Taste"
              value={taste}
              onChange={(e) => setTaste(e.target.value)}
              help="Pick one. Customers filter by it."
              options={[
                { value: "", label: "Choose one" },
                ...Object.entries(w.TASTES).map(([value, words]) => ({ value, label: words })),
              ]}
            />
            <Field
              label="Three tasting notes"
              optional
              placeholder="red apple, caramel, cocoa"
              maxLength={120}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
            <Field
              label={`Price of a ${w.weight(grams)} bag`}
              placeholder="21.00"
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
            <Select
              label="Roast day"
              value={on}
              onChange={(e) => setOn(e.target.value)}
              options={
                days.length === 0
                  ? [{ value: "", label: "None yet" }]
                  : [
                      ...days.map((d) => ({ value: d.id, label: w.weekdayLong(d.weekday) })),
                      ...(days.length > 1
                        ? [{ value: "all", label: days.length === 2 ? "Both" : "All of them" }]
                        : []),
                    ]
              }
              help={days.length === 0 ? "Add your roast days first. Until then it is a draft." : undefined}
            />
          </Grid>
          {label?.origin || label?.producer || label?.process || label?.variety ? (
            <Muted as="p">
              Also from the label:{" "}
              {[label.origin, label.producer, label.process, label.variety].filter(Boolean).join(", ")}. You
              can change it on the next page.
            </Muted>
          ) : null}
        </Stack>
        <Wrong>{wrong}</Wrong>
        <Row gap={12} wrap>
          <Button full="phone" busy={busy || reading === "busy"} onClick={() => save(true)}>
            Put it on sale
          </Button>
          <Button look="second" full="phone" busy={busy || reading === "busy"} onClick={() => save(false)}>
            Save as a draft
          </Button>
        </Row>
      </Stack>
    </Split>
  );
}
