import { getSetup } from "@eightblocks/contracts";
import { isNotOpenYet } from "@eightblocks/core/live";
import { ButtonLink, Icon, Note, P, SmallTitle, Stack, Timeline } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SetupPage } from "../../../../../src/frames/setup";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { only, type ShopParams, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "We look once, then you are open" };

/** Web 6.21 */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "open/wait");
  only(work.can.manager);
  if (!isNotOpenYet(work.state)) redirect(paths.shop(slug));
  const s = await askForPage(getSetup, { params: { shop: slug } }, paths.shop(slug, "open/wait"));
  const { opening: o } = s;
  if (!o) redirect(paths.shop(slug, "open"));
  const { today, timeZone } = work;

  if (o.answer === "change") {
    return (
      <SetupPage work={work} title="Something has to change first" sub="Then you choose the day again.">
        <Note kind="bad" live={false} title="What we found">
          <span>{o.whatToChange ? inWords(o.whatToChange) : "We wrote it to you by email."}</span>
        </Note>
        <div className="row row--wrap" style={{ gap: 10 }}>
          <ButtonLink full="phone" to={paths.shop(slug, "open/check")}>
            Choose a day again
          </ButtonLink>
          <ButtonLink look="second" full="phone" to={paths.shop(slug, "open")}>
            See all steps
          </ButtonLink>
        </div>
      </SetupPage>
    );
  }

  const looked = o.answer === "yes";
  const sentOn = w.dayAt(o.sentAt, timeZone);
  const people =
    s.asked === 0
      ? ""
      : `. ${w.sentence(w.numberWord(s.asked))} ${s.asked === 1 ? "person gets" : "people get"} an email`;
  return (
    <SetupPage work={work} title={`You open on ${w.longDay(o.on).replace(/, (\w{3})\w* /, ", $1 ")}`}>
      <P>
        {looked
          ? "We looked at everything, and it is right."
          : `We look at everything once, so your first customer sees no typing error. If something needs a change, we write to you by ${w.weekdayName(w.dayAt(o.lookedBy, timeZone))} at ${w.time(o.lookedBy, timeZone)}.`}
      </P>
      <Timeline
        across
        steps={[
          {
            name: "You sent it to us",
            detail: `${w.sentence(w.when(sentOn, today))}, ${w.time(o.sentAt, timeZone)}`,
            state: "done",
          },
          {
            name: "We look at your page, license, and coffees",
            detail: looked ? "Done" : `By ${w.dayAndTime(o.lookedBy, timeZone, today)}`,
            state: looked ? "done" : "next",
          },
          {
            name: "You are open",
            detail: `${w.day(o.on, today)}, 8:00 am${people}`,
            state: looked ? "next" : "later",
          },
          ...(s.firstRoast
            ? [
                {
                  name: "Your first roast here",
                  detail: w.day(s.firstRoast.on, today),
                  state: "later" as const,
                },
              ]
            : []),
        ]}
      />
      <Stack gap={10}>
        <SmallTitle as="h2">In the meantime</SmallTitle>
        <ul className="checklist">
          {meantime(s.bank.days).map(([name, sub, to]) => (
            <li key={name}>
              <Link href={paths.shop(slug, to)}>
                <span className="grow stack">
                  <strong>{name}</strong>
                  <span className="t t--muted">{sub}</span>
                </span>
                <Icon name="next" size={18} />
              </Link>
            </li>
          ))}
        </ul>
      </Stack>
    </SetupPage>
  );
}

/** `bankDays`: so long after the first order it can wait. */
const meantime = (bankDays: number) => [
  ["Print the counter card", "The people you know order through it at 0%", "links"],
  ["Put in what your beans cost", "And know what each bag leaves you", "review/start"],
  [
    "Connect your bank",
    `Or do it later, there ${bankDays === 7 ? "is" : "are"} ${w.span(bankDays)} after the first order`,
    "open/bank",
  ],
  ["Look at your steps again", "You can still change everything", "open"],
];

/** The morning job names what is missing with one word each. One of us writes a sentence. */
const WORDS: Readonly<Record<string, string>> = {
  license: "Your food license is missing, or it ends before that day.",
  tax_account: "Your account at the tax office is missing.",
  tax_rate: "We are still looking up the sales tax of your town. Nothing is left for you to do.",
  phone: "Customers need a phone number for your shop.",
  agreement: "Nobody has signed the agreement yet.",
  coffee: "No coffee is on sale.",
  pickup_or_shipping: "Choose pickup, shipping, or both.",
  our_look: "We have not finished looking. Nothing is left for you to do.",
};
function inWords(text: string): string {
  const parts = text.split(",");
  return parts.every((p) => p in WORDS) ? parts.map((p) => WORDS[p]).join(" ") : text;
}
