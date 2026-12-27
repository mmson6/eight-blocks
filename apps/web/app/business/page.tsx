import { getRoaster, listCompanies, lookAtStart } from "@eightblocks/contracts";
import { ButtonLink, Line, Lines, Stack, ToolTitle } from "@eightblocks/ui";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Intro, OpenForm } from "../../src/business/open-form";
import { BarePage, SitePage } from "../../src/frames/site";
import { paths } from "../../src/paths";
import { ask } from "../../src/server/api";
import { type Words, word } from "../../src/server/order";
import { openCity } from "../../src/server/visitor";

export const metadata: Metadata = {
  title: "Coffee for offices and cafés",
  description: "5 lb bags from roasters nearby, one order and one invoice for all of them. No contract.",
};

/** Opening a business account (Web 13.9). Whoever has one goes there, or picks one. */
export default async function Page({ searchParams }: { readonly searchParams: Words }) {
  const [{ me, market }, by, all, fresh] = await Promise.all([
    openCity(),
    word(searchParams, "with"),
    word(searchParams, "all"),
    word(searchParams, "new"),
  ]);
  const companies = me ? (await ask(listCompanies, {})).companies : [];
  const [only] = companies;
  if (only && !fresh && !by) {
    if (companies.length === 1 && !all) redirect(paths.business(only.slug, "order"));
    return (
      <BarePage max={560}>
        <ToolTitle>Which business?</ToolTitle>
        <Lines label="Your businesses" className="rows--lined">
          {companies.map((c) => (
            <Line key={c.slug} to={paths.business(c.slug, "order")} title={c.name}>
              <ButtonLink look="second" small to={paths.business(c.slug, "order")} label={`Open ${c.name}`}>
                Open
              </ButtonLink>
            </Line>
          ))}
        </Lines>
        <div>
          <ButtonLink look="second" to={paths.business("", "", { new: "1" })}>
            Open another account
          </ButtonLink>
        </div>
      </BarePage>
    );
  }
  const [start, shop] = await Promise.all([
    ask(lookAtStart, { query: { market: market.slug, people: 12 } }),
    // An old link of a roaster that is gone is a link to this page.
    by ? ask(getRoaster, { params: { shop: by }, query: {} }).catch(() => null) : null,
  ]);
  return (
    <SitePage max={1040}>
      <Stack gap={[24, 36]}>
        <Stack gap={8}>
          <ToolTitle>Open a business account</ToolTitle>
          <Intro shop={shop?.name ?? null} />
        </Stack>
        <OpenForm
          market={market.slug}
          email={me?.email ?? null}
          shop={shop && by ? { slug: by, name: shop.name } : null}
          start={start}
        />
      </Stack>
    </SitePage>
  );
}
