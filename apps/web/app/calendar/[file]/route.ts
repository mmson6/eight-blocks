import { ApiError, readCalendar } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { calendarFile } from "../../../src/numbers/calendar-file";
import { paths } from "../../../src/paths";
import { ask } from "../../../src/server/api";
import { site } from "../../../src/server/site";

const PAGE: Readonly<Record<string, string>> = {
  order: "ahead/green",
  ends: "ahead/green",
  sales_tax: "tax",
  income_tax: "tax/income",
  cost: "ahead/cash",
  event: "ahead/roasting",
};

/** What a calendar program reads by itself, again and again (Web 16.1). Whoever has the address sees dates and names. */
export async function GET(_: Request, { params }: { readonly params: Promise<{ file: string }> }) {
  const { file } = await params;
  const token = file.replace(/\.ics$/, "");
  try {
    const plan = await ask(readCalendar, { params: { token } });
    const here = await site();
    const text = calendarFile({
      name: `${plan.shop}, plan ahead`,
      host: new URL(here).host,
      at: new Date(plan.at),
      days: plan.days.map((d) => ({
        on: d.on,
        title: w.calendarWords(d),
        key: `${plan.slug} ${d.what} ${d.name} ${d.what === "order" ? "" : d.on}`.trim(),
        url: `${here}${paths.shop(plan.slug, PAGE[d.what] ?? "ahead")}`,
      })),
    });
    return new Response(text, {
      headers: {
        "content-type": "text/calendar; charset=utf-8",
        "cache-control": "private, max-age=3600",
        "x-robots-tag": "noindex",
      },
    });
  } catch (error) {
    if (error instanceof ApiError && error.status < 500)
      return new Response("This address is not in use any more.", { status: 404 });
    return new Response("Please try again later.", { status: 503, headers: { "retry-after": "600" } });
  }
}
