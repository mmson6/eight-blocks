"use client";

import {
  agreeWithProblem,
  boxDamaged,
  cancelLabel,
  fromShelf,
  markReady,
  placeTestOrder,
  removeTestOrder,
  reopenBatch,
  resumeShop,
  roastTestOrder,
  undoHandOver,
} from "@eightblocks/contracts";
import { UNDO_MINUTES } from "@eightblocks/core/live";
import { Button, type ButtonLook, Icon } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

// Buttons of a shop that do one thing and then show the page again.

type Look = Pick<ButtonLook, "look" | "small" | "full">;

/** One call, then the same page with the new state, or another one. */
export function Do({
  work,
  then,
  children,
  words,
  ...look
}: Look & {
  readonly work: (key: string) => Promise<unknown>;
  /** Where to go afterwards. Without it the page is asked again. */
  readonly then?: string | undefined;
  readonly children: ReactNode;
  /** What to say for an answer of the server that this button expects. */
  readonly words?: Readonly<Record<string, string>>;
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  return (
    <>
      <Button
        {...look}
        busy={busy}
        onClick={() =>
          run(
            async (key) => {
              await work(key);
              if (then) router.push(then);
              else router.refresh();
            },
            (error) => words?.[error.code] ?? null,
          )
        }
      >
        {children}
      </Button>
      <Wrong>{wrong}</Wrong>
    </>
  );
}

export const TakeOrdersAgain = ({ shop }: { readonly shop: string }) => (
  <Do look="second" small work={() => askApi(resumeShop, { params: { shop } })}>
    Take orders again
  </Do>
);

export const PlaceTest = ({ shop }: { readonly shop: string }) => (
  <Do
    look="second"
    full
    work={() => askApi(placeTestOrder, { params: { shop } })}
    then={paths.shop(shop, "test-order")}
    words={{ sold_out: "Put one coffee on sale first, with a roast day." }}
  >
    Place a test order
  </Do>
);

export const RoastTest = ({ shop, number }: { readonly shop: string; readonly number: string }) => (
  <Do small work={() => askApi(roastTestOrder, { params: { shop, number } })}>
    All roasted
  </Do>
);

export const RemoveTest = ({ shop, number }: { readonly shop: string; readonly number: string }) => (
  <Do
    look="second"
    full
    work={() => askApi(removeTestOrder, { params: { shop, number } })}
    then={paths.shop(shop)}
  >
    Remove it now
  </Do>
);

export const UndoHandOver = ({ shop, number }: { readonly shop: string; readonly number: string }) => (
  <Do
    look="second"
    full="phone"
    work={() => askApi(undoHandOver, { params: { shop, number } })}
    then={paths.shop(shop)}
    words={{
      too_late: `${w.sentence(w.minutesLong(UNDO_MINUTES))} are over. Open the order and write to us.`,
    }}
  >
    Undo, wrong person
  </Do>
);

export const ItIsReady = ({ shop, number }: { readonly shop: string; readonly number: string }) => (
  <Do full="phone" work={() => askApi(markReady, { params: { shop }, body: { numbers: [number] } })}>
    It is ready for pickup
  </Do>
);

export const FromShelf = ({ shop, number }: { readonly shop: string; readonly number: string }) => (
  <Do
    look="second"
    small
    work={() => askApi(fromShelf, { params: { shop, number } })}
    words={{
      too_late: "What you have there is from the roast that was stopped, or this one is on its way already.",
    }}
  >
    I have one on the shelf
  </Do>
);

export const CancelLabel = ({ shop, number }: { readonly shop: string; readonly number: string }) => (
  <Do
    look="second"
    small
    work={() => askApi(cancelLabel, { params: { shop, number } })}
    words={{ too_late: "USPS has scanned this box already." }}
  >
    Cancel the label
  </Do>
);

export const BagsAreDamaged = ({
  shop,
  number,
  sendsNew,
}: {
  readonly shop: string;
  readonly number: string;
  /** false: it can be the money as well. */
  readonly sendsNew: boolean;
}) => (
  <Do
    full="phone"
    work={() => askApi(boxDamaged, { params: { shop, number } })}
    then={paths.shop(shop, `orders/${number}`)}
    words={{ too_late: "Something else happened with this order already." }}
  >
    {sendsNew ? "Yes, send new ones" : "Yes, they are damaged"}
  </Do>
);

export const AgreeButton = ({ shop, id }: { readonly shop: string; readonly id: string }) => (
  <Do work={() => askApi(agreeWithProblem, { params: { shop, id } })} then={paths.shop(shop, "problems")}>
    That is right
  </Do>
);

export const ReopenBatch = ({ shop, id }: { readonly shop: string; readonly id: string }) => (
  <Do
    look="second"
    work={() => askApi(reopenBatch, { params: { shop, id } })}
    words={{ not_yours: "Only we can open what nobody should drink. Please write to us." }}
  >
    This coffee is fine again
  </Do>
);

export const PrintPage = ({ children, ...look }: Look & { readonly children: ReactNode }) => (
  <Button {...look} onClick={() => window.print()}>
    <Icon name="print" size={18} />
    {children}
  </Button>
);
