import { howItWorks } from "@eightblocks/contracts";
import {
  ButtonLink,
  Facts,
  Figure,
  Muted,
  P,
  PageTitle,
  Section,
  SmallTitle,
  Stack,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { SitePage } from "../../src/frames/site";
import { paths } from "../../src/paths";
import { ask } from "../../src/server/api";
import { visitor } from "../../src/server/visitor";

export const metadata: Metadata = {
  title: "How it works",
  description: "You order before a roast, they roast, you pick it up or it ships. With a date on every step.",
};

/** One real bag that can be ordered now, step by step (Web 11.1). */
export default async function HowItWorksPage() {
  const { market } = await visitor();
  const how = await ask(howItWorks, { query: { market: market.slug } });
  const bag = how.example;
  const at = (moment: string) =>
    bag
      ? {
          day: w.day(w.dayAt(moment, bag.timeZone), how.market.today),
          hour: w.time(moment, bag.timeZone),
        }
      : null;
  const order = bag && at(bag.orderBy);
  const pickup = bag && at(bag.pickupFrom);
  const steps = [
    {
      day: order?.day ?? "Before a roast",
      hour: order?.hour,
      title: "You order",
      text: "Any time before the order-by time. Pay by card, Apple Pay, or Google Pay.",
    },
    {
      day: bag ? w.day(bag.roastOn, how.market.today) : "On the roast day",
      hour: null,
      title: "They roast",
      text: "Your bag is roasted with the rest of the day’s orders. You get an email.",
    },
    {
      day: pickup?.day ?? "Right after",
      hour: pickup?.hour,
      title: !bag || bag.pickup ? "You pick it up" : "It ships",
      text:
        !bag || (bag.pickup && bag.ships)
          ? "Say your name at the counter. Or it ships within one working day."
          : bag.pickup
            ? "Say your name at the counter."
            : "It leaves the roaster within one working day.",
    },
    {
      day: bag?.best ? `${w.monthDay(bag.best.from)} to ${w.monthDay(bag.best.until)}` : "In the weeks after",
      hour: null,
      title: "It tastes best",
      text: "Coffee settles for about a week after roasting, then keeps for a few more.",
    },
  ];
  return (
    <SitePage on="How it works">
      <Stack gap={[32, 56]}>
        <Stack gap={10}>
          <PageTitle>From the roaster to you, with a date on every step</PageTitle>
          <P size={17}>
            {bag
              ? `Here is one bag of ${bag.name} from ${bag.shop.name}.`
              : "Every bag here is roasted on a day that stands on its page."}
          </P>
        </Stack>
        <ol className="how">
          {steps.map((s) => (
            <li key={s.title}>
              <div>
                <Figure size={[20, 26]}>{s.day}</Figure>
                {s.hour ? <Muted as="p">{s.hour}</Muted> : null}
              </div>
              <Stack gap={4}>
                <SmallTitle as="h2">{s.title}</SmallTitle>
                <P>{s.text}</P>
              </Stack>
            </li>
          ))}
        </ol>
        <div className="how__ready">
          <Stack gap={8}>
            <Title>Do not want to wait?</Title>
            <P>
              Some bags are already roasted. They say “Ready” with the date, and you can pick them up today.
            </P>
          </Stack>
          <ButtonLink look="second" full="phone" to={paths.coffees(market.slug, { when: "ready" })}>
            See what is ready now
          </ButtonLink>
        </div>
        <Section title="Good to know">
          <Facts
            sentences
            rows={[
              ["Several roasters", "One bag, one payment. Each roaster gets its own pickup or shipping."],
              ["Price", "What the roaster charges. No service fee from us."],
              ["Shipping", `The carrier’s rate, per roaster. ${w.shipsOnlyTo(how.shipsTo)}`],
              [
                "What stands first",
                "What is ready, then the next roast, then the closest roaster. Nobody can pay for a better place.",
              ],
              how.firstOrderCents !== null && [
                "First order",
                `${w.usd(how.firstOrderCents)} off at every roaster you try for the first time.`,
              ],
            ]}
          />
        </Section>
      </Stack>
    </SitePage>
  );
}
