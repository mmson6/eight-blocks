import { ApiError, finishSquare } from "@eightblocks/contracts";
import { ButtonLink, P, Row, Stack, ToolTitle } from "@eightblocks/ui";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BarePage } from "../../../src/frames/site";
import { paths, withQuery } from "../../../src/paths";
import { ask } from "../../../src/server/api";

export const metadata: Metadata = {
  title: "Connecting your numbers",
  robots: { index: false },
  // The address holds a word that opens their register for five minutes.
  referrer: "no-referrer",
};

/** Why nothing is connected, in words that say what to do next. */
function whyNot(error: ApiError): readonly [title: string, text: string] {
  if (error.details.why === "said_no")
    return [
      "Square said no",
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
  return ["Square did not answer", "Nothing is connected yet. Please try it again in a few minutes."];
}

/** Square sends people back to here, with its answer in the address (Web 18.6). */
export default async function Page({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const query = Object.fromEntries(
    Object.entries(await searchParams).flatMap(([k, v]) => (typeof v === "string" ? [[k, v] as const] : [])),
  );
  // Somebody has typed the address of this page. There is nothing to finish.
  if (!query.code && !query.error) redirect(paths.forRoasteries);
  let shop: string;
  try {
    ({ shop } = await ask(finishSquare, { body: { query } }));
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.code === "sign_in") redirect(paths.signIn(withQuery(paths.squareConnected, query)));
    const [title, text] = whyNot(error);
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
  redirect(paths.shop(shop, "review/sources", { connected: "square" }));
}
