"use client";

import { type CoffeeCard, type CoffeePage, getCoffee } from "@eightblocks/contracts";
import { Button, cx, Icon, Muted, Sheet, Stepper, Text, TextLink } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import Link from "next/link";
import { useEffect, useState } from "react";
import { askApi, wentWrong } from "../browser/api";
import { paths } from "../paths";
import { Grinds, Sizes, usePick } from "./pick";
import { CoffeePhoto } from "./picture";
import { whenText } from "./when-text";

/** The round plus on a coffee. It opens "Add to bag" (Web 1.14). */
export function AddButton({ coffee, look }: { readonly coffee: CoffeeCard; readonly look?: "lined" }) {
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState(false);
  useEffect(() => {
    if (!added) return;
    const wait = setTimeout(() => setAdded(false), 6000);
    return () => clearTimeout(wait);
  }, [added]);
  return (
    <>
      <button
        type="button"
        className={cx("icon-btn", look ? "icon-btn--lined" : "icon-btn--round card__add")}
        aria-label={`Add ${coffee.name} to bag`}
        onClick={() => setOpen(true)}
      >
        <Icon name="plus" size={22} />
      </button>
      {open ? (
        <QuickAdd
          card={coffee}
          onClose={() => setOpen(false)}
          onAdded={() => {
            setOpen(false);
            setAdded(true);
          }}
        />
      ) : null}
      <div role="status" className={added ? "toast" : undefined}>
        {added ? (
          <>
            <span>{coffee.name} is in your bag.</span>
            <Link href={paths.bag}>View bag</Link>
          </>
        ) : null}
      </div>
    </>
  );
}

function QuickAdd({
  card,
  onClose,
  onAdded,
}: {
  readonly card: CoffeeCard;
  readonly onClose: () => void;
  readonly onAdded: () => void;
}) {
  const [coffee, setCoffee] = useState<CoffeePage | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    askApi(getCoffee, { params: { shop: card.shop.slug, coffee: card.slug }, query: {} }).then(
      setCoffee,
      (error) => setProblem(wentWrong(error)),
    );
  }, [card.shop.slug, card.slug]);
  return (
    <Sheet title={`Add ${card.name}`} hideTitle onClose={onClose}>
      {problem ? (
        <Text as="p" tone="error">
          {problem}
        </Text>
      ) : coffee ? (
        <Choices coffee={coffee} card={card} onAdded={onAdded} />
      ) : (
        <div aria-busy="true" style={{ minHeight: 420 }}>
          <span className="sr-only">Loading</span>
        </div>
      )}
    </Sheet>
  );
}

function Choices({
  coffee,
  card,
  onAdded,
}: {
  readonly coffee: CoffeePage;
  readonly card: CoffeeCard;
  readonly onAdded: () => void;
}) {
  // The list "roasting this week" showed the roast, so that is what goes into the bag.
  const pick = usePick(coffee, { from: card.ready === null ? "roast" : "shelf" });
  const { today } = coffee.market;
  const fromShelf = pick.from === "shelf";
  const shown = { ready: fromShelf ? (pick.size?.ready ?? null) : null, roast: coffee.roast };
  return (
    <>
      <div className="row row--top" style={{ gap: 18, paddingRight: 44 }}>
        <CoffeePhoto photo={card.photo} name={card.name} className="quick__photo" />
        <div className="stack grow" style={{ gap: 3 }}>
          <span className="title title--small">{coffee.name}</span>
          <Muted>{coffee.shop.name}</Muted>
          <Text strong size={15}>
            {whenText(shown, today)}
          </Text>
          {fromShelf || !coffee.roast ? null : (
            <Muted>Order by {w.deadline(coffee.roast.orderBy, coffee.shop.timeZone, today)}</Muted>
          )}
        </div>
      </div>
      {coffee.state.is !== "for_sale" ? (
        <Text as="p">This coffee cannot be ordered right now.</Text>
      ) : (
        <>
          <Sizes sizes={coffee.sizes} pick={pick} />
          <Grinds pick={pick} />
          <div className="row" style={{ gap: 12 }}>
            <Stepper label={coffee.name} value={pick.quantity} onChange={pick.setQuantity} />
            <Button
              className="grow"
              onClick={() => {
                pick.putInBag();
                onAdded();
              }}
            >
              Add to bag, {w.usd(pick.total)}
            </Button>
          </div>
        </>
      )}
      <div className="row" style={{ justifyContent: "center" }}>
        <TextLink to={paths.coffee(coffee.market.slug, coffee.shop.slug, coffee.slug)} size={16}>
          See full details
        </TextLink>
      </div>
    </>
  );
}
