"use client";

import { deleteGood, type Good, pathOf, saveGood, sendShopPicture, wouldLike } from "@eightblocks/contracts";
import {
  Button,
  Check,
  Field,
  Grid,
  Halves,
  Muted,
  P,
  Photo,
  Row,
  Sheet,
  SmallTitle,
  Stack,
  State,
  Table,
  Text,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { PictureButton, type SentPhoto } from "../browser/photos";
import { useCall, Wrong } from "../browser/use-call";
import { centsFrom, inField } from "./shelf-words";

/** Mugs and other things: shown here, paid at the counter of the shop (Web 8.22). */
export function Goods({
  shop,
  goods,
  wouldSell,
}: {
  readonly shop: string;
  readonly goods: readonly Good[];
  readonly wouldSell: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<Good | null>(null);
  const [round, setRound] = useState(0);
  const { busy, wrong, run } = useCall();
  return (
    <Stack gap={[36, 48]}>
      <Text as="p" size={[17, 18]} tone="muted" className="reading">
        On Eight Blocks people buy coffee. But they come to your shop to pick it up, so show them what else is
        there. It stands on your page and in the “ready” email. They pay for it at your counter, and we take
        nothing.
      </Text>
      {goods.length > 0 ? (
        <Table
          caption="Things you show"
          columns={[
            { name: "What" },
            { name: "Price" },
            { name: "Shows" },
            { name: <span className="sr-only">Change it</span> },
          ]}
          rows={goods.map((g) => {
            const price = `${g.from ? "From " : ""}${w.price(g.cents)}`;
            const edit = (
              <Button
                key="button"
                look="second"
                small
                aria-label={`Edit ${g.name}`}
                onClick={() => setOpen(g)}
              >
                Edit
              </Button>
            );
            const what = (
              <span key="span" className="with-photo">
                {g.photo ? (
                  <Photo photo={{ url: g.photo, alt: "" }} name="" height={46} width={46} decorative />
                ) : null}
                <Text strong>{g.name}</Text>
              </span>
            );
            return {
              key: g.id,
              phone: { title: g.name, sub: `${price}, ${g.shown ? "shows" : "hidden"}`, action: edit },
              cells: [
                what,
                price,
                <State key="shows" {...(g.shown ? { tone: "good" as const } : {})}>
                  {g.shown ? "Yes" : "No"}
                </State>,
                edit,
              ],
            };
          })}
        />
      ) : null}
      <Stack gap={12} as="section">
        <SmallTitle as="h2">Add something</SmallTitle>
        <GoodForm
          key={round}
          shop={shop}
          good={null}
          onSaved={() => {
            setRound(round + 1);
            router.refresh();
          }}
        />
      </Stack>
      <Halves>
        <Stack gap={8}>
          <SmallTitle as="h2">Why not sell them here?</SmallTitle>
          <P size={16}>
            Coffee has a roast date and one simple tax rule. Mugs break in the mail, come back, and are taxed
            differently. We start with what we can do well.
          </P>
        </Stack>
        <Stack gap={8}>
          <SmallTitle as="h2">Would you want that?</SmallTitle>
          <P size={16}>If enough roasteries ask, we build it.</P>
          <div>
            {wouldSell ? (
              <Text strong role="status">
                Noted. You are on the list.
              </Text>
            ) : (
              <Button
                look="second"
                small
                busy={busy}
                onClick={() =>
                  run(async () => {
                    await askApi(wouldLike, { params: { shop }, body: { feature: "sell_goods" } });
                    router.refresh();
                  })
                }
              >
                I would
              </Button>
            )}
          </div>
          <Wrong>{wrong}</Wrong>
        </Stack>
      </Halves>
      {open ? (
        <Sheet title={open.name} onClose={() => setOpen(null)} width={480}>
          <GoodForm
            shop={shop}
            good={open}
            onSaved={() => {
              setOpen(null);
              router.refresh();
            }}
          />
        </Sheet>
      ) : null}
    </Stack>
  );
}

function GoodForm({
  shop,
  good,
  onSaved,
}: {
  readonly shop: string;
  readonly good: Good | null;
  readonly onSaved: () => void;
}) {
  const [name, setName] = useState(good?.name ?? "");
  const [price, setPrice] = useState(good ? inField(good.cents) : "");
  const [from, setFrom] = useState(good?.from ?? false);
  const [shown, setShown] = useState(good?.shown ?? true);
  const [photo, setPhoto] = useState<SentPhoto | null>(null);
  const { busy, wrong, setWrong, run } = useCall();
  const save = () => {
    const cents = centsFrom(price);
    if (name.trim() === "") return setWrong("What is it?");
    if (!cents) return setWrong("Write a price, such as 22.00.");
    void run(async () => {
      await askApi(saveGood, {
        params: { shop },
        body: { id: good?.id, name: name.trim(), cents, from, shown, upload: photo?.id },
      });
      onSaved();
    });
  };
  const remove = () =>
    run(async () => {
      if (good) await askApi(deleteGood, { params: { shop, id: good.id } });
      onSaved();
    });
  return (
    <Stack gap={16}>
      <Grid cols={good ? 1 : [1, 3]} gap={14}>
        <Field
          label="What"
          placeholder="Drip cone"
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Field
          label="Price"
          placeholder="22.00"
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
        />
        <PictureButton
          to={pathOf(sendShopPicture, { params: { shop, what: "shop" } })}
          label="A photo"
          optional
          photo={photo ?? (good?.photo ? { id: "", url: good.photo } : null)}
          onSent={setPhoto}
        />
      </Grid>
      <Row gap={24} wrap>
        <Check checked={from} onChange={(e) => setFrom(e.target.checked)}>
          The price is “from”
        </Check>
        {good ? (
          <Check checked={shown} onChange={(e) => setShown(e.target.checked)}>
            Show it on my page
          </Check>
        ) : null}
      </Row>
      <Wrong>{wrong}</Wrong>
      <Row gap={10} wrap>
        <Button look={good ? "main" : "second"} small={!good} busy={busy} onClick={save}>
          {good ? "Save" : "Add it"}
        </Button>
        {good ? (
          <Button look="danger" busy={busy} onClick={remove}>
            Take it away
          </Button>
        ) : null}
      </Row>
      {good ? null : <Muted size={14}>Paid at your counter. Eight Blocks takes nothing.</Muted>}
    </Stack>
  );
}
