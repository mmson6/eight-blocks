import { getMonth } from "@eightblocks/contracts";
import { Figure, Stack, Table, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { monthRows } from "../../../../../../src/numbers/month-rows";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { only, seesMoney, workFor } from "../../../../../../src/server/work";
import { PaperPage } from "../../../../../../src/work/paper";

export const metadata: Metadata = { title: "The month, on paper" };

/** One month for a folder, or as a PDF from the print window (Web 15.2). */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ month?: string }>;
}) {
  const { slug } = await params;
  const { month } = await searchParams;
  const work = await workFor(slug, "review/month/print");
  only(seesMoney(work));
  const { page: m } = await askForPage(
    getMonth,
    { params: { shop: slug }, query: month && /^\d{4}-\d\d$/.test(month) ? { month } : {} },
    paths.shop(slug, "review/month/print", { month }),
  );
  if (!m) notFound();
  const name = w.monthName(`${m.month}-01`);
  const year = Number(m.month.slice(0, 4));
  return (
    <PaperPage back={paths.shop(slug, "review/month", { month: m.month })}>
      <Stack gap={4}>
        <h1 className="title">
          <Figure size={34}>{m.title}</Figure>
        </h1>
        <Text>
          {work.name}, {name} {year}
          {m.complete ? "" : ", not complete"}
        </Text>
      </Stack>
      <Table
        caption={`${name} ${year}`}
        columns={[
          { name: "", width: "40%" },
          { name: `${name} ${year}`, right: true },
          ...(m.before
            ? [
                { name: `${name} ${year - 1}`, right: true },
                { name: "Change", right: true },
              ]
            : []),
        ]}
        rows={monthRows(m).map((r) => ({
          key: r.title,
          cells: [r.title, r.now, ...(m.before ? [r.before, r.change] : [])],
        }))}
      />
      <Table
        caption="Month by month"
        columns={[
          { name: "Month", width: "40%" },
          { name: "Sales", right: true },
          { name: "Kept", right: true },
          { name: "Of sales", right: true },
        ]}
        rows={[...m.bars].reverse().map((b) => ({
          key: b.month,
          cells: [
            `${w.monthName(`${b.month}-01`)} ${b.month.slice(0, 4)}`,
            w.whole(b.sales),
            w.whole(b.kept),
            `${Math.round(b.keptBps / 100)}%`,
          ],
        }))}
      />
      {m.note.wentWell || m.note.toChange ? (
        <Stack gap={4}>
          {m.note.wentWell ? <Text as="p">Went well: {m.note.wentWell}</Text> : null}
          {m.note.toChange ? <Text as="p">To change: {m.note.toChange}</Text> : null}
        </Stack>
      ) : null}
      <Text as="p" size={14}>
        “Kept” is what stays after beans, bags, fees, postage, rent, wages, and repairs, before income tax and
        the owners’ own pay. Sales are without sales tax.
      </Text>
    </PaperPage>
  );
}
