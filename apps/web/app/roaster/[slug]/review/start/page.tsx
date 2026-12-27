import { getStart } from "@eightblocks/contracts";
import {
  ButtonLink,
  Columns,
  Facts,
  Halves,
  Icon,
  Inline,
  Muted,
  Panel,
  Row,
  Stack,
  Text,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import Link from "next/link";
import { ShopPage } from "../../../../../src/frames/shop";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, type ShopParams, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "Start with the numbers" };

/** Not of this shop, and it says so. Thirteen weeks, in cents. */
const EXAMPLE = [710, 680, 750, 730, 790, 840, 800, 880, 860, 910, 940, 970, 1007].map((x) => x * 100);

/** From nothing to the first answer in five minutes (Web 18.1). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "review/start");
  only(leads(work));
  const s = await askForPage(getStart, { params: { shop: slug } }, paths.shop(slug, "review/start"));
  const to = (page: string) => paths.shop(slug, page);
  const steps = [
    {
      name: "What your beans cost",
      text: "Price of a pound, and how much weight the roaster takes. Two minutes.",
      to: "review/start/beans",
      done: s.beans,
    },
    {
      name: "What the shop costs",
      text: "Rent, wages, power. Rough is fine. Two minutes.",
      to: "review/start/shop",
      done: s.shop,
    },
    {
      name: "What you sold last week",
      text: "One number for each place you sell. One minute.",
      to: "review/start/sales",
      done: s.sales,
    },
  ];
  const next = steps.find((x) => !x.done);
  return (
    <ShopPage
      work={work}
      on="Review"
      back={s.done ? "review" : ""}
      title={s.done ? "Your numbers are set up" : "Know what you really keep, in five minutes"}
      sub="For the whole business: counter, own website, wholesale, and Eight Blocks"
    >
      <Stack gap={[36, 60]}>
        <Halves wide={1.15}>
          <Stack gap={22}>
            <ol className="start-steps">
              {steps.map((x, i) => (
                <li key={x.to}>
                  <Link href={to(x.to)}>
                    <span className="start-steps__number" aria-hidden="true">
                      {x.done ? <Icon name="check" size={26} /> : i + 1}
                    </span>
                    <span className="start-steps__words">
                      <strong>
                        {x.name}
                        {x.done ? <span className="sr-only">, done</span> : null}
                      </strong>
                      <small>{x.done ? "Here. Change it whenever something changes." : x.text}</small>
                    </span>
                    <Icon name="next" size={18} />
                  </Link>
                </li>
              ))}
            </ol>
            <Row>
              <ButtonLink full="phone" to={to(next?.to ?? "review")}>
                {next ? (next === steps[0] && !s.started ? "Start" : "Go on") : "See your week"}
              </ButtonLink>
            </Row>
          </Stack>
          <Panel>
            <Stack gap={16}>
              <Muted size={14}>This is what you see at the end</Muted>
              <Text size={[24, 28]} style={{ fontWeight: 500, letterSpacing: "-0.03em", lineHeight: 1.2 }}>
                You kept $1,007 last week
              </Text>
              <Columns
                label="An example: what was kept in each of thirteen weeks"
                unit="dollars"
                height={150}
                steps={2}
                data={EXAMPLE.map((value, i) => ({
                  value,
                  label: "",
                  name: `Week ${i + 1} of the example`,
                  text: w.whole(value),
                  strong: i === EXAMPLE.length - 1,
                }))}
              />
              <Muted size={14}>
                An example. Yours starts with one bar and grows every Monday.{" "}
                <Inline to={paths.example}>See the whole page</Inline>
              </Muted>
            </Stack>
          </Panel>
        </Halves>
        <Stack gap={[8, 12]} as="section">
          <Title>Who can see this</Title>
          <Facts
            rows={[
              ["You and the people you choose", "Everything"],
              ["Your staff", "Nothing, unless you say so"],
              ["Other roasteries", "Nothing, ever"],
              ["We at Eight Blocks", "Only when you ask for help and press “Let them look”"],
              ["Your fees with us", "Never depend on these numbers"],
            ]}
          />
        </Stack>
      </Stack>
    </ShopPage>
  );
}
