import { getSalesTax } from "@eightblocks/contracts";
import { Figure, Stack, Table, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { taxLines } from "../../../../../src/numbers/tax-lines";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { only, workFor } from "../../../../../src/server/work";
import { PaperPage } from "../../../../../src/work/paper";

export const metadata: Metadata = { title: "Sales tax, on paper" };

/** The same sheet for a folder, or as a PDF from the print window. */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ from?: string }>;
}) {
  const { slug } = await params;
  const { from } = await searchParams;
  const work = await workFor(slug, "tax/print");
  only(work.can.numbers);
  const p = await askForPage(
    getSalesTax,
    { params: { shop: slug }, query: from && /^\d{4}-\d\d-\d\d$/.test(from) ? { from } : {} },
    paths.shop(slug, "tax/print", { from }),
  );
  if (!p.ready) notFound();
  return (
    <PaperPage back={paths.shop(slug, "tax", from ? { from } : {})}>
      <Stack gap={4}>
        <h1 className="title">
          <Figure size={34}>Sales tax, {w.period(p.from, p.until)}</Figure>
        </h1>
        <Text>
          {work.name}, for {p.form.name}. Due on {w.monthDayYear(p.dueOn)}.
        </Text>
      </Stack>
      <Table
        caption={`${p.form.name}, ${w.period(p.from, p.until)}`}
        columns={[
          { name: `Line on ${p.form.name}`, width: "36%" },
          { name: "Amount", right: true },
          { name: "Where it comes from", width: "46%" },
        ]}
        rows={taxLines(p, work.today).map((l) => ({ key: l.key, cells: [l.name, l.amount, l.from] }))}
      />
      {p.filed ? (
        <Text as="p">
          Filed on {w.monthDayYear(p.filed.on)}
          {p.filed.paid === null ? "" : `, paid ${w.usd(p.filed.paid)}`}
          {p.filed.confirmation ? `, confirmation number ${p.filed.confirmation}` : ""}.
        </Text>
      ) : p.gaps.length > 0 ? (
        <Text as="p">
          Not finished: {w.daysWithout(p.gaps.map((g) => ({ place: g.place, days: g.days.length })))} without
          a number.
        </Text>
      ) : null}
      {p.buyers.length > 0 ? (
        <Table
          caption="Wholesale"
          columns={[
            { name: "Wholesale", width: "36%" },
            { name: "What they do with it" },
            { name: "Certificate" },
          ]}
          rows={p.buyers.map((b) => ({
            key: b.id,
            cells: [
              b.name,
              b.sellsItOn ? "Sells it on" : `Drinks it${b.bought === null ? "" : `, ${w.usd(b.bought)}`}`,
              !b.sellsItOn
                ? "Not needed"
                : b.certificate === "have"
                  ? `Here${b.certificateFrom ? `, signed ${w.monthDayYear(b.certificateFrom)}` : ""}`
                  : "Missing",
            ],
          }))}
        />
      ) : null}
      <Text as="p" size={14}>
        Made with Eight Blocks from the sales of this shop. We are not tax advisers.
      </Text>
    </PaperPage>
  );
}
