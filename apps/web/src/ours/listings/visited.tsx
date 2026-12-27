"use client";

import { type OurListingPage, prepareShop } from "@eightblocks/contracts";
import { Button, ButtonLink, Field, Panel, Row, Sheet, SmallTitle, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../../browser/api";
import { useCall, Wrong } from "../../browser/use-call";
import { paths } from "../../paths";

/** From a page in the directory to a shop that we type in for its owner (Web 10.23). */
export function Visited({ page: p }: { readonly page: OurListingPage }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [on, setOn] = useState(p.today);
  const { busy, wrong, setWrong, run } = useCall();
  if (p.shop || p.status === "removed") return null;
  const { typed } = p;
  if (typed) {
    return (
      <Panel>
        <Stack gap={10}>
          <SmallTitle as="h2">Their shop</SmallTitle>
          <Text size={15}>
            {typed.openedOn
              ? `${typed.person ?? "The owner"} opened it on ${w.monthDay(typed.openedOn)} and looks through it. This page stays as it is until they say yes.`
              : typed.sentOn
                ? `Sent to ${typed.person ?? "the owner"} on ${w.monthDay(typed.sentOn)}. Not opened yet.`
                : `Typed in on ${w.monthDay(typed.visitedOn)}, and not sent yet.`}
          </Text>
          <ButtonLink
            look="second"
            full
            to={paths.admin(`roasteries/${typed.slug}${typed.openedOn ? "" : "/prepare"}`)}
          >
            {typed.openedOn ? "Open the shop" : "Go on with it"}
          </ButtonLink>
        </Stack>
      </Panel>
    );
  }
  const begin = (event: FormEvent) => {
    event.preventDefault();
    if (!on || on > p.today) return setWrong("Which day were you there?");
    void run(
      async () => {
        const { slug } = await askApi(prepareShop, { body: { listing: p.slug, visitedOn: on } });
        router.push(paths.admin(`roasteries/${slug}/prepare`));
      },
      (error) =>
        error.details.why === "has_left"
          ? "They sold here before. Let them come back on the page of their shop, and everything is still there."
          : error.code === "too_late"
            ? "Somebody has this page by now. Load it again."
            : null,
    );
  };
  return (
    <Panel>
      <Stack gap={10}>
        <SmallTitle as="h2">You were there?</SmallTitle>
        <Text size={15}>
          Type their shop in for them: coffees, roast days, photos, the license. They look through it and
          sign. Nothing of it is public before.
        </Text>
        <Button look="second" full onClick={() => setOpen(true)}>
          Prepare their shop
        </Button>
      </Stack>
      {open ? (
        <Sheet title={`Prepare ${p.facts.name}`} onClose={() => setOpen(false)}>
          <form onSubmit={begin} noValidate>
            <Stack gap={20}>
              <Field
                label="When were you there?"
                type="date"
                max={p.today}
                value={on}
                onChange={(e) => setOn(e.target.value)}
                help="They read it above their page: prepared by you, on this day."
              />
              <Wrong>{wrong}</Wrong>
              <Row gap={10} wrap>
                <Button type="submit" busy={busy} full="phone">
                  Begin
                </Button>
                <Button look="second" full="phone" onClick={() => setOpen(false)}>
                  Not now
                </Button>
              </Row>
            </Stack>
          </form>
        </Sheet>
      ) : null}
    </Panel>
  );
}
