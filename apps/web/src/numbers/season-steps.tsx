import type { SeasonsPage } from "@eightblocks/contracts";
import { Icon } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import Link from "next/link";
import { mayOpen, type Opens } from "../frames/for-books";
import { paths } from "../paths";

type Step = Extract<SeasonsPage, { ready: true }>["steps"][number];
const pounds = (n: number) => `${n.toLocaleString("en-US")} lb`;

/** What to get ready, with the numbers of last year (Web 16.13). */
function wordsOf(s: Step): { readonly title: string; readonly text: string; readonly to: string } {
  switch (s.what) {
    case "order_bags":
      return {
        title: "Order bags and gift boxes",
        text: `Printers need longer in the fall, so this counts ${w.count(s.weeks, "week")} for them.${s.bagsLastDecember > 0 ? ` You used ${s.bagsLastDecember.toLocaleString("en-US")} bags last December.` : ""}`,
        to: "costs/add",
      };
    case "order_green":
      return {
        title: "Order green for eight weeks",
        text:
          [
            `Last year they took ${pounds(s.lastYearLb)}, an average eight weeks ${pounds(s.usualLb)}.`,
            s.growthPercent !== null && Math.abs(s.growthPercent) >= 3
              ? `You sell ${Math.abs(s.growthPercent)}% ${s.growthPercent > 0 ? "more" : "less"} now, so plan on ${pounds(s.planLb)}`
              : `Plan on ${pounds(s.planLb)}`,
          ].join(" ") + (s.cents === null ? "." : ` and about ${w.whole(s.cents)}.`),
        to: "ahead/green",
      };
    case "gift_set":
      return {
        title: "Put your gift set on the page",
        text: "People look for presents from the first days of November.",
        to: "coffees/sets",
      };
    case "more_roast_days":
      return {
        title: "Add a roast day",
        text: `At last year’s pace that is ${w.count(s.batchesADay, "batch", "batches")} on each roast day, more than a full day for your roaster.`,
        to: "days",
      };
    case "last_roast":
      return {
        title: "Last roast that surely arrives before Christmas",
        text: `A ${w.weekdayName(s.on)}. Say so on your page from the first of December.`,
        to: "page",
      };
    case "week_off":
      return {
        title: "Close for a week?",
        text: `Last year this week left you ${w.whole(s.leftLastYear)}. The rent runs anyway.`,
        to: "days/off",
      };
  }
}

export const SeasonSteps = ({
  shop,
  steps,
  opens,
}: {
  readonly shop: string;
  readonly steps: readonly Step[];
  readonly opens: Opens;
}) => (
  <ul className="agenda agenda--dates">
    {steps.map((s) => {
      const words = wordsOf(s);
      const line = (
        <>
          <strong>{w.monthDay(s.on)}</strong>
          <span className="agenda__what agenda__what--below">
            <strong>{words.title}</strong>
            <small>{words.text}</small>
          </span>
        </>
      );
      return (
        <li key={s.what}>
          {mayOpen(opens, words.to) ? (
            <Link href={paths.shop(shop, words.to)}>
              {line}
              <Icon name="next" size={18} />
            </Link>
          ) : (
            <div>{line}</div>
          )}
        </li>
      );
    })}
  </ul>
);
