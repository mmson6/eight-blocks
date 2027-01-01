import { type AnswerOf, getSetup, type PaperNow } from "@eightblocks/contracts";
import { isNotOpenYet } from "@eightblocks/core/live";
import { ButtonLink, cx, Icon, Inline, Note, State } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SetupPage } from "../../../../src/frames/setup";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { only, type ShopParams, workFor } from "../../../../src/server/work";

export const metadata: Metadata = { title: "Set up your shop" };

type Setup = AnswerOf<typeof getSetup>;
interface Task {
  readonly step: w.SetupStepWord;
  readonly sub: string;
  readonly to: string;
  readonly canWait?: boolean;
}

/** The seven steps, in any order (Web 6.5). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "open");
  only(work.can.manager);
  if (work.weType) redirect(paths.admin(`roasteries/${slug}/prepare`));
  if (!isNotOpenYet(work.state)) redirect(paths.shop(slug));
  const s = await askForPage(getSetup, { params: { shop: slug } }, paths.shop(slug, "open"));
  const tasks = tasksOf(s, work.today).map((t) => ({
    ...t,
    name: w.SETUP_STEPS[t.step].name,
    done: !s.left.includes(t.step),
  }));
  const done = tasks.filter((t) => t.done).length;
  const { opening } = s;
  return (
    <SetupPage
      work={work}
      title={
        done === tasks.length
          ? "Everything is done"
          : done === 0
            ? `${w.sentence(w.numberWord(tasks.length))} steps to your first order`
            : `${w.sentence(w.numberWord(done))} of ${w.numberWord(tasks.length)} done`
      }
      sub="Leave and come back any time. Your page stays as it is until you open for orders."
    >
      {s.typedBy && work.can.owner ? (
        <Note
          live={false}
          title={`${s.typedBy.name} typed most of it for you on ${w.monthDay(s.typedBy.on)}`}
        >
          <span>
            <Inline to={paths.shop(slug, "prepared")}>Look through it on one page, and sign</Inline>
          </span>
        </Note>
      ) : null}
      {opening ? (
        <Note
          kind={opening.answer === "change" ? "bad" : "calm"}
          live={false}
          title={
            opening.answer === "change"
              ? "Something has to change first"
              : `You open on ${w.longDay(opening.on)}`
          }
        >
          <span>
            <Inline to={paths.shop(slug, "open/wait")}>
              {opening.answer === "change" ? "Read what" : "See what happens until then"}
            </Inline>
          </span>
        </Note>
      ) : null}
      <ul className="checklist">
        {tasks.map((t) => (
          <li key={t.name}>
            <Link href={paths.shop(slug, t.to)}>
              <span className={cx("checklist__mark", t.done && "checklist__mark--done")}>
                {t.done ? <Icon name="check" size={18} stroke={2.5} /> : null}
              </span>
              <span className="grow stack">
                <strong>
                  {t.name}
                  <span className="sr-only">{t.done ? ", done" : ", still to do"}</span>
                </strong>
                <span className="t t--muted">{t.sub}</span>
              </span>
              {t.canWait && !t.done ? <State>Can wait</State> : null}
              <Icon name="next" size={18} />
            </Link>
          </li>
        ))}
      </ul>
      {opening && opening.answer !== "change" ? null : (
        <div className="row row--wrap" style={{ gap: 10 }}>
          <ButtonLink full="phone" to={paths.shop(slug, "open/check")}>
            Check and open for orders
          </ButtonLink>
        </div>
      )}
    </SetupPage>
  );
}

const LICENSE: w.Says<PaperNow, [today: string], string> = {
  waits: () => "Your license is with us, we look at it",
  counts: (p, today) => `License checked${p.checkedOn ? ` ${w.day(p.checkedOn, today)}` : ""}`,
  ran_out: (p, today) => `Your food license ended on ${w.day(p.until, today)}`,
  refused: () => "We need another look at your license",
};

function tasksOf(s: Setup, today: string): readonly Task[] {
  const { coffees, place, page, bank } = s;
  const [newest] = s.papers;
  const license = newest?.state.is === "refused" ? newest : s.papers.find((p) => p.state.is !== "refused");
  const ways = [place.pickup && "Pickup at the shop", place.ships && "USPS"].filter((x) => x !== false);
  const closes = s.roastDays[0]?.closes;
  const same = s.roastDays.every(
    (d) => d.closes.daysBefore === closes?.daysBefore && d.closes.at === closes?.at,
  );
  return [
    {
      step: "business",
      sub: license
        ? w.say(LICENSE, license.state, today)
        : "Who you are, your food license, your tax account",
      to: "open/business",
    },
    {
      step: "coffees",
      sub:
        coffees.onSale + coffees.drafts === 0
          ? "Bring them in from your own store, or add the first one"
          : `${coffees.onSale} on sale${coffees.drafts > 0 ? `, ${w.count(coffees.drafts, "draft")}` : ""}`,
      to: "coffees",
    },
    {
      step: "roast_days",
      sub:
        s.roastDays.length === 0
          ? "When you roast, and until when people can order"
          : `${w.list(s.roastDays.map((d) => w.weekdayLong(d.weekday)))}${
              same && closes
                ? `, orders close ${w.clock(closes.at)}${closes.daysBefore === 0 ? "" : closes.daysBefore === 1 ? " the day before" : ` ${closes.daysBefore} days before`}`
                : ""
            }`,
      to: "days",
    },
    {
      step: "ways",
      sub: ways.length > 0 ? w.list(ways) : "Choose pickup, shipping, or both",
      to: "pickup",
    },
    {
      step: "page",
      sub:
        page.photos > 0 && page.story
          ? w.count(page.photos, "photo")
          : "Add a cover photo and two lines about you",
      to: "page",
    },
    {
      step: "agreement",
      sub: s.agreement
        ? `Signed ${w.day(s.agreement.signedOn, today)} by ${s.agreement.by}`
        : "A short version in plain words, and the full text",
      to: "open/agreement",
    },
    {
      step: "bank",
      sub: bank.ready
        ? "Connected"
        : `${w.setupMinutes("bank")}. You can open first. It has to be here ${w.span(bank.days)} after your first order`,
      to: "open/bank",
      canWait: true,
    },
  ];
}
