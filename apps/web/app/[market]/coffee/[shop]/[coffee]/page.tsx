import { type CoffeePage, getCoffee } from "@eightblocks/contracts";
import {
  ButtonLink,
  Facts,
  Muted,
  Note,
  P,
  Section,
  Stack,
  Text,
  TextLink,
  ToolTitle,
  Wrap,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { cache } from "react";
import { SitePage } from "../../../../../src/frames/site";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { type Words, word } from "../../../../../src/server/order";
import { visitor } from "../../../../../src/server/visitor";
import { BuyBox } from "../../../../../src/shop/buy-box";
import { Cards } from "../../../../../src/shop/cards";
import { coffeeSays, coffeeTitle } from "../../../../../src/shop/found";
import { CoffeePhoto } from "../../../../../src/shop/picture";
import { Seller } from "../../../../../src/shop/seller";
import { ProductData } from "../../../../../src/shop/structured-data";
import { TellMe } from "../../../../../src/shop/tell-me";
import { Warnings } from "../../../../../src/shop/warnings";

interface Props {
  readonly params: Promise<{ market: string; shop: string; coffee: string }>;
  readonly searchParams: Words;
}

/** "1" to "12", or nothing. */
const small = (text: string | undefined, most: number): number | null => {
  const n = Number(text);
  return Number.isInteger(n) && n > 0 && n <= most ? n : null;
};

const load = cache(async (market: string, shop: string, coffee: string) => {
  const { place } = await visitor();
  return askForPage(
    getCoffee,
    { params: { shop, coffee }, query: { near: place?.slug } },
    paths.coffee(market, shop, coffee),
  );
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await params;
  const c = await load(p.market, p.shop, p.coffee);
  return {
    title: coffeeTitle(c),
    description: coffeeSays(c),
    alternates: { canonical: paths.coffee(c.market.slug, c.shop.slug, c.slug) },
    ...(c.state.is === "gone"
      ? { robots: { index: false } }
      : {
          openGraph: { images: [paths.picture("coffee", [c.market.slug, c.shop.slug, c.slug], c.roast?.on)] },
        }),
  };
}

const METHODS = {
  v60: "Pour-over",
  chemex: "Chemex",
  french_press: "French press",
  aeropress: "AeroPress",
  espresso: "Espresso",
  drip: "Drip machine",
  cold_brew: "Cold brew",
} as const;

/** One coffee (Web 1.13, 1.22, 1.23), or why it cannot be bought and what comes close (11.5). */
export default async function CoffeeSite({ params, searchParams }: Props) {
  const p = await params;
  const usual = {
    bags: small(await word(searchParams, "bags"), 12),
    grams: small(await word(searchParams, "grams"), 5000),
    grind: (await word(searchParams, "grind")) ?? null,
  };
  const c = await load(p.market, p.shop, p.coffee);
  const { me } = await visitor();
  const { today, slug: market } = c.market;
  const short = w.shortShop(c.shop.name);

  return (
    <SitePage on="Coffee" wide>
      {c.warnings.length > 0 ? (
        <Wrap className="before-all">
          <Warnings warnings={c.warnings} today={today} />
        </Wrap>
      ) : null}
      {c.state.is === "for_sale" ? (
        <div className="product">
          <CoffeePhoto photo={c.photos[0] ?? null} name={c.name} className="product__photo" first />
          <BuyBox coffee={c} usual={usual} signedIn={me !== null} />
        </div>
      ) : (
        <CannotBuy coffee={c} why={c.state} email={me?.email ?? null} />
      )}
      <div className="below">
        <Wrap>
          <Stack gap={[56, 112]}>
            {c.state.is === "for_sale" ? <About coffee={c} /> : null}
            {c.more.length > 0 ? (
              <Section
                title={`More from ${short}`}
                more={{ label: `All ${c.coffeesHere}`, to: paths.roaster(market, c.shop.slug) }}
              >
                <Cards coffees={c.more} market={market} today={today} cols={4} slide onMenu />
              </Section>
            ) : null}
            <Seller seller={c.seller} name={c.shop.name} concern={paths.concern(market, c.shop.slug)} />
          </Stack>
        </Wrap>
      </div>
      <ProductData coffee={c} />
    </SitePage>
  );
}

type Brew = CoffeePage["brews"][number];
const inOneLine = (b: Brew): string =>
  `${METHODS[b.method]}: ${b.coffeeGrams} g coffee, ${b.waterGrams} g water${b.waterCelsius ? ` at ${Math.round(b.waterCelsius * 1.8 + 32)}°F` : ""}`;
const Steps = ({ of }: { readonly of: Brew }) =>
  of.steps.length === 0 ? null : (
    <ol className="timed">
      {of.steps.map((s) => (
        <li key={s.at}>
          <span>{w.minutesAndSeconds(s.at)}</span>
          <span>{s.text}</span>
        </li>
      ))}
    </ol>
  );

function About({ coffee: c }: { readonly coffee: CoffeePage }) {
  const short = w.shortShop(c.shop.name);
  const [brew, ...others] = c.brews;
  return (
    <div
      className="grid"
      style={{ "--cols": 1, "--cols-c": brew ? 2 : 1, "--g": "56px", "--g-c": "80px" } as React.CSSProperties}
    >
      <Section title={c.set.length > 0 ? "What is in it" : "About this coffee"}>
        {c.description ? <P size={17}>{c.description}</P> : null}
        {c.set.length > 0 ? (
          <Stack gap={8}>
            {c.set.map((s) => (
              <Text key={s.slug} size={17}>
                {w.weight(s.grams)}{" "}
                <TextLink to={paths.coffee(c.market.slug, c.shop.slug, s.slug)}>{s.name}</TextLink>
              </Text>
            ))}
            <Muted>All from one roast, in one box.</Muted>
          </Stack>
        ) : null}
        <Facts
          rows={[
            c.taste ? ["Taste", w.taste(c.taste)] : null,
            c.roastLevel ? ["Roast", w.sentence(c.roastLevel)] : null,
            c.origin ? ["Origin", c.origin] : null,
            c.producer ? ["Producer", c.producer] : null,
            c.process ? ["Process", c.process] : null,
            c.variety ? ["Variety", c.variety] : null,
            c.grownAt ? ["Grown at", c.grownAt] : null,
            c.decaf ? ["Decaf", "Yes"] : null,
            c.organic ? ["Organic", "Certified"] : null,
            c.ingredients ? ["Ingredients", c.ingredients] : null,
            c.allergens ? ["Allergens", c.allergens] : null,
          ]}
        />
      </Section>
      {brew ? (
        <Section title={`How ${short} brews it`}>
          <Stack gap={22}>
            <img
              src={
                brew.method === "espresso"
                  ? "/pictures/espresso.jpg"
                  : brew.method === "french_press"
                    ? "/pictures/press.jpg"
                    : "/pictures/pour.jpg"
              }
              alt=""
              className="photo brew-photo"
              loading="lazy"
            />
            <Stack gap={6}>
              <Text strong size={18}>
                {inOneLine(brew)}
              </Text>
              <Steps of={brew} />
            </Stack>
            {others.length > 0 ? (
              <div>
                {others.map((b) => (
                  <details key={b.method} className="fold">
                    <summary>{inOneLine(b)}</summary>
                    <Steps of={b} />
                  </details>
                ))}
              </div>
            ) : null}
          </Stack>
        </Section>
      ) : null}
    </div>
  );
}

type NotForSale = Exclude<CoffeePage["state"], { is: "for_sale" }>;
const WHY: w.Says<NotForSale, [shop: string], readonly [title: string, text: string]> = {
  sold_out: (_, shop) => [
    "Sold out, and no roast is planned yet.",
    `We write to you when ${shop} has it again.`,
  ],
  season_over: (_, shop) => [
    "The season is over.",
    `Coffee is a fruit, and this harvest is used up. We write to you when ${shop} has the next one.`,
  ],
  gone: (_, shop) => [
    `${shop} took it off the menu.`,
    "It may come back under another name. Here is what comes closest.",
  ],
  shop_away: ({ backOn }, shop) => [
    backOn ? `${shop} is back on ${w.longDay(backOn)}.` : `${shop} takes a break.`,
    "Until then nobody can order there. We write to you when they are back.",
  ],
};

function CannotBuy({
  coffee: c,
  why,
  email,
}: {
  readonly coffee: CoffeePage;
  readonly why: NotForSale;
  readonly email: string | null;
}) {
  const { today, slug: market } = c.market;
  const [title, text] = w.say(WHY, why, w.shortShop(c.shop.name));
  return (
    <div className="below" style={{ paddingBottom: 0 }}>
      <Wrap>
        <Stack gap={[40, 64]}>
          <div className="row row--top row--wrap" style={{ gap: 40 }}>
            <CoffeePhoto photo={c.photos[0] ?? null} name={c.name} className="cannot__photo" first />
            <Stack gap={18} className="grow" style={{ minWidth: 280, maxWidth: 620 }}>
              <ToolTitle>{c.name}</ToolTitle>
              <Text>
                <TextLink to={paths.roaster(market, c.shop.slug)}>{c.shop.name}</TextLink>
              </Text>
              <Note kind="look" title={title} live={false}>
                {text}
              </Note>
              {why.is === "gone" ? null : why.is === "shop_away" ? (
                <TellMe
                  wish={{ about: "roastery_back", roasteryId: c.shop.id }}
                  button="Tell me when they are back"
                  email={email}
                  to={paths.told(market)}
                />
              ) : (
                <TellMe
                  wish={{ about: "product_back", productId: c.id }}
                  button="Tell me when it is back"
                  email={email}
                  to={paths.told(market)}
                />
              )}
              {c.notes.length > 0 ? <Muted>{w.sentence(c.notes.join(", "))}</Muted> : null}
            </Stack>
          </div>
          {c.similar.length > 0 ? (
            <Section title="Close in taste">
              <Cards coffees={c.similar} market={market} today={today} cols={4} slide />
            </Section>
          ) : (
            <div>
              <ButtonLink to={paths.coffees(market)} look="second">
                See all coffee
              </ButtonLink>
            </div>
          )}
        </Stack>
      </Wrap>
    </div>
  );
}
