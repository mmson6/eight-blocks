import { ApiError, finishConnecting, myShops, StoreSource } from "@hereabouts/contracts";
import { ButtonLink, Line, Lines, P, Row, Stack, ToolTitle } from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { BarePage } from "../../../src/frames/site";
import { paths, withQuery } from "../../../src/paths";
import { ask, askForPage } from "../../../src/server/api";

export const metadata: Metadata = {
  title: "Connecting your numbers",
  robots: { index: false },
  // The address holds a word that opens their store for five minutes.
  referrer: "no-referrer",
};

/** Why nothing is connected, in words that say what to do next. */
function whyNot(error: ApiError, name: string): readonly [title: string, text: string] {
  if (error.details.why === "said_no")
    return [
      `${name} said no`,
      `Nothing is connected. If you pressed “Cancel” there, that is all right. If not, please try it again.`,
    ];
  if (error.code === "code_ended")
    return ["That took too long", "The yes from there counts for twenty minutes. Please start once more."];
  if (error.details.why === "place_is_taken")
    return [
      "Something else hands these numbers in",
      `One place has one source, so no sale counts twice. Disconnect ${String(error.details.name ?? "the other one")} first.`,
    ];
  if (error.status === 404)
    return [
      "This page belongs to somebody else",
      `Sign in as the person who pressed “Connect”, or start once more yourself.`,
    ];
  return [`${name} did not answer`, "Nothing is connected yet. Please try it again in a few minutes."];
}

/** Shopify and Square send people back to here, with their answer in the address (Web 18.6). */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ source: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const source = StoreSource.safeParse((await params).source).data;
  if (!source) notFound();
  const query = Object.fromEntries(
    Object.entries(await searchParams).flatMap(([k, v]) => (typeof v === "string" ? [[k, v] as const] : [])),
  );
  const here = withQuery(`/connected/${source}`, query);
  const name = w.SOURCE_NAMES[source];

  if (!query.code && !query.error) {
    // Somebody comes from the app store there and has not asked for anything yet. For which shop is it?
    const { shops } = await askForPage(myShops, {}, here);
    const mine = shops.filter((s) => s.role === "owner" || s.role === "manager");
    const to = (slug: string) => paths.shop(slug, "review/sources", { connect: source, store: query.shop });
    const [first] = mine;
    if (!first) redirect(paths.forRoasteries);
    if (mine.length === 1) redirect(to(first.slug));
    return (
      <BarePage max={560}>
        <Stack gap={8}>
          <ToolTitle>For which shop?</ToolTitle>
          <P size={17}>You work with {w.numberWord(mine.length)} of them.</P>
        </Stack>
        <Lines label="Your shops" className="rows--lined">
          {mine.map((s) => (
            <Line key={s.slug} title={s.name} sub={s.neighborhood}>
              <ButtonLink look="second" small to={to(s.slug)} label={`Connect ${name} for ${s.name}`}>
                Choose
              </ButtonLink>
            </Line>
          ))}
        </Lines>
      </BarePage>
    );
  }

  let shop: string;
  try {
    ({ shop } = await ask(finishConnecting, { params: { source }, body: { query } }));
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.code === "sign_in") redirect(paths.signIn(here));
    const [title, text] = whyNot(error, name);
    return (
      <BarePage max={560}>
        <Stack gap={12}>
          <ToolTitle>{title}</ToolTitle>
          <P>{text}</P>
        </Stack>
        <Row>
          <ButtonLink to="/roaster">Back to your shop</ButtonLink>
        </Row>
      </BarePage>
    );
  }
  redirect(paths.shop(shop, "review/sources", { connected: source }));
}
