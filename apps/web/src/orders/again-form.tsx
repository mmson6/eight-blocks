"use client";

import { buyItAgain, type Order } from "@eightblocks/contracts";
import { Button, ButtonLink, Chips, Field, IconButton, Muted, Stack, Text, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { CoffeePhoto } from "../shop/picture";
import { Top } from "./top";

const OFFS = ["too_sour", "too_bitter", "too_light", "too_dark", "tasted_old"] as const;

/** "Would you buy this again?" (Web 3.14), and after a "not really": what was off (3.38). */
export function AgainForm({
  order: o,
  item,
  answer,
  home,
}: {
  readonly order: Order;
  readonly item: Order["items"][number];
  /** Tapped in the email already. */
  readonly answer: "yes" | "no" | null;
  readonly home: string;
}) {
  const router = useRouter();
  const [again, setAgain] = useState<"yes" | "no" | null>(answer);
  const [asking, setAsking] = useState(answer === "no");
  const [because, setBecause] = useState<(typeof OFFS)[number] | null>(null);
  const [note, setNote] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const save = () =>
    run(
      async () => {
        await askApi(buyItAgain, {
          params: { number: o.number },
          body: {
            item: item.id,
            again: again === "yes",
            because: again === "no" ? because : null,
            // Nothing typed: what they wrote about an earlier bag stays.
            note: note.trim() || null,
          },
        });
        router.push(o.isGuest ? paths.order(o.number) : paths.notes);
        router.refresh();
      },
      (error) => (error.code === "too_late" ? "You have answered this one already. Thank you!" : null),
    );
  const noteField = (
    <Field
      label="A note for yourself"
      name="note"
      optional
      value={note}
      maxLength={500}
      onChange={(e) => setNote(e.target.value)}
    />
  );
  if (asking) {
    return (
      <div className="again-page">
        <Stack gap={[24, 36]}>
          <Top small={`${item.name}, ${o.shop.name}`} title="What was off?">
            One tap. It helps the next roast, and we suggest something closer to your taste.
          </Top>
          <Chips
            label="What was off?"
            wrap
            options={OFFS.map((value) => ({ value, label: w.OFF_WORDS[value] }))}
            chosen={because ? [because] : []}
            onPress={(v) => setBecause((now) => (now === v ? null : v))}
          />
          {noteField}
          <Wrong>{wrong}</Wrong>
          <div className="row row--wrap" style={{ gap: 12 }}>
            <Button busy={busy} full="phone" onClick={save}>
              Send
            </Button>
            <ButtonLink to={paths.order(o.number, "problem", { item: item.id })} look="second" full="phone">
              Something is wrong with the bag
            </ButtonLink>
          </div>
          <Muted as="p">
            {w.shortShop(o.shop.name)} sees how many people said so, and only from five answers on. Never who.
          </Muted>
        </Stack>
      </div>
    );
  }
  return (
    <div className="again-page">
      <Stack gap={22}>
        <div className="row row--between">
          <Muted size={14}>One week later</Muted>
          <IconButton icon="x" label="Close" to={o.isGuest ? paths.order(o.number) : home} />
        </div>
        <CoffeePhoto photo={item.photo} name={item.name} className="again-page__photo" first />
        <Stack gap={6}>
          <ToolTitle>Would you buy this again?</ToolTitle>
          <Text tone="muted">
            {item.name}, {o.shop.name}
          </Text>
        </Stack>
        <div className="again-page__two">
          <Button
            look={again === "yes" ? "chosen" : "second"}
            aria-pressed={again === "yes"}
            onClick={() => setAgain("yes")}
          >
            Yes
          </Button>
          <Button
            look="second"
            aria-pressed={again === "no"}
            onClick={() => {
              setAgain("no");
              setAsking(true);
            }}
          >
            Not really
          </Button>
        </div>
        {noteField}
        <Wrong>{wrong}</Wrong>
        <Button
          full
          busy={busy}
          onClick={() => (again ? save() : setWrong("Yes or not really? One tap is enough."))}
        >
          Save
        </Button>
        <Muted size={14} as="p">
          Only you see your note. {w.shortShop(o.shop.name)} sees how many people would buy it again, never
          who.
        </Muted>
      </Stack>
    </div>
  );
}
