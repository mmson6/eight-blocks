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
  const from = g.from || "A friend";
  const says = w.giftSays(g);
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
        <ToolTitle>{says.title}</ToolTitle>
        {g.note && g.state !== "over" ? <P size={[17, 18]}>“{g.note}”</P> : null}
        {asks ? null : <P size={[17, 18]}>{says.text}</P>}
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
            {(g.state === "on_the_way" || g.state === "back") && g.tracking ? (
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

function factsOf(g: GiftPage): Fact[] {
  const { coffee, address } = g;
  return [
    ["Coffee", `${coffee.name}, ${coffee.quantity > 1 ? `${coffee.quantity} bags of ` : ""}${coffee.size}`],
    ["Roaster", g.shop.name],
    g.grind ? ["Grind", w.sentence(w.grind(g.grind))] : null,
    coffee.best && g.state !== "there" ? ["Tastes best", w.bestSays(coffee.best)] : null,
    address?.street && !g.byHand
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
