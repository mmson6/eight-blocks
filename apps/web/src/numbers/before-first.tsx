import type { StartPage } from "@eightblocks/contracts";
import { MIN_WEEKS } from "@eightblocks/core/live";
import { ButtonLink, P, Stack, Table } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../paths";
import { Todo, Todos } from "./todo";

/** What can be seen when, while there is little to see (Web 18.10). */
export function BeforeFirst({
  shop,
  today,
  start,
  changes,
  weeks = 0,
  short,
}: {
  readonly shop: string;
  readonly today: string;
  readonly start: StartPage;
  readonly changes: boolean;
  /** Weeks that have numbers. */
  readonly weeks?: number;
  /** Above a review that is there already: only the sentence and the list. */
  readonly short?: boolean;
}) {
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const monday = new Date(Date.parse(today) + ((8 - weekday) % 7 || 7) * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const rows: [string, string][] = [
    ["Now", "What each bag leaves. How many bags pay for the shop"],
    ...(short ? [] : [[w.day(monday), "What you kept, and where the money went"] as [string, string]]),
    [`After ${MIN_WEEKS} weeks`, "What is usual for you, how many bags to expect, and when to order green"],
    ["After 12 weeks", "How far off that was, so you know how much to trust it"],
    ["After a year", "Your seasons, and this week against last year’s"],
  ];
  return (
    <Stack gap={[36, 56]}>
      <P style={{ maxWidth: 680 }}>
        {weeks === 0
          ? `There is no whole week of numbers yet. After ${w.numberWord(MIN_WEEKS)} weeks we show what is usual for you and start to look ahead.`
          : `There ${weeks === 1 ? "is one week" : `are ${w.numberWord(weeks)} weeks`} of numbers so far, and that says little. After ${w.numberWord(MIN_WEEKS)} weeks we show what is usual for you and start to look ahead.`}
      </P>
      <Table
        caption="When you can see what"
        columns={[{ name: "When", width: "24%" }, { name: "What you can see" }]}
        rows={rows.map(([when, what]) => ({
          key: when,
          cells: [when, what],
          phone: { title: when, sub: what },
        }))}
      />
      {changes ? (
        <Todos title="Until then">
          {!start.beans || !start.shop || !start.sales ? (
            <Todo
              title="Finish the set-up"
              text="Beans, the shop, and one week of sales. Five minutes together."
            >
              <ButtonLink look="second" small to={paths.shop(shop, "review/start")}>
                Go on
              </ButtonLink>
            </Todo>
          ) : null}
          <Todo title="See what each bag leaves" text="It works from the first day.">
            <ButtonLink look="second" small to={paths.shop(shop, "review/bags")}>
              Left per bag
            </ButtonLink>
          </Todo>
          <Todo title="Skip the wait" text="Upload last year’s orders and you see your seasons today.">
            <ButtonLink look="second" small to={paths.shop(shop, "review/files/new")}>
              Upload a file
            </ButtonLink>
          </Todo>
        </Todos>
      ) : null}
    </Stack>
  );
}
