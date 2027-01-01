import { ApiError, lookAtPrepared } from "@eightblocks/contracts";
import { PREPARED_DAYS } from "@eightblocks/core/live";
import { ButtonLink, Muted, P, Stack, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { BarePage } from "../../../src/frames/site";
import { paths, withQuery } from "../../../src/paths";
import { ask } from "../../../src/server/api";
import { type Words, word } from "../../../src/server/order";
import { visitor } from "../../../src/server/visitor";
import { OtherInbox } from "../../../src/setup/other-inbox";
import { PreparedShop } from "../../../src/setup/prepared";

export const metadata: Metadata = {
  title: "Your page is ready to check",
  robots: { index: false },
  referrer: "no-referrer",
};

/** Behind the button of our email after a visit (Web 6.20). Looking changes nothing: a mail program may open it, too. */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ link: string }>;
  readonly searchParams: Words;
}) {
  const link = decodeURIComponent((await params).link);
  const { me } = await visitor();
  const t = await ask(lookAtPrepared, { params: { link } }).catch((error: unknown) => {
    if (error instanceof ApiError && error.status < 500) return null;
    throw error;
  });
  if (t?.state === "open") {
    const here = `/prepared/${encodeURIComponent(link)}`;
    return (
      <BarePage max={760}>
        <Stack gap={[24, 36]}>
          <Stack gap={8}>
            <Muted>
              {w.preparedBy(t.by, t.visitedOn)}
              {`, ${t.visitedOn === t.sentOn ? "during" : "after"} the visit`}
            </Muted>
            <ToolTitle>{t.name} is ready for you</ToolTitle>
            <P size={17}>Look at each line. Nothing is public and nothing is signed until you say so.</P>
          </Stack>
          {me && me.email.toLowerCase() !== t.to.toLowerCase() ? (
            <OtherInbox to={t.to} me={me.email} next={withQuery("/signin", { next: here, email: t.to })} />
          ) : (
            <PreparedShop
              shop={t}
              first={{ link, to: t.to, hasAccount: t.hasAccount, isSignedIn: me !== null }}
              startsWithNo={(await word(searchParams, "no")) === "1"}
            />
          )}
        </Stack>
      </BarePage>
    );
  }
  return (
    <BarePage>
      {t?.state === "opened" ? (
        <Stack gap={24}>
          <Stack gap={10}>
            <ToolTitle>{t.name} is yours already</ToolTitle>
            <P size={17}>Sign in with the address that our email went to, and go on where you stopped.</P>
          </Stack>
          <ButtonLink full to={paths.shop(t.slug, "prepared")}>
            Open it
          </ButtonLink>
        </Stack>
      ) : (
        <Stack gap={24}>
          <Stack gap={10}>
            <ToolTitle>This button does not work anymore</ToolTitle>
            <P size={17}>
              It works for {w.span(PREPARED_DAYS)}. After that we delete what we typed, or right away when you
              tell us. There may also be a newer email from us in your inbox. Your page in our directory is
              still there, and you can claim it any day.
            </P>
          </Stack>
          <ButtonLink full to="/claim">
            Find my roastery
          </ButtonLink>
        </Stack>
      )}
    </BarePage>
  );
}
