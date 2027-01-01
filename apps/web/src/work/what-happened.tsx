"use client";

import { atCounter, hideName, type ShopOrder } from "@eightblocks/contracts";
import { Button, Check, Choices, P, Select, Sheet, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

type Wrongs = "not_found" | "torn" | "wrong_grind" | "wrong_coffee" | "wants_another";

/** Something is wrong with a bag at the counter: they have another one now, or there is none (roasters 3.20). */
export function BagIsWrong({ shop, order: o }: { readonly shop: string; readonly order: ShopOrder }) {
  const router = useRouter();
  const them = w.firstName(o.name) || "The customer";
  const [open, setOpen] = useState(false);
  const [because, setBecause] = useState<Wrongs>("not_found");
  const some = w.maybeWrong(o.items);
  const [item, setItem] = useState(some[0]?.id ?? "");
  const [fromReady, setFromReady] = useState(false);
  const { busy, wrong, run } = useCall();
  const done = async () => {
    setOpen(false);
    router.refresh();
    window.scrollTo({ top: 0 });
  };
  const params = { shop, number: o.number };
  return (
    <>
      <Button look="second" small onClick={() => setOpen(true)}>
        Something is wrong with the bag
      </Button>
      {open ? (
        <Sheet title={`What is wrong with ${them}’s bag?`} onClose={() => setOpen(false)}>
          <Stack gap={18}>
            {some.length > 1 ? (
              <Select
                label="Which one?"
                value={item}
                onChange={(e) => setItem(e.target.value)}
                options={some.map((i) => ({ value: i.id, label: `${i.name}, ${i.size}` }))}
              />
            ) : null}
            <Choices<Wrongs>
              name="wrong"
              legend="What is it?"
              value={because}
              onChange={setBecause}
              options={[
                { value: "not_found", title: "We cannot find it" },
                { value: "torn", title: "It is open or torn" },
                { value: "wrong_grind", title: "The wrong grind" },
                { value: "wrong_coffee", title: "The wrong coffee" },
                { value: "wants_another", title: `${them} wants another one` },
              ]}
            />
            {because === "not_found" ? null : (
              <Stack gap={10}>
                <Check checked={fromReady} onChange={(e) => setFromReady(e.target.checked)}>
                  The other bag is one of those that anybody can buy on your page
                </Check>
                <Button
                  full
                  busy={busy}
                  onClick={() =>
                    run(
                      async () => {
                        await askApi(atCounter, {
                          params,
                          body: { what: "another_bag", item, because, fromReady },
                        });
                        await done();
                      },
                      (error) =>
                        error.code === "sold_out" ? "No ready bag of it is left on your page." : null,
                    )
                  }
                >
                  I gave {them} another bag
                </Button>
              </Stack>
            )}
            <Stack gap={8}>
              <Button
                full
                look={because === "not_found" ? "main" : "second"}
                busy={busy}
                onClick={() =>
                  run(async () => {
                    await askApi(atCounter, { params, body: { what: "none_left", item, because } });
                    await done();
                  })
                }
              >
                There is no other bag
              </Button>
              <P size={15}>Then {them} chooses: the next roast, another coffee, or the money.</P>
            </Stack>
            <Wrong>{wrong}</Wrong>
          </Stack>
        </Sheet>
      ) : null}
    </>
  );
}

/** Somebody pressed “Hand over”, and the bag stands here after all (roasters 3.25). */
export function StillHere({ shop, order: o }: { readonly shop: string; readonly order: ShopOrder }) {
  const router = useRouter();
  const them = w.firstName(o.name) || "The customer";
  const [open, setOpen] = useState(false);
  const { busy, wrong, run } = useCall();
  const say = (because: "forgot" | "somebody_else") =>
    run(async () => {
      await askApi(atCounter, {
        params: { shop, number: o.number },
        body: { what: "still_here", because },
      });
      setOpen(false);
      router.refresh();
      window.scrollTo({ top: 0 });
    });
  return (
    <>
      <Button look="second" small onClick={() => setOpen(true)}>
        The bag is still here
      </Button>
      {open ? (
        <Sheet title="The bag is still here" onClose={() => setOpen(false)}>
          <Stack gap={14}>
            <P>We write to {them}, and it waits on the shelf again.</P>
            <Button full busy={busy} onClick={() => say("forgot")}>
              {them} forgot it
            </Button>
            <Button full look="second" busy={busy} onClick={() => say("somebody_else")}>
              It was the wrong name
            </Button>
            <Wrong>{wrong}</Wrong>
          </Stack>
        </Sheet>
      ) : null}
    </>
  );
}

/** Somebody typed an insult as a name. The number of the order stands in its place on every screen and sticker of the shop. */
export function HideName({ shop, order: o }: { readonly shop: string; readonly order: ShopOrder }) {
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const { busy, wrong, run } = useCall();
  if (o.called === o.number) return null;
  return (
    <Stack gap={8}>
      {sure ? (
        <Text as="p" size={15}>
          It is for an insult. Then {o.number} stands on the sticker and on every screen here, and we look at
          it.
        </Text>
      ) : null}
      <div>
        <Button
          look="quiet"
          small
          busy={busy}
          onClick={() => {
            if (!sure) return setSure(true);
            void run(async () => {
              await askApi(hideName, { params: { shop, number: o.number } });
              router.refresh();
            });
          }}
        >
          {sure ? "Yes, hide it" : "Hide this name"}
        </Button>
      </div>
      <Wrong>{wrong}</Wrong>
    </Stack>
  );
}
