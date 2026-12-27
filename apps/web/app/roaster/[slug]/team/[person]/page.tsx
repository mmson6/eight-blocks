import { getTeam } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ShopPage } from "../../../../../src/frames/shop";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { only, workFor } from "../../../../../src/server/work";
import { PersonPage } from "../../../../../src/team/person-page";

export const metadata: Metadata = { title: "One person on the team" };

/** Web 9.7. Somebody's own line is not here: nobody shuts themselves out by accident. */
export default async function Page({
  params,
}: {
  readonly params: Promise<{ slug: string; person: string }>;
}) {
  const { slug, person } = await params;
  const here = `team/${person}`;
  const work = await workFor(slug, here);
  only(work.role === "owner");
  const team = await askForPage(getTeam, { params: { shop: slug } }, paths.shop(slug, here));
  const them = team.people.find((p) => p.id === decodeURIComponent(person));
  if (!them || them.me) notFound();
  const since = w.monthName(them.since, work.today);
  return (
    <ShopPage
      work={work}
      on="Team"
      back="team"
      title={them.name || them.email}
      sub={them.name ? `${them.email}, since ${since}` : `Since ${since}`}
    >
      <PersonPage shop={slug} person={them} />
    </ShopPage>
  );
}
