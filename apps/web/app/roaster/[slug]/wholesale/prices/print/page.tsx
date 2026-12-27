import { getWholesalePrices } from "@eightblocks/contracts";
import { Muted, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { site } from "../../../../../../src/server/site";
import { leads, only, type ShopParams, workFor } from "../../../../../../src/server/work";
import { PaperPage } from "../../../../../../src/work/paper";

export const metadata: Metadata = { title: "Wholesale price list" };

const LEVELS: Readonly<Record<string, string>> = { light: "light", medium: "medium", dark: "dark" };

/** One page to leave at a café: coffees, prices for 5 lb, how it gets there, and where to order. */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "wholesale/prices/print");
  only(leads(work));
  const p = await askForPage(
    getWholesalePrices,
    { params: { shop: slug } },
    paths.shop(slug, "wholesale/prices/print"),
  );
  if (!p.offer) redirect(paths.shop(slug, "wholesale"));
  const rows = p.rows.filter((r) => r.priceCents !== null && !r.isGone);
  const { deliversMiles, ships, pickup } = p.offer;
  const ways = w.list(
    [
      deliversMiles ? `we bring it within ${w.count(deliversMiles, "mile")}` : "",
      ships ? "we ship it with USPS" : "",
      pickup ? "you pick it up" : "",
    ].filter(Boolean),
    "or",
  );
  const link = `${await site()}${paths.business("", "", { with: slug })}`;
  return (
    <PaperPage back={paths.shop(slug, "wholesale/prices")}>
      <Stack gap={28} className="invoice-paper">
        <div className="invoice-paper__head">
          <Stack gap={2}>
            <h1 className="t t--strong" style={{ fontSize: 26 }}>
              {work.name}
            </h1>
            <Muted as="p">Coffee for cafés and offices, in 5 lb bags</Muted>
          </Stack>
          <Stack gap={2} className="t--right">
            <Muted as="p">{w.monthDayYear(p.today)}</Muted>
            {p.contact.address ? <Muted as="p">{p.contact.address}</Muted> : null}
            {p.contact.phone ? <Muted as="p">{w.phoneNumber(p.contact.phone)}</Muted> : null}
          </Stack>
        </div>
        <table className="table">
          <caption className="sr-only">Prices for 5 lb</caption>
          <thead>
            <tr>
              <th scope="col">Coffee</th>
              <th scope="col">Tastes like</th>
              <th scope="col" className="right">
                5 lb
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <strong>{r.name}</strong>
                  {r.roastLevel ? `, ${LEVELS[r.roastLevel] ?? r.roastLevel} roast` : ""}
                  {r.decaf ? ", decaf" : ""}
                </td>
                <td>{r.notes.join(", ")}</td>
                <td className="right num">{w.usd(r.priceCents ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Stack gap={6}>
          <Text as="p">Roasted to order. {w.sentence(ways)}.</Text>
          <Muted as="p">
            Sales tax is added for offices. Cafés that sell it on pay none, with a resale certificate.
          </Muted>
        </Stack>
        <Text as="p">
          Order at <strong>{link.replace(/^https?:\/\//, "")}</strong>
        </Text>
      </Stack>
    </PaperPage>
  );
}
