import {
  getPayments,
  lookAtProblem,
  type Order,
  type ProblemKind,
  type ProblemPage,
} from "@eightblocks/contracts";
import { bagOf } from "@eightblocks/core/live";
import { ButtonLink, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { SitePage } from "../../../../../src/frames/site";
import {
  BagProblem,
  Beans,
  Counter,
  NotHere,
  PaymentProblem,
  Safety,
  Taste,
} from "../../../../../src/orders/problem-forms";
import { nameOf, Top } from "../../../../../src/orders/top";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { orderFor, type Words, word } from "../../../../../src/server/order";

export const metadata: Metadata = { title: "What went wrong?", robots: { index: false } };

interface Props {
  readonly params: Promise<{ number: string; what: string }>;
  readonly searchParams: Words;
}

/** One kind of problem (Web 3.12, 3.23, 3.24, 3.29, 3.31, 3.32, 3.33). */
export default async function Page({ params, searchParams }: Props) {
  const { number, what } = await params;
  const here = `problem/${what}`;
  const order = await orderFor(number, here);
  if (order.isTest) redirect(paths.order(number));
  const wanted = await word(searchParams, "item");
  const item = order.items.find((i) => i.id === wanted) ?? (order.items.length === 1 ? order.items[0] : null);
  const look = (kind: ProblemKind): Promise<ProblemPage> =>
    askForPage(
      lookAtProblem,
      { params: { number: order.number }, query: { kind, ...(item ? { item: item.id } : {}) } },
      paths.order(number, here),
    );
  const page = (children: ReactNode) => (
    <SitePage on="Orders" back={paths.order(number)} max={620}>
      {children}
    </SitePage>
  );
  /** Most kinds are about one coffee. With several in the order we ask which one first. */
  const which = () => redirect(paths.order(number, "problem"));

  switch (what) {
    case "wrong": {
      if (!item) return which();
      const [coffee, grind] = await Promise.all([look("wrong_coffee"), look("wrong_grind")]);
      if (!coffee.possible) return page(<TooLate order={order} look={coffee} />);
      return page(
        <BagProblem
          order={order}
          item={item}
          title="The wrong coffee or grind"
          kinds={[
            { kind: "wrong_grind", label: "The grind is wrong", page: grind },
            { kind: "wrong_coffee", label: "It is another coffee", page: coffee },
          ]}
          ask={{ label: "What did you get?" }}
          photoHelp="The label with the roast date is the most useful one."
        />,
      );
    }
    case "light": {
      if (!item) return which();
      const [missing, light] = await Promise.all([look("missing_bag"), look("too_little")]);
      if (!missing.possible) return page(<TooLate order={order} look={missing} />);
      return page(
        <BagProblem
          order={order}
          item={item}
          title="A bag is missing, or too light"
          kinds={[
            { kind: "missing_bag", label: "A bag is missing", page: missing },
            { kind: "too_little", label: "There is too little in it", page: light },
          ]}
          ask={{ label: "What did you get?" }}
          photoHelp="All bags you got, or the bag on a kitchen scale."
        />,
      );
    }
    case "torn_bag":
    case "old_date":
    case "damaged_box": {
      if (!item && what !== "damaged_box") return which();
      const seen = await look(what);
      if (!seen.possible) return page(<TooLate order={order} look={seen} />);
      return page(
        <BagProblem
          order={order}
          item={item ?? null}
          title={w.problem(what)}
          kinds={[{ kind: what, label: "", page: seen }]}
          ask={{ label: what === "old_date" ? "Which date stands on the bag?" : "What does it look like?" }}
          photoHelp={
            what === "damaged_box"
              ? "The box from outside, and what became of the bags."
              : what === "old_date"
                ? "The label with the roast date."
                : "Where it is torn or open."
          }
        />,
      );
    }
    case "beans": {
      if (!item) return which();
      const seen = await look("burnt_or_stale");
      if (!seen.possible) return page(<TooLate order={order} look={seen} />);
      return page(<Beans order={order} item={item} page={seen} />);
    }
    case "taste": {
      if (!item) return which();
      const seen = await look("not_my_taste");
      if (!seen.possible) return page(<TooLate order={order} look={seen} />);
      const after = await word(searchParams, "after");
      return page(
        <Taste
          order={order}
          item={item}
          page={seen}
          after={after && after in w.OFF_WORDS ? (after as keyof typeof w.OFF_WORDS) : null}
        />,
      );
    }
    case "safety":
      if (!item) return which();
      return page(<Safety order={order} item={item} />);
    case "counter":
      if (order.get !== "pickup") return which();
      return page(<Counter order={order} first={await word(searchParams, "what")} />);
    case "missing": {
      if (order.get !== "shipping") return which();
      const seen = await look("not_here");
      if (!seen.possible) return page(<NotThereYet order={order} />);
      const news = order.box?.news
        ? `USPS says: ${order.box.news.replace(/[.]$/, "").replace(/^L/, "l")}`
        : "USPS says it was delivered";
      const at = order.gotItAt ? ` on ${w.dayAndTime(order.gotItAt, order.shop.timeZone, order.today)}` : "";
      return page(<NotHere order={order} page={seen} said={`${news}${at}.`} />);
    }
    case "payment": {
      const looked = await askForPage(
        getPayments,
        { params: { number: order.number } },
        paths.order(number, here),
      );
      return page(<PaymentProblem order={order} looked={looked} />);
    }
    default:
      return notFound();
  }
}

/** The days for it are over, or it does not fit how the order stands. A person can still help. */
function TooLate({ order: o, look }: { readonly order: Order; readonly look: ProblemPage }) {
  return (
    <Stack gap={[24, 36]}>
      <Top small={nameOf(o)} title={look.until && look.until < o.today ? "It is a while ago" : "Not now"}>
        {look.until && look.until < o.today
          ? `By itself this works for ${w.count(o.promises.reportDays, "day")}, until ${w.day(look.until, o.today)}. Write to us, and a person looks at it.`
          : "Nothing of this order has left the shop yet. Write to us if something else is wrong."}
      </Top>
      <div className="row row--wrap" style={{ gap: 12 }}>
        <ButtonLink to={paths.order(o.number, "talk")} full="phone">
          Write to us
        </ButtonLink>
        <ButtonLink to={paths.order(o.number)} look="second" full="phone">
          Back to the order
        </ButtonLink>
      </div>
    </Stack>
  );
}

/** "It has not arrived", and the mail does not say that it did. */
function NotThereYet({ order: o }: { readonly order: Order }) {
  const due = o.box?.expectedOn ?? o.arrives?.until ?? null;
  const left = bagOf(o.state) === "with_the_mail";
  return (
    <Stack gap={[24, 36]}>
      <Top small={nameOf(o)} title={left ? "It is still on its way" : "It has not left yet"}>
        {left
          ? `USPS has the box${due ? ` and plans it for ${w.day(due, o.today)}` : ""}. If it is ${w.daysLong(o.promises.lateDays)} late, we ask you what you want: your money back, a new bag, or wait. You do not have to watch it.`
          : `${o.shop.name} gives it to the mail${o.roastOn ? ` after the roast on ${w.day(o.roastOn, o.today)}` : " soon"}. We email you the moment it leaves.`}
      </Top>
      <div className="row row--wrap" style={{ gap: 12 }}>
        <ButtonLink to={paths.order(o.number)} full="phone">
          Back to the order
        </ButtonLink>
        <ButtonLink to={paths.order(o.number, "talk")} look="second" full="phone">
          Write to us
        </ButtonLink>
      </div>
    </Stack>
  );
}
