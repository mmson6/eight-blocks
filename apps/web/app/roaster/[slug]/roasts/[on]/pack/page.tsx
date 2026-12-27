import { Figure, Row, Stack, Table, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { paths } from "../../../../../../src/paths";
import { type RoastParams, roastFor } from "../../../../../../src/server/roast";
import { workFor } from "../../../../../../src/server/work";
import { PaperPage } from "../../../../../../src/work/paper";

export const metadata: Metadata = { title: "Pack list" };

/** One sheet for the packing table (Web 7.6). */
export default async function Page({ params }: RoastParams) {
  const { slug, on } = await params;
  const [work, plan] = await Promise.all([workFor(slug, `roasts/${on}/pack`), roastFor(slug, on, "pack")]);
  const bags = plan.pack.reduce((n, p) => n + p.quantity, 0);
  const lines = [...plan.pack].sort(
    (a, b) =>
      a.coffee.localeCompare(b.coffee) || a.size.localeCompare(b.size) || a.name.localeCompare(b.name),
  );
  return (
    <PaperPage back={paths.shop(slug, `roasts/${on}`)}>
      <Row between align="top" gap={24}>
        <Stack gap={4}>
          <h1 className="title">
            <Figure size={34}>Pack list</Figure>
          </h1>
          <Text>
            {work.name}, roast of {w.dayWithYear(plan.on)}
          </Text>
        </Stack>
        <Stack className="t--right">
          <strong>{w.count(bags, "bag")}</strong>
          <span>{w.count(plan.orders, "order")}</span>
        </Stack>
      </Row>
      <Table
        caption="Bags to pack"
        columns={[
          { name: "Name", width: "20%" },
          { name: "Coffee", width: "26%" },
          { name: "Size", width: "14%" },
          { name: "Grind", width: "16%" },
          { name: "How", width: "12%" },
          { name: "Done" },
        ]}
        rows={lines.map((p, i) => ({
          key: `${p.number}-${i}`,
          cells: [
            p.name,
            p.coffee,
            `${p.size}${p.quantity > 1 ? ` × ${p.quantity}` : ""}`,
            w.sentence(w.grind(p.grind)),
            p.get === "pickup" ? "Pickup" : "Ship",
            <span key="box" className="tick-box" aria-hidden="true" />,
          ],
        }))}
      />
      <Text as="p">
        Write the roast date on every bag: <strong>{w.monthDayYear(plan.on)}</strong>
      </Text>
    </PaperPage>
  );
}
