import type { PageOfShop } from "@eightblocks/contracts";
import {
  ButtonLink,
  Muted,
  P,
  Panel,
  SmallTitle,
  Split,
  Stack,
  Text,
  TextLink,
  Tiles,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../paths";

/** A page that takes no orders, and what it does for its roastery (Web 6.19). Free, for as long as they like. */
export function FreePage({
  shop,
  market,
  page: p,
  today,
  leads,
}: {
  readonly shop: string;
  readonly market: string;
  readonly page: PageOfShop;
  readonly today: string;
  readonly leads: boolean;
}) {
  const month = `In ${w.monthName(p.seen.month, today)}`;
  const lines: readonly (readonly [name: string, value: string, verb: string, to: string])[] = [
    [
      "Hours",
      p.hours.length > 0
        ? w.openingHours(p.hours).join(", ")
        : "Missing. It is the first thing people look for",
      p.hours.length > 0 ? "Edit" : "Add",
      "pickup",
    ],
    [
      "Photos",
      p.photos.length > 0
        ? w.count(p.photos.length, "photo")
        : "None yet. It is the first thing people look at",
      p.photos.length > 0 ? "Edit" : "Add",
      "page",
    ],
    ["Your story", p.story ?? "Two lines are enough", p.story ? "Edit" : "Write", "page"],
    [
      "What your coffee costs",
      p.prices
        ? `${w.price(p.prices.fromCents)} to ${w.price(p.prices.untilCents)} a bag`
        : "People like to know before they walk in",
      p.prices ? "Edit" : "Add",
      "page",
    ],
    [
      "Website and Instagram",
      [p.website?.replace(/^https?:\/\//, "").replace(/\/$/, ""), p.instagram && `@${p.instagram}`]
        .filter(Boolean)
        .join(", ") || "None yet",
      p.website || p.instagram ? "Edit" : "Add",
      "page",
    ],
    [
      "Name, address, phone",
      p.protectedUntil
        ? `Changes wait for our look until ${w.monthDay(p.protectedUntil)}`
        : [p.name, p.phone && w.phoneNumber(p.phone)].filter(Boolean).join(", "),
      "Edit",
      "page",
    ],
  ];
  const asked = p.seen.asked;
  return (
    <Stack gap={[32, 48]}>
      <Tiles
        tiles={[
          { name: "Saw your page", value: p.seen.views, sub: month },
          { name: "Went to your website", value: p.seen.website, sub: "From here" },
          { name: "Asked for directions", value: p.seen.directions, sub: "To the shop" },
          { name: "Want to order here", value: asked, sub: "We tell them when you open" },
        ]}
      />
      <Split
        width={340}
        gap={[32, 56]}
        side={
          leads ? (
            <Stack gap={16}>
              <Panel>
                <Stack gap={10}>
                  <SmallTitle as="h2">Turn on orders</SmallTitle>
                  <Muted as="p">
                    {asked > 0
                      ? `${w.sentence(w.numberWord(asked))} ${asked === 1 ? "person has" : "people have"} asked already. `
                      : ""}
                    You choose the coffees, the roast days, and the prices.
                  </Muted>
                  <ButtonLink full to={paths.shop(shop, "open")}>
                    Take orders too
                  </ButtonLink>
                </Stack>
              </Panel>
              <Panel>
                <Stack gap={10}>
                  <SmallTitle as="h2">Know what you keep</SmallTitle>
                  <Muted as="p">
                    The review, the green order, and the tax sheet work without selling here. Type four
                    numbers on Monday.
                  </Muted>
                  <ButtonLink look="second" full to={paths.shop(shop, "review")}>
                    Try it
                  </ButtonLink>
                </Stack>
              </Panel>
            </Stack>
          ) : null
        }
      >
        <Stack gap={[20, 24]}>
          <div className="row row--between row--wrap" style={{ gap: 12 }}>
            <Title>What people see</Title>
            <ButtonLink look="second" small to={paths.roaster(market, shop)}>
              See it as a customer
            </ButtonLink>
          </div>
          <ul className="rows rows--lined">
            {lines.map(([name, value, verb, to]) => (
              <li key={name}>
                <span className="rows__words">
                  <Text strong>{name}</Text>
                  <Muted className="t--break">{value}</Muted>
                </span>
                {leads ? (
                  <ButtonLink look="second" small to={paths.shop(shop, to)} label={`${verb}: ${name}`}>
                    {verb}
                  </ButtonLink>
                ) : null}
              </li>
            ))}
          </ul>
          {leads ? (
            <P>
              <TextLink to={`${paths.wrong(market, shop)}?remove=yes`}>Remove my page</TextLink>
            </P>
          ) : null}
        </Stack>
      </Split>
    </Stack>
  );
}
