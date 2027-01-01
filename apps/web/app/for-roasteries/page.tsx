import { type Fees, lookAtFees } from "@eightblocks/contracts";
import { NOTICE_DAYS } from "@eightblocks/core/live";
import {
  ButtonLink,
  ChartBox,
  Columns,
  Facts,
  Figure,
  Lined,
  Muted,
  P,
  PageTitle,
  Panel,
  Row,
  Section,
  SmallTitle,
  Split,
  Stack,
  Table,
  Text,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { SitePage } from "../../src/frames/site";
import { paths } from "../../src/paths";
import { ask } from "../../src/server/api";
import { openCity } from "../../src/server/visitor";

export const metadata: Metadata = {
  title: "For roasteries",
  description:
    "Sell your coffee to people nearby. Your own customers cost you no commission, and every Monday you see what your whole business kept.",
};

/** What an owner wants to know before anything else, with the fees as they are today (Web 6.1). */
export default async function Page() {
  const { market } = await openCity();
  const fees = await ask(lookAtFees, { query: { market: market.slug } });
  return (
    <SitePage>
      <Stack gap={[36, 64]}>
        <Split
          width={460}
          gap={[24, 56]}
          side={
            <img
              src="/pictures/tray.jpg"
              alt="Beans cooling after a roast"
              className="photo for-shops__photo"
              fetchPriority="high"
            />
          }
        >
          <Stack gap={20}>
            <PageTitle>Your regulars cost you nothing. You pay for the people we bring.</PageTitle>
            <P size={[16, 18]}>
              Eight Blocks sells your coffee to people nearby, pays you every Friday, and shows you every
              Monday what your whole business kept. Keep your own store. This is one more place to sell.
            </P>
            <Row gap={10} wrap>
              <ButtonLink to={paths.claim()}>Find my roastery</ButtonLink>
              <ButtonLink look="second" to={paths.calculator}>
                Try your own numbers
              </ButtonLink>
            </Row>
          </Stack>
        </Split>
        <Keep fees={fees} />
        <Monday />
        <RunsItself />
        <Section title="What we ask, and what we promise">
          <Facts
            sentences
            rows={[
              ["License", "You roast in a licensed commercial space"],
              ["Dates", "Every bag carries its roast date, and orders are ready when you said"],
              [
                "Our customers",
                "You do not steer people we brought to another store. Anyone who walks in is yours",
              ],
              [
                "Your place",
                "What is ready stands first, then the next roast, then the closest roaster. Nobody can pay for a better place",
              ],
              ["Leaving", `${NOTICE_DAYS} days’ notice, no fee, and you take your customers’ list with you`],
            ]}
          />
        </Section>
        <Panel>
          <div className="for-shops__last">
            <Stack gap={6}>
              <Title>It takes about 15 minutes</Title>
              <P>Your page may already be here. Find it, check it, and turn on orders when you are ready.</P>
            </Stack>
            <ButtonLink full="phone" to={paths.claim()}>
              Find my roastery
            </ButtonLink>
          </div>
        </Panel>
      </Stack>
    </SitePage>
  );
}

const PRICE_OF_THE_EXAMPLE = 2200;

function Keep({ fees }: { readonly fees: Fees }) {
  const { rates, bag, card, partner } = fees;
  const lines = [
    {
      name: "Your own customer",
      sub: "Came in through your QR code or link",
      kept: bag.ownCents,
      cost:
        rates.ownBps === 0
          ? "You pay only the card fee"
          : `${w.percent(rates.ownBps)} to us, plus the card fee`,
    },
    {
      name: "Someone we brought, buying again",
      sub: "Every order after the first",
      kept: bag.repeatCents,
      cost: `${w.percent(rates.repeatBps)} to us, plus the card fee`,
    },
    {
      name: "Someone we brought, first order",
      sub: "Once per customer",
      kept: bag.firstCents,
      cost: `${w.percent(rates.firstBps)} to us, plus the card fee`,
    },
  ];
  return (
    <Section
      title={`What you keep from a ${w.price(PRICE_OF_THE_EXAMPLE)} bag`}
      sub={`After our commission and the card fee of ${w.percent(card.bps)} + ${card.fixedCents}¢. Shipping and tax carry no commission.`}
      more={{ label: "Try your own numbers", to: paths.calculator }}
    >
      <Stack gap={12}>
        {lines.map((l) => (
          <Lined key={l.name}>
            <div className="keep-line">
              <Stack>
                <Text strong size={[16, 17]}>
                  {l.name}
                </Text>
                <Muted>{l.sub}</Muted>
              </Stack>
              <Muted className="keep-line__cost">{l.cost}</Muted>
              <Figure size={[26, 30]}>{w.usd(l.kept)}</Figure>
            </div>
          </Lined>
        ))}
        {partner ? (
          <Muted as="p">
            The first {w.numberWord(partner.places)} shops here pay {w.percent(partner.firstBps)} instead of{" "}
            {w.percent(rates.firstBps)} for a first order, in their first {w.numberWord(partner.months)}{" "}
            months. {w.sentence(w.numberWord(partner.left))} {partner.left === 1 ? "place is" : "places are"}{" "}
            left.
          </Muted>
        ) : null}
      </Stack>
    </Section>
  );
}

/** Thirteen weeks of a small roastery that does not exist. The page says so. */
const EXAMPLE = [
  ["Jan 11", 68_698],
  ["Jan 18", 54_601],
  ["Jan 25", 70_093],
  ["Feb 1", 80_851],
  ["Feb 8", 83_297],
  ["Feb 15", 101_538],
  ["Feb 22", 82_922],
  ["Mar 1", 93_653],
  ["Mar 8", 100_192],
  ["Mar 15", 88_945],
  ["Mar 22", 72_570],
  ["Mar 29", 104_673],
  ["Apr 5", 100_730],
] as const;

function Monday() {
  const last = EXAMPLE.length - 1;
  const kept = w.dollars((EXAMPLE[last]?.[1] ?? 0) / 100);
  return (
    <Split
      width={460}
      gap={[24, 64]}
      side={
        <Panel>
          <Stack gap={14}>
            <Muted size={14}>An example</Muted>
            <ChartBox
              title={`You kept ${kept} last week`}
              table={
                <Table
                  caption="What was kept in each of 13 weeks"
                  columns={[{ name: "Week of" }, { name: "Kept", right: true }]}
                  rows={EXAMPLE.map(([week, cents]) => ({
                    key: week,
                    cells: [week, w.dollars(cents / 100)],
                  }))}
                />
              }
            >
              <Columns
                label="Example: what was kept in each of 13 weeks"
                height={170}
                unit="dollars"
                steps={2}
                first={404}
                data={EXAMPLE.map(([week, cents], i) => ({
                  name: `Week of ${week}`,
                  text: w.dollars(cents / 100),
                  value: cents,
                  strong: i === last,
                  ...(i % 4 === 0 ? { label: week } : {}),
                }))}
              />
            </ChartBox>
            <Muted size={14}>After everything that belongs to the week. Your own pay comes out of it.</Muted>
          </Stack>
        </Panel>
      }
    >
      <Stack gap={[18, 24]}>
        <Stack gap={6}>
          <Title>Every Monday you know what you kept</Title>
          <P size={[16, 18]}>
            Not only from what you sold here. Your counter, your own website, cafés, and Eight Blocks
            together, after beans, bags, fees, rent, and wages.
          </P>
        </Stack>
        <Facts
          rows={[
            ["What each bag leaves", "By coffee, and by the place you sell it"],
            ["Costs", "A photo of the receipt is enough"],
            ["Sales tax", "The sheet is filled in. You file it"],
            ["Your accountant", "Gets one folder in January"],
          ]}
        />
        <Text strong>Free with your page, also if you sell nothing here.</Text>
        <Row>
          <ButtonLink look="second" to={paths.example}>
            See an example
          </ButtonLink>
        </Row>
      </Stack>
    </Split>
  );
}

const RUNS = [
  [
    "The roast plan",
    "Orders close at your cutoff. The plan says how many pounds of each coffee to roast, then what to pack.",
  ],
  ["Pickup and labels", "Customers give their name. For shipping, you print the label from the order."],
  [
    "The books",
    "Every order shows what came in, what went out, and why. The total matches your bank deposit to the cent.",
  ],
  [
    "Your existing store",
    "Paste your Shopify address or upload a product file. Your coffees come in as drafts for you to check.",
  ],
] as const;
const PLAN = [
  ["Ethiopia Guji Hambela", "5.75 lb"],
  ["Rwanda Nyamasheke", "1.50 lb"],
  ["Honduras Marcala", "0.75 lb"],
] as const;

function RunsItself() {
  return (
    <Split
      width={380}
      gap={[24, 64]}
      side={
        <Lined>
          <Stack gap={14}>
            <Muted size={14}>An example of a roast plan</Muted>
            <dl className="plan-example">
              {PLAN.map(([name, pounds]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd className="amount num">{pounds}</dd>
                </div>
              ))}
              <div>
                <dt>Total</dt>
                <dd className="amount num">8.00 lb</dd>
              </div>
            </dl>
          </Stack>
        </Lined>
      }
    >
      <Stack gap={[20, 28]}>
        <Title>What runs itself</Title>
        {RUNS.map(([name, text]) => (
          <Stack key={name} gap={4}>
            <SmallTitle>{name}</SmallTitle>
            <P>{text}</P>
          </Stack>
        ))}
      </Stack>
    </Split>
  );
}
