import { type Home, home } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Loaded, Waiting } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Round } from "@eightblocks/phone/kit/round";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { Section, Strip } from "@eightblocks/phone/kit/section";
import { useMe } from "@eightblocks/phone/me/me";
import { useKept } from "@eightblocks/phone/platform/kept-value";
import * as w from "@eightblocks/words";
import { Redirect } from "expo-router";
import { useEffect } from "react";
import { BagSign, YouSign } from "../kit/tops";
import { FromUs } from "../me/from-us";
import { largeOrder } from "../me/live";
import { useNewNotices } from "../me/new-notices";
import { useArea, useHere } from "../me/visitor";
import { paths } from "../paths";
import { OnYourShelf } from "../shelf/shelf-cards";
import { useShelf } from "../shelf/use-shelf";
import type { Shelf } from "../shelf/words";
import { OneCoffee } from "../shop/coffee-grid";
import { NextRoasts } from "../shop/next-roasts";
import { chooseHero, type Hero } from "./choose";
import { BestHero, FirstHero, LowHero, OrderHero, QuietCard, WhileThere } from "./heroes";

/** The first tab (App 2.1 to 2.6): one thing that matters now, then the next roasts and what is at home. */
export function TodayScreen() {
  const [welcomed] = useKept("welcomed", false);
  if (!welcomed) return <Redirect href={paths.welcome} />;
  return <Today />;
}

function Today() {
  const me = useMe();
  const here = useHere();
  const [area] = useArea();
  const page = useAsk(
    home,
    { query: here ? { market: here.market, near: here.near } : {} },
    { keep: true, when: here !== null },
  );
  const shelf = useShelf();
  // Without an account there is no shelf. With one, the page waits for it, or something else would jump away under the finger.
  const isReady = me === null || (me !== undefined && (shelf.data !== undefined || shelf.isError));
  const data = isReady ? page.data : undefined;
  const hero = data ? chooseHero({ live: data.live, shelf: me ? (shelf.data ?? null) : null }) : null;
  const large = hero?.is === "ready" || hero?.is === "order" ? hero.number : null;
  useEffect(() => {
    largeOrder.set({ number: large });
    return () => largeOrder.set({ number: null });
  }, [large]);
  const place = area?.name ?? data?.place?.name;
  return (
    <Page
      isTab
      leave="none"
      title="Today"
      sub={
        data && hero
          ? hero.is === "first"
            ? place
              ? `Near ${place}`
              : data.market.city
            : w.longDay(data.market.today)
          : undefined
      }
      right={
        <>
          {me ? <NoticesSign /> : null}
          <BagSign />
          <YouSign />
        </>
      }
      onRefresh={() => Promise.all([page.refetch(), ...(me ? [shelf.refetch()] : [])])}
    >
      <FromUs />
      {isReady || page.isError ? (
        <Loaded of={page}>
          {(d) =>
            hero ? <Everything data={d} hero={hero} shelf={me ? (shelf.data ?? null) : null} /> : null
          }
        </Loaded>
      ) : (
        <Waiting />
      )}
    </Page>
  );
}

/** A dot on it: something came since they looked last. */
function NoticesSign() {
  const isNew = useNewNotices() > 0;
  return <Round icon="bell" label={isNew ? "Notices, new ones" : "Notices"} to={paths.notices} dot={isNew} />;
}

function Everything({
  data,
  hero,
  shelf,
}: {
  readonly data: Home;
  readonly hero: Hero;
  readonly shelf: Shelf | null;
}) {
  const { today } = data.market;
  const roasts = <NextRoasts data={data} sub="The three closest roasters" />;
  const home = shelf ? <OnYourShelf bags={shelf.bags} today={shelf.today} /> : null;
  switch (hero.is) {
    case "ready":
      return (
        <>
          <OrderHero number={hero.number} />
          <WhileThere number={hero.number} today={today} />
          {home}
          {roasts}
        </>
      );
    case "low":
      return (
        <>
          <LowHero next={hero.next} bag={hero.bag} today={shelf?.today ?? today} />
          {roasts}
          {home}
        </>
      );
    case "order":
      return (
        <>
          <OrderHero number={hero.number} />
          {roasts}
          {home}
        </>
      );
    case "best":
      return (
        <>
          {shelf ? <BestHero bag={hero.bag} shelf={shelf} /> : null}
          {home}
          {roasts}
        </>
      );
    case "quiet":
      return (
        <>
          <QuietCard next={hero.next} bags={hero.bags} today={shelf?.today ?? today} />
          {home}
          <NewFromTheirs data={data} />
          {roasts}
        </>
      );
    default:
      return (
        <>
          <FirstHero data={data} />
          {roasts}
          <Section title="Already have coffee at home?">
            <Rows>
              <Row
                icon="camera"
                title="Scan a bag"
                sub="See how fresh it is and how to brew it"
                to={shelf ? paths.scan : paths.signin("/scan")}
              />
            </Rows>
          </Section>
        </>
      );
  }
}

function NewFromTheirs({ data }: { readonly data: Home }) {
  if (data.newFromTheirs.length === 0) return null;
  return (
    <Section title="New from your roasters">
      <Strip>
        {data.newFromTheirs.map((c) => (
          <OneCoffee key={c.id} coffee={c} today={data.market.today} width={166} />
        ))}
      </Strip>
    </Section>
  );
}
