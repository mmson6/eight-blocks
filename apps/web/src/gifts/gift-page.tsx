"use client";

import type { GiftPage } from "@eightblocks/contracts";
import { Button, ButtonLink, type Fact, Facts, Icon, Muted, P, Row, Stack, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { paths } from "../paths";
import { CoffeePhoto } from "../shop/picture";
import { AnswerForm } from "./answer-form";

/** The page behind the link in the email (Web 12.12, 5.53): whose gift it is, where it goes, and later where it is. */
export function GiftForThem({ gift: g, token }: { readonly gift: GiftPage; readonly token: string }) {
  const [again, setAgain] = useState(false);
  const them = w.firstName(g.to);
  const from = g.from || "A friend";
  const asks = g.state === "asks" || again;
  if (g.doNotDrink)
    return (
      <Stack gap={[24, 36]}>
        <Stack gap={[12, 16]}>
          <Muted as="p" size={[16, 17]}>
            From {from}
          </Muted>
          <ToolTitle>Please do not drink it</ToolTitle>
          <P size={[17, 18]}>
            Something went wrong when {g.shop.name} roasted this coffee. Close the bag and throw it away.{" "}
            {g.isNewBag ? "Another one comes for it." : `${from} knows it, too.`}
          </P>
        </Stack>
        <Row gap={12} wrap>
          <ButtonLink to={paths.stopped(g.doNotDrink)} full="phone">
            Read more
          </ButtonLink>
        </Row>
      </Stack>
    );
  return (
    <Stack gap={[24, 36]}>
      <CoffeePhoto photo={g.coffee.photo} name={g.coffee.name} className="gift-photo" first />
      <Stack gap={[12, 16]}>
        <Muted as="p" size={[16, 17]}>
          From {from}
        </Muted>
        <ToolTitle>{titleOf(g, them)}</ToolTitle>
        {g.note && g.state !== "over" ? <P size={[17, 18]}>“{g.note}”</P> : null}
        {asks ? null : <P size={[17, 18]}>{textOf(g, from)}</P>}
      </Stack>
      {asks ? (
        <AnswerForm gift={g} token={token} {...(again ? { onDone: () => setAgain(false) } : {})} />
      ) : g.state === "over" ? null : (
        <>
          <Facts rows={factsOf(g)} />
          <Row gap={12} wrap>
            {g.mayChange ? (
              <Button look="second" full="phone" onClick={() => setAgain(true)}>
                Change it
              </Button>
            ) : null}
            {g.state === "on_the_way" && g.tracking ? (
              <ButtonLink to={w.tracking(g.tracking)} outside full="phone">
                Track with USPS <Icon name="out" size={18} />
              </ButtonLink>
            ) : null}
            {g.state === "there" ? (
              <ButtonLink to={paths.roaster(g.shop.market, g.shop.slug)} full="phone">
                More from {w.shortShop(g.shop.name)}
              </ButtonLink>
            ) : null}
          </Row>
          {g.mayChange ? (
            <Muted size={14} as="p">
              You can change it until {w.dayAndTime(g.answerBy, g.timeZone, g.today)}.
            </Muted>
          ) : null}
        </>
      )}
    </Stack>
  );
}

function titleOf(g: GiftPage, them: string): string {
  switch (g.state) {
    case "asks":
      return `Coffee is on its way to you${them ? `, ${them}` : ""}`;
    case "answered":
      return g.isNewBag
        ? "A new bag comes for it"
        : g.byGiver
          ? "It is all settled"
          : `Thanks${them ? `, ${them}` : ""}. We know where it goes`;
    case "on_the_way":
      return g.arrives ? `Arrives ${w.days(g.arrives.from, g.arrives.until)}` : "It is on its way";
    case "there":
      return "Your coffee is there";
    case "over":
      return "This one does not come anymore";
  }
}

function textOf(g: GiftPage, from: string): string {
  switch (g.state) {
    case "answered":
      if (g.isNewBag)
        return `Something was not right with the first one, so another bag comes. ${w.giftComes(g)}`;
      return `${g.byGiver ? `${from} has told us where it goes. There is nothing to do. ` : ""}${w.giftComes(g)}`;
    case "on_the_way":
      return `${g.shop.name} gave it to USPS.`;
    case "there":
      return g.coffee.best
        ? `It tastes best from ${w.bestSays(g.coffee.best)}.`
        : "It is ready to brew whenever you are.";
    default:
      return `Nothing was sent, and there is nothing to do. If you wonder why, ask ${from}.`;
  }
}

function factsOf(g: GiftPage): Fact[] {
  const { coffee, address } = g;
  return [
    ["Coffee", `${coffee.name}, ${coffee.quantity > 1 ? `${coffee.quantity} bags of ` : ""}${coffee.size}`],
    ["Roaster", g.shop.name],
    g.grind ? ["Grind", w.sentence(w.grind(g.grind))] : null,
    coffee.best && g.state !== "there" ? ["Tastes best", w.bestSays(coffee.best)] : null,
    address?.street
      ? [
          "Goes to",
          <>
            {address.recipient}
            <br />
            {[address.street, address.unit].filter(Boolean).join(", ")}, {address.city} {address.postalCode}
          </>,
        ]
      : null,
  ];
}
