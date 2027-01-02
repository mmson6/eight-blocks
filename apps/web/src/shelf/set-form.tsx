"use client";

import { type AnswerOf, type CoffeeLine, type CoffeeSheet, lookAtSet, saveSet } from "@eightblocks/contracts";
import { isOnPage } from "@eightblocks/core/live";
import {
  Amount,
  Button,
  Field,
  Grid,
  IconButton,
  Muted,
  Panel,
  Photo,
  Row,
  Select,
  SmallTitle,
  Split,
  Stack,
  Text,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { centsFrom, daysShort, inField } from "./shelf-words";

type Look = AnswerOf<typeof lookAtSet>;
const MOST = 6;
const BAGS = [
  { grams: 113, label: "4 oz each" },
  { grams: 170, label: "6 oz each" },
  { grams: 227, label: "8 oz each" },
  { grams: 340, label: "12 oz each" },
];

/** Two or three coffees, one price, one roast (Web 8.21). */
export function SetForm({
  shop,
  coffees,
  set,
}: {
  readonly shop: string;
  readonly coffees: readonly CoffeeLine[];
  readonly set: CoffeeSheet | null;
}) {
  const router = useRouter();
  const [name, setName] = useState(set?.name ?? "");
  const [ids, setIds] = useState<readonly string[]>(set?.set.map((s) => s.coffee) ?? []);
  const [grams, setGrams] = useState(set?.set[0]?.grams ?? 170);
  const [price, setPrice] = useState(set?.sizes[0] ? inField(set.sizes[0].cents) : "");
  const [most, setMost] = useState(set?.maxBags?.toString() ?? "");
  const [look, setLook] = useState<Look | null>(null);
  const { busy, wrong, setWrong, run } = useCall();
  const cents = centsFrom(price);
  const key = ids.join();
  useEffect(() => {
    if (key === "") return setLook(null);
    let over = false;
    const wait = setTimeout(() => {
      askApi(lookAtSet, {
        params: { shop },
        body: { items: key.split(",").map((coffee) => ({ coffee, grams })), cents },
      })
        .then((a) => !over && setLook(a))
        .catch(() => undefined);
    }, 200);
    return () => {
      over = true;
      clearTimeout(wait);
    };
  }, [key, grams, cents, shop]);

  const save = (publish: boolean) => {
    if (name.trim() === "") return setWrong("Give the set a name.");
    if (ids.length < 2) return setWrong("A set needs at least two coffees.");
    if (!cents || cents < 100) return setWrong("Write a price, such as 34.00.");
    const atMost = w.mostBags(most);
    if (atMost === false)
      return setWrong("The most sets in one roast is a number such as 20. Without a limit, leave it empty.");
    void run(async () => {
      const { isOnPage: isPublished } = await askApi(saveSet, {
        params: { shop },
        body: {
          id: set?.id,
          name: name.trim(),
          items: ids.map((coffee) => ({ coffee, grams })),
          cents,
          maxPerRoast: atMost,
          publish,
        },
      });
      if (publish && !isPublished) {
        setWrong("It is saved as a draft. These coffees share no roast day, so the set would have no date.");
        router.refresh();
        return;
      }
      router.push(paths.shop(shop, "coffees"));
      router.refresh();
    });
  };
  const isPublic = set !== null && isOnPage(set.state);
  // Sets that are packed already, and what is in them.
  const packed = set?.sizes.reduce((n, s) => n + (s.ready?.bags ?? 0), 0) ?? 0;
  const inside = (all: readonly string[], each: number) => [...all].sort().join() + each;
  const isOther =
    set !== null &&
    inside(ids, grams) !==
      inside(
        set.set.map((s) => s.coffee),
        set.set[0]?.grams ?? 0,
      );
  const free = coffees.filter((c) => c.kind === "coffee" && isOnPage(c.state) && !ids.includes(c.id));
  const together = look && ids.length > 1;
  return (
    <Split
      width={320}
      gap={[28, 56]}
      side={
        <Stack gap={16}>
          {look?.leavesCents != null ? (
            <Panel>
              <Stack gap={8}>
                <SmallTitle as="h2">What a set leaves</SmallTitle>
                <Amount size={36}>{w.usd(look.leavesCents)}</Amount>
                <Muted as="p">
                  One card payment and one box for {w.numberWord(ids.length)} bags. That is{" "}
                  {w.usd(Math.round(look.leavesCents / ids.length))} a bag of {w.weight(grams)}, from somebody
                  who buys again.
                </Muted>
              </Stack>
            </Panel>
          ) : null}
          <Stack gap={4}>
            <SmallTitle as="h2">All from one roast day</SmallTitle>
            <Muted as="p">So the set has one date, and nobody waits for the third bag.</Muted>
          </Stack>
          <Stack gap={4}>
            <SmallTitle as="h2">Good for</SmallTitle>
            <Muted as="p">People who do not know you yet, and presents.</Muted>
          </Stack>
        </Stack>
      }
    >
      <Stack gap={[24, 32]}>
        <Field
          label="Name"
          placeholder="The Tuesday Three"
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Stack gap={10} as="section">
          <SmallTitle as="h2">Which coffees</SmallTitle>
          {ids.length > 0 ? (
            <ul className="rows rows--lined" aria-label="Coffees in this set">
              {ids.map((id) => {
                const c = coffees.find((x) => x.id === id);
                return c ? (
                  <li key={id}>
                    <span className="rows__words">
                      <span className="with-photo">
                        <Photo photo={c.photo} name="" height={60} width={48} decorative />
                        <span className="stack">
                          <Text strong>{c.name}</Text>
                          <Muted size={14}>
                            {w.weight(grams)}, roasts {daysShort(c.days)}
                          </Muted>
                        </span>
                      </span>
                    </span>
                    <IconButton
                      icon="x"
                      label={`Remove ${c.name}`}
                      onClick={() => setIds(ids.filter((x) => x !== id))}
                    />
                  </li>
                ) : null;
              })}
            </ul>
          ) : null}
          {ids.length < MOST && free.length > 0 ? (
            <Select
              label="Add a coffee"
              value=""
              onChange={(e) => e.target.value && setIds([...ids, e.target.value])}
              options={[
                { value: "", label: ids.length === 0 ? "Choose the first one" : "Choose another one" },
                ...free.map((c) => ({ value: c.id, label: `${c.name}, ${daysShort(c.days)}` })),
              ]}
            />
          ) : null}
          {together && look.days.length === 0 ? (
            <Text as="p" tone="warning" role="status">
              You never roast these on the same day. Change one of them, or its roast day.
            </Text>
          ) : together ? (
            <Muted as="p">Roasts on {w.weekdays(look.days)}.</Muted>
          ) : null}
        </Stack>
        <Grid cols={[1, 3]} gap={14}>
          <Select
            label="Size of the bags"
            value={String(grams)}
            onChange={(e) => setGrams(Number(e.target.value))}
            options={[
              ...BAGS,
              ...(BAGS.some((b) => b.grams === grams) ? [] : [{ grams, label: `${w.weight(grams)} each` }]),
            ].map((b) => ({ value: String(b.grams), label: b.label }))}
          />
          <Field
            label="Price of the set"
            inputMode="decimal"
            placeholder="34.00"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            help={
              together && look.oneByOneCents !== null
                ? `One by one they would be ${w.usd(look.oneByOneCents)}`
                : undefined
            }
          />
          <Field
            label="Most sets in one roast"
            optional
            inputMode="numeric"
            value={most}
            onChange={(e) => setMost(e.target.value)}
          />
        </Grid>
        {packed > 0 && isOther ? (
          <Muted as="p">
            {packed === 1 ? "One set is" : `${w.sentence(w.numberWord(packed))} sets are`} packed already,
            with the coffees as they were. {packed === 1 ? "It leaves" : "They leave"} your page when you
            save.
          </Muted>
        ) : null}
        <Wrong>{wrong}</Wrong>
        <Row gap={12} wrap>
          <Button full="phone" busy={busy} onClick={() => save(true)}>
            {isPublic ? "Save" : "Put it on sale"}
          </Button>
          {isPublic ? null : (
            <Button look="second" full="phone" busy={busy} onClick={() => save(false)}>
              Save as a draft
            </Button>
          )}
        </Row>
      </Stack>
    </Split>
  );
}
