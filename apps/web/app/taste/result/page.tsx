import { type CoffeeCard, getTaste, tasteMatches } from "@eightblocks/contracts";
import { ButtonLink, P, Stack, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SitePage } from "../../../src/frames/site";
import { paths } from "../../../src/paths";
import { ask } from "../../../src/server/api";
import { openCity } from "../../../src/server/visitor";
import { CoffeePhoto } from "../../../src/shop/picture";
import { AddButton } from "../../../src/shop/quick-add";
import { whenText } from "../../../src/shop/when-text";
import { answersInAddress, readAnswers, saysSomething } from "../../../src/taste/answers";
import { KeepAnswers } from "../../../src/taste/quiz";

export const metadata: Metadata = { title: "Coffee you may like", robots: { index: false } };

/** Three coffees that fit the answers, each from another roaster (Web 12.4). */
export default async function Page({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { me, market, place } = await openCity();
  const fresh = readAnswers(await searchParams);
  const waits = saysSomething(fresh);
  const answers = waits ? fresh : me ? (await ask(getTaste, {})).answers : fresh;
  if (!saysSomething(answers)) redirect(paths.taste());
  const { family } = answers;
  const { coffees, market: city } = await ask(tasteMatches, {
    query: { market: market.slug, near: place?.slug, family: family ?? undefined },
  });
  const kept = me && !waits;
  return (
    <SitePage on="Coffee" back={paths.taste({ ...answersInAddress(answers), q: "3" })} max={620}>
      <Stack gap={[24, 32]}>
        <Stack gap={8}>
          <ToolTitle>
            {family ? `You like ${w.taste(family).toLowerCase()}` : "Three to start with"}
          </ToolTitle>
          <P>
            {family ? w.TASTE_SAYS[family] : "Every taste, the next roasts first."}
            {kept ? (family ? " We remember this and put these first." : " We remember your answers.") : ""}
          </P>
        </Stack>
        {coffees.length > 0 ? (
          <ul className="plain-list">
            {coffees.map((c) => (
              <Match key={c.id} coffee={c} market={city.slug} today={city.today} />
            ))}
          </ul>
        ) : (
          <P>Nobody has a coffee like this right now. The next roasts are never far.</P>
        )}
        <Stack gap={10}>
          {me && waits ? <KeepAnswers answers={answers} /> : null}
          <ButtonLink
            full
            {...(me && waits ? { look: "second" as const } : {})}
            to={paths.coffees(market.slug, family ? { taste: family } : {})}
          >
            See all {family ? w.taste(family).toLowerCase() : "coffee"}
          </ButtonLink>
          {me ? null : (
            <ButtonLink full look="second" to={paths.signIn(paths.tasteResult(answersInAddress(answers)))}>
              Sign in, and we remember this
            </ButtonLink>
          )}
          <ButtonLink full look="second" to={paths.taste(answersInAddress(answers))}>
            Change my answers
          </ButtonLink>
        </Stack>
      </Stack>
    </SitePage>
  );
}

function Match({
  coffee: c,
  market,
  today,
}: {
  readonly coffee: CoffeeCard;
  readonly market: string;
  readonly today: string;
}) {
  return (
    <li className="match">
      <CoffeePhoto photo={c.photo} name={c.name} className="match__photo" />
      <Link className="match__text" href={paths.coffee(market, c.shop.slug, c.slug)}>
        <strong>{c.name}</strong>
        <span>{c.shop.name}</span>
        <span>{whenText(c, today)}</span>
        <span className="match__price">{w.price(c.priceCents)}</span>
      </Link>
      <AddButton coffee={c} look="lined" />
    </li>
  );
}
