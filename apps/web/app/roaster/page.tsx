import { myShops } from "@eightblocks/contracts";
import { ButtonLink, Line, Lines, P, Stack, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BarePage } from "../../src/frames/site";
import { paths } from "../../src/paths";
import { askForPage } from "../../src/server/api";

export const metadata: Metadata = { title: "Which shop?" };

const ROLES = { owner: "Owner", manager: "Manager", staff: "Staff", accountant: "Accountant" } as const;

/** One person, several shops: mostly accountants (Web 9.8). */
export default async function Page() {
  const { shops } = await askForPage(myShops, {}, "/roaster");
  const [only] = shops;
  if (!only) redirect(paths.forRoasteries);
  if (shops.length === 1) redirect(paths.shop(only.slug));
  return (
    <BarePage max={560}>
      <Stack gap={8}>
        <ToolTitle>Which shop?</ToolTitle>
        <P size={17}>
          You work with {w.numberWord(shops.length)} of them. Every page shows only the one you choose.
        </P>
      </Stack>
      <Lines label="Your shops" className="rows--lined">
        {shops.map((s) => (
          <Line
            key={s.slug}
            to={paths.shop(s.slug)}
            title={s.name}
            sub={[
              ROLES[s.role],
              s.neighborhood,
              s.waiting > 0 && s.role !== "accountant" ? `${w.count(s.waiting, "order")} waiting` : null,
            ]
              .filter(Boolean)
              .join(", ")}
          >
            <ButtonLink look="second" small to={paths.shop(s.slug)} label={`Open ${s.name}`}>
              Open
            </ButtonLink>
          </Line>
        ))}
      </Lines>
    </BarePage>
  );
}
