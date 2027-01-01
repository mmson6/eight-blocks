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
  const { is } = g.state;
  const says = w.giftSays(g);
  const from = (
    <Muted as="p" size={[16, 17]}>
      From {w.giver(g)}
    </Muted>
  );
  if (is === "do_not_drink")
    return (
      <Stack gap={[24, 36]}>
        <Stack gap={[12, 16]}>
          {from}
          <ToolTitle>{says.title}</ToolTitle>
          <P size={[17, 18]}>{says.text}</P>
        </Stack>
        {g.stop ? (
          <Row gap={12} wrap>
            <ButtonLink to={paths.stopped(g.stop)} full="phone">
              Read more
            </ButtonLink>
          </Row>
        ) : null}
      </Stack>
    );
  const asks = is === "waits_for_address" || again;
  return (
    <Stack gap={[24, 36]}>
      <CoffeePhoto photo={g.coffee.photo} name={g.coffee.name} className="gift-photo" first />
      <Stack gap={[12, 16]}>
        {from}
        <ToolTitle>{says.title}</ToolTitle>
        {g.note && is !== "over" ? <P size={[17, 18]}>“{g.note}”</P> : null}
        {asks ? null : <P size={[17, 18]}>{says.text}</P>}
      </Stack>
      {asks ? (
        <AnswerForm gift={g} token={token} {...(again ? { onDone: () => setAgain(false) } : {})} />
      ) : is === "over" ? null : (
        <>
          <Facts rows={factsOf(g)} />
          <Row gap={12} wrap>
            {g.mayChange ? (
              <Button look="second" full="phone" onClick={() => setAgain(true)}>
                Change it
              </Button>
            ) : null}
            {WITH_THE_MAIL.includes(is) && g.tracking ? (
              <ButtonLink to={w.tracking(g.tracking)} outside full="phone">
                Track with USPS <Icon name="out" size={18} />
              </ButtonLink>
            ) : null}
            {is === "with_them" || is === "giver_has_it" ? (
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
const WITH_THE_MAIL: readonly GiftPage["state"]["is"][] = ["on_its_way", "late_in_the_mail", "comes_back"];

function factsOf(g: GiftPage): Fact[] {
  const { coffee, address } = g;
  const { is } = g.state;
  const byHand = is === "giver_picks_it_up" || is === "giver_has_it";
  return [
    ["Coffee", `${coffee.name}, ${coffee.quantity > 1 ? `${coffee.quantity} bags of ` : ""}${coffee.size}`],
    ["Roaster", g.shop.name],
    g.grind ? ["Grind", w.sentence(w.grind(g.grind))] : null,
    coffee.best && is !== "with_them" && is !== "giver_has_it"
      ? ["Tastes best", w.bestSays(coffee.best)]
      : null,
    address?.street && !byHand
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
