import { myShops } from "@eightblocks/contracts";
import { ButtonLink, P, Stack, ToolTitle } from "@eightblocks/ui";
import type { Metadata } from "next";
import { BarePage } from "../../../src/frames/site";
import { paths } from "../../../src/paths";
import { askForPage } from "../../../src/server/api";
import { type Words, word } from "../../../src/server/order";
import { LetItIn } from "../../../src/team/devices";

export const metadata: Metadata = { title: "Add a tablet", robots: { index: false } };

/** Behind the square code on a new tablet. Only the owner or a manager can let it in (roasters 8.14). */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ code: string }>;
  readonly searchParams: Words;
}) {
  const { code } = await params;
  const wish = await word(searchParams, "shop");
  const clean = code
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 6);
  const { shops } = await askForPage(myShops, {}, paths.tablet(clean, wish));
  const mine = shops
    .filter((s) => s.role === "owner" || s.role === "manager")
    .sort((a, b) => Number(b.slug === wish) - Number(a.slug === wish));
  return (
    <BarePage max={560}>
      {mine.length > 0 && clean.length === 6 ? (
        <LetItIn code={clean} shops={mine.map(({ slug, name }) => ({ slug, name }))} />
      ) : (
        <Stack gap={14}>
          <ToolTitle>{mine.length > 0 ? "This code is not complete" : "Ask the owner of the shop"}</ToolTitle>
          <P>
            {mine.length > 0
              ? "Please scan it once more, or type the six letters and numbers."
              : "Only an owner or a manager can add a tablet. They scan this code, or type it on the page of their team."}
          </P>
          {mine[0] ? (
            <div>
              <ButtonLink to={paths.shop(mine[0].slug, "team/devices")}>Type it</ButtonLink>
            </div>
          ) : null}
        </Stack>
      )}
    </BarePage>
  );
}
