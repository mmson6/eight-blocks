import { Line, Lines, Muted, Stack } from "@hereabouts/ui";
import type { Metadata } from "next";
import { SignOut } from "../../../../src/account/sign-out";
import { ShopPage } from "../../../../src/frames/shop";
import { menuOf } from "../../../../src/frames/shop-nav";
import { paths } from "../../../../src/paths";
import { type ShopParams, workFor } from "../../../../src/server/work";

export const metadata: Metadata = { title: "Menu" };

/** The menu of a shop on a phone (Web 9.5). A computer shows it beside every page. */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "menu");
  return (
    <ShopPage work={work} title="Menu">
      <Stack gap={28}>
        {menuOf(work).map((group) => (
          <Stack key={group.name} gap={4} as="section">
            <Muted size={14}>{group.name}</Muted>
            <Lines label={group.name} className="rows--menu">
              {group.lines.map((line) => (
                <Line
                  key={line.name}
                  title={line.name}
                  to={paths.shop(slug, line.to)}
                  value={line.count ? <strong className="t--accent">{line.count}</strong> : undefined}
                />
              ))}
            </Lines>
          </Stack>
        ))}
        <Stack gap={4} as="section">
          <Muted size={14}>You</Muted>
          <Lines label="You" className="rows--menu">
            {work.others ? <Line title="Another shop" to="/roaster" /> : null}
            <Line title="Help" sub="Write to us, or call" to={paths.shop(slug, "help")} />
            <Line title="Hereabouts, as customers see it" to="/" />
          </Lines>
        </Stack>
        <SignOut />
      </Stack>
    </ShopPage>
  );
}
