"use client";

import {
  type ApiError,
  addCoffee,
  backForRoast,
  type CoffeeSheet,
  deleteCoffee,
  setCoffeeState,
  soldOutOnce,
} from "@eightblocks/contracts";
import { Button, ButtonLink, Choices, Muted, Note, Row, Sheet, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

type Next = "on_sale" | "once" | "sold_out" | "season_over" | "draft";

/** Sold out for now, for the season, or off the page (Web 8.11). Staff has the first one only. */
export function StateForm({
  shop,
  coffee: c,
  leads,
  today,
}: {
  readonly shop: string;
  readonly coffee: CoffeeSheet;
  readonly leads: boolean;
  readonly today: string;
}) {
  const router = useRouter();
  const isOff = c.saleState !== "on_sale";
  // Only its next roast has none of it, and nobody has to think of it afterwards.
  const mayOnce = !isOff && c.next !== null && c.without === null;
  const [next, setNext] = useState<Next>(isOff ? "on_sale" : mayOnce ? "once" : "sold_out");
  const { busy, wrong, run } = useCall();
  const params = { shop, id: c.id };
  const save = () =>
    run(async () => {
      if (next === "once") await askApi(soldOutOnce, { params });
      else await askApi(setCoffeeState, { params, body: { state: next } });
      router.push(paths.shop(shop, "coffees"));
      router.refresh();
    });
  const backAgain = () =>
    run(async () => {
      await askApi(backForRoast, { params });
      router.refresh();
    });
  const back = {
    value: "on_sale",
    title: "On sale again",
    detail: "Whoever asked for it hears it at 8:00 am.",
  };
  const options = [
    ...(isOff ? [back] : []),
    ...(mayOnce && c.next
      ? [
          {
            value: "once",
            title: `Sold out for the roast on ${w.onDay(c.next.on, today)} only`,
            detail: c.after
              ? `Orders go into the one on ${w.onDay(c.after, today)}. It comes back by itself.`
              : "For the roast after that it comes back by itself.",
          },
        ]
      : []),
    ...(c.saleState === "sold_out"
      ? []
      : [
          {
            value: "sold_out",
            title: "Sold out for now",
            detail: "Stays on your page with “Tell me when it is back”.",
          },
        ]),
    ...(leads
      ? [
          ...(c.saleState === "season_over"
            ? []
            : [
                {
                  value: "season_over",
                  title: "Done for the season",
                  detail: "Moves to the bottom of your page. People can still ask to be told.",
                },
              ]),
          { value: "draft", title: "Take it off my page", detail: "Past orders keep it." },
        ]
      : []),
  ] as { value: Next; title: string; detail: string }[];
  return (
    <Stack gap={20}>
      {c.without ? (
        <Note live={false} title={`Nobody can order it for ${w.onDay(c.without, today)} any more`}>
          <span>For the roast after that it is there again by itself.</span>
          <div className="note__act">
            <Button look="second" small busy={busy} onClick={backAgain}>
              There is some after all
            </Button>
          </div>
        </Note>
      ) : null}
      <Choices
        name="state"
        legend="What should your page say?"
        hideLegend
        value={next}
        onChange={setNext}
        options={options}
      />
      <Wrong>{wrong}</Wrong>
      <Row gap={12} wrap>
        <Button busy={busy} onClick={save}>
          Save
        </Button>
        <ButtonLink look="second" to={paths.shop(shop, "coffees")}>
          Cancel
        </ButtonLink>
      </Row>
    </Stack>
  );
}

/** "Copy" and "Archive" at the top of a coffee, and the sheet that asks once more (Web 8.17). */
export function CoffeeActions({ shop, coffee: c }: { readonly shop: string; readonly coffee: CoffeeSheet }) {
  const router = useRouter();
  const [asks, setAsks] = useState(false);
  const { busy, wrong, run } = useCall();
  const copy = () =>
    run(async () => {
      const { id } = await askApi(addCoffee, {
        params: { shop },
        body: { name: `${c.name}, copy`.slice(0, 80), copyOf: c.id },
      });
      router.push(paths.shop(shop, `coffees/${id}`));
    });
  const bringBack = () =>
    run(async () => {
      await askApi(setCoffeeState, { params: { shop, id: c.id }, body: { state: "draft" } });
      router.refresh();
    });
  return (
    <>
      <Button look="second" small busy={busy} onClick={copy}>
        Copy
      </Button>
      {c.status === "archived" ? (
        <Button look="second" small busy={busy} onClick={bringBack}>
          Bring it back
        </Button>
      ) : (
        <Button look="second" small onClick={() => setAsks(true)}>
          Archive
        </Button>
      )}
      <Wrong>{wrong}</Wrong>
      {asks ? <TakeAway shop={shop} coffee={c} onClose={() => setAsks(false)} /> : null}
    </>
  );
}

function TakeAway({
  shop,
  coffee: c,
  onClose,
}: {
  readonly shop: string;
  readonly coffee: CoffeeSheet;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  const [how, setHow] = useState<"archive" | "delete">("archive");
  const { busy, wrong, run } = useCall();
  const go = () =>
    run(
      async () => {
        if (how === "delete") await askApi(deleteCoffee, { params: { shop, id: c.id } });
        else await askApi(setCoffeeState, { params: { shop, id: c.id }, body: { state: "archived" } });
        router.push(paths.shop(shop, "coffees"));
        router.refresh();
      },
      (error: ApiError) =>
        error.details.why === "a_set"
          ? "It is part of a set. Take it out of the set first."
          : error.code === "too_late"
            ? "Somebody bought it here, so it can only be archived."
            : null,
    );
  const sold = c.sold.bags > 0;
  return (
    <Sheet title={`Take ${c.name} off your page?`} onClose={onClose}>
      <Stack gap={20}>
        <Choices
          name="how"
          legend="How"
          hideLegend
          value={how}
          onChange={setHow}
          options={[
            {
              value: "archive",
              title: "Archive it",
              detail: "Off your page, kept in your list. Bring it back next harvest with one tap.",
            },
            {
              value: "delete",
              title: "Delete it",
              detail: sold
                ? `Only possible for coffees nobody ever bought. ${w.count(c.sold.bags, "bag")} of this one ${c.sold.bags === 1 ? "was" : "were"} sold here.`
                : "It is gone for good, with its photos and prices.",
              disabled: sold,
            },
          ]}
        />
        {c.ordered > 0 ? (
          <Note
            kind="look"
            live={false}
            title={`${w.count(c.ordered, "bag")} ${c.ordered === 1 ? "is" : "are"} in the next roasts`}
          >
            They stay. {w.sentence(w.count(c.sold.people, "person", "people"))} who bought it can still see it
            in their orders.
          </Note>
        ) : c.warnings.length === 0 && sold ? (
          <Muted as="p">
            {w.sentence(w.count(c.sold.people, "person", "people"))} who bought it can still see it in their
            orders.
          </Muted>
        ) : null}
        <Wrong>{wrong}</Wrong>
        <Button
          full
          look={how === "delete" ? "danger" : "main"}
          busy={busy}
          disabled={how === "delete" && sold}
          onClick={go}
        >
          {how === "delete" ? "Delete" : "Archive"}
        </Button>
      </Stack>
    </Sheet>
  );
}
