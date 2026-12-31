import { getShopMenu } from "@eightblocks/contracts";
import { Line, Lines, Muted, Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { SignOut } from "../../../../src/account/sign-out";
import { underLine } from "../../../../src/frames/menu-words";
import { ShopPage } from "../../../../src/frames/shop";
import { menuOf } from "../../../../src/frames/shop-nav";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { type ShopParams, workFor } from "../../../../src/server/work";

export const metadata: Metadata = { title: "Menu" };

/** The menu of a shop on a phone (Web 9.5). A computer shows it beside every page. */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "menu");
  const menu = await askForPage(getShopMenu, { params: { shop: slug } }, paths.shop(slug, "menu"));
  const lists = menuOf(work);
  // Whoever does the taxes has no page of their own here. They need us, and their other shops.
  const isForBooks = work.role === "accountant" && work.lookingUntil === null;
  const groups = isForBooks ? [...lists, { name: "You" as const, lines: [] }] : lists;
  return (
    <ShopPage work={work} title="Menu">
      <Stack gap={28}>
        {groups.map((group) => (
          <Stack key={group.name} gap={4} as="section">
            <Muted size={14}>{group.name}</Muted>
            <Lines label={group.name} className="rows--menu">
              {group.lines.map((line) => (
                <Line
                  key={line.name}
                  title={line.name}
                  sub={underLine(line.name, menu, work) ?? undefined}
                  to={paths.shop(slug, line.to)}
                  value={line.count ? <strong className="t--accent">{line.count}</strong> : undefined}
                />
              ))}
              {group.name === "You" ? <Line title="Help" sub="Write to us, or call" to={paths.help} /> : null}
              {group.name === "You" && work.others ? (
                <Line title="Another shop" sub="You work in more than one" to="/roaster" />
              ) : null}
              {group.name === "You" && !isForBooks ? (
                <Line
                  title="See your page"
                  sub="As customers see it"
                  to={paths.roaster(work.market.slug, slug)}
                />
              ) : null}
            </Lines>
          </Stack>
        ))}
        <SignOut />
      </Stack>
    </ShopPage>
  );
}
