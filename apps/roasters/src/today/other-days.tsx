import { type AnswerOf, getSetup, placeTestOrder, resumeShop, type Work } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import * as w from "@eightblocks/words";
import type { ComponentType } from "react";
import { View } from "react-native";
import { PartsBar, Tick, Tile } from "../kit/parts";
import { paths } from "../paths";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";
import { type Big, useAmber } from "./big";
import type { DayRow } from "./matters";

// The days on which the first page is about something else: the shop is not open yet, nobody has ordered so far, or no new orders come in.

/** Why no new orders come in, and the one button that ends it. null: they do. */
export type Held =
  | "paused"
  | "license_ran_out"
  | "agreement_missing"
  | "details_unconfirmed"
  | "bank_missing"
  | "us"
  | "leaving";
export const heldOf = (work: Work): Held | null =>
  work.takesOrders || work.status === "page_only" || work.status === "onboarding"
    ? null
    : work.leaving?.isOver
      ? "leaving"
      : (work.heldBecause ?? "paused");

interface Words {
  readonly sign: string;
  readonly title: string;
  readonly sub: string;
  readonly button?: string;
  /** Of the shop, on the website. */
  readonly page?: string;
  readonly help?: true;
}
function wordsOf(held: Held, work: Work): Words {
  switch (held) {
    case "license_ran_out":
      return {
        sign: "No new orders",
        title: "Your food license ran out.",
        sub: "Send us a photo of the new one, or the receipt for its renewal. Orders open again the same day.",
        button: "Send the license",
        page: "/open/business",
      };
    case "agreement_missing":
      return {
        sign: "No new orders",
        title: "The new agreement is not signed.",
        sub: "It counts from today. Read it and sign, and orders open again at once.",
        button: "Read the agreement",
        page: "/open/agreement",
      };
    case "details_unconfirmed":
      return {
        sign: "No new orders",
        title: "Is everything still right?",
        sub: "Once a year we ask whether your name, address, bank and license are still right. One tap, and orders open again.",
        button: "Look at them",
        page: "/check",
      };
    case "bank_missing":
      return {
        sign: "No new orders",
        title: "Your money needs a bank account.",
        sub: "It waits, and there is none to send it to. Connect one, and orders open again.",
        button: "Connect a bank",
        page: "/open/bank",
      };
    case "us":
      return {
        sign: "No new orders",
        title: "We stopped new orders.",
        sub: work.heldNote ? `“${work.heldNote}”` : "Our email says why, and what has to happen first.",
        button: "Write to us",
        help: true,
      };
    case "leaving":
      return {
        sign: work.status === "offboarded" ? "This shop is closed here" : "New orders have ended",
        title: work.status === "offboarded" ? "Everything is paid." : "What is paid goes on.",
        sub:
          work.status === "offboarded"
            ? "Your numbers, statements and files stay open to you."
            : `${w.day(work.leaving?.lastOrderOn ?? work.today, work.today)} was the last day. Then your last money comes.`,
        button: work.status === "offboarded" ? "Your numbers and files" : "What comes next",
        page: work.status === "offboarded" ? "/review/sources" : "/leave",
      };
    case "paused":
      return {
        sign: "New orders are paused",
        title: work.pausedUntil ? `Until ${w.longDay(work.pausedUntil)}.` : "Until you take orders again.",
        sub: `${work.pauseNote ? `${w.withDot(`Customers read: “${work.pauseNote}”`)} ` : ""}Your page stays${work.pausedUntil ? ", and says when you are back" : ""}. People who asked get an email then.`,
      };
  }
}

type Setup = AnswerOf<typeof getSetup>;
/** They have sent the new license already: since when we have it, and what we say about it (rule 68). null: there is nothing to say yet. */
export function licenseWords(papers: Setup["papers"], work: Pick<Work, "today">): Partial<Words> | null {
  const [paper] = [...papers].sort((a, b) => (a.sentOn < b.sentOn ? 1 : a.sentOn > b.sentOn ? -1 : 0));
  if (paper?.status === "pending")
    return {
      title: "We have your new license.",
      sub: `You sent it ${w.when(paper.sentOn, work.today)}. We look at it within one working day, and then orders open again.`,
      button: "Look at it",
    };
  if (paper?.status === "rejected")
    return {
      title: "We could not use the license.",
      sub: `${paper.note ? `“${paper.note}” ` : ""}Send it once more, and orders open again the same day.`,
      button: "Send it once more",
    };
  return null;
}

/** Who can end it. A manager cannot end that a shop leaves us, and staff can end none of it. */
const mayEnd = (held: Held, role: Work["role"]): boolean =>
  role === "owner" || (role === "manager" && held !== "leaving");

/** The same as one line, where somebody at the counter is more urgent. */
export function heldRow(held: Held, work: Work): DayRow {
  const { sign, title, page, help } = wordsOf(held, work);
  const to = page ? paths.web(page) : help ? paths.writeToUs : paths.shopAt("pause");
  return {
    key: "held",
    icon: "warning",
    shade: "amber",
    title: sign,
    sub: title,
    ...(mayEnd(held, work.role) ? { to } : {}),
  };
}

/** Orders wait, and what is paid goes on (2.5, 2.10). Staff reads why, and has no button. */
export function HeldShown({ held, of: Of }: { readonly held: Held; readonly of: ComponentType<Big> }) {
  const { shop, work, leads } = useShop();
  const amber = useAmber();
  const { busy, wrong, run } = usePress();
  const papers = useAsk(
    getSetup,
    { params: { shop } },
    { fresh: 60, when: leads && held === "license_ran_out" },
  ).data?.papers;
  const { sign, title, sub, button, page, help } = {
    ...wordsOf(held, work),
    ...(papers ? licenseWords(papers, work) : null),
  };
  const again = () =>
    run(async () => {
      await ask(resumeShop, { params: { shop } });
      await renewWork();
    });
  return (
    <Of
      field={amber}
      sign={{ icon: held === "paused" ? "pause" : "warning", says: sign }}
      title={title}
      sub={sub}
      buttons={
        !mayEnd(held, work.role) ? null : page || help ? (
          <Button large to={page ? paths.web(page) : paths.writeToUs}>
            {button ?? "Open it"}
          </Button>
        ) : (
          <>
            <Wrong>{wrong}</Wrong>
            <Button large busy={busy} onPress={again}>
              Take orders again
            </Button>
            <Button kind="soft" to={paths.shopAt("pause")}>
              Change the day
            </Button>
          </>
        )
      }
    />
  );
}

/** Nobody has ordered so far (2.6): a test order shows both sides once. */
export function TryItOnce({ testOrder }: { readonly testOrder: string | null }) {
  const { shop } = useShop();
  const go = useGo();
  const { busy, wrong, run } = usePress();
  const place = () =>
    run(async () => {
      const { number } = await ask(placeTestOrder, { params: { shop } });
      await renewWork();
      go(paths.order(number));
    });
  return (
    <Card p={22} gap={6}>
      <T k="h2">Try it once</T>
      <T k="body" tone="soft">
        One order that costs nothing and does not count. You see both sides: what you tap here, and what the
        customer sees.
      </T>
      <Box pt={10} gap={8}>
        <Wrong>{wrong}</Wrong>
        {testOrder ? (
          <Button to={paths.order(testOrder)}>Open your test order</Button>
        ) : (
          <Button busy={busy} onPress={place}>
            Place a test order
          </Button>
        )}
      </Box>
    </Card>
  );
}
export function FirstRows() {
  const { shop, work, leads, role } = useShop();
  return (
    <Rows inset={62}>
      <Row
        strong
        title="Show my code"
        sub="No fee for your own customers"
        to={paths.shopAt("qr")}
        picture={<Tile icon="qr" />}
      />
      <Row
        strong
        title="See your page"
        sub="As customers see it"
        to={paths.ours(`/${work.market.slug}/roasters/${shop}`)}
        picture={<Tile icon="store" />}
      />
      {role === "owner" ? (
        <Row
          strong
          title="Invite your team"
          sub="On their own phone, if they like"
          to={paths.shopAt("team")}
          picture={<Tile icon="people" />}
        />
      ) : null}
      {leads ? (
        <Row
          strong
          title="Add a tablet for the shop"
          sub="For the counter, the roaster or the packing table"
          to={paths.addTablet}
          picture={<Tile icon="tablet" />}
        />
      ) : null}
    </Rows>
  );
}

/** The seven steps before a shop opens (2.11). Each is a page of the website, in here. */
export function useSetup() {
  const { shop, leads } = useShop();
  const setup = useAsk(getSetup, { params: { shop } }, { keep: true, fresh: 10, when: leads });
  const s = setup.data;
  const days = (s?.roastDays ?? []).map((d) => `${w.weekdayLong(d.weekday)}s`);
  const steps = s
    ? [
        {
          key: "business",
          title: "Your business and its license",
          sub: "Its name, address, tax account and food license",
          done: s.papers.length > 0 && (s.business.taxAccount !== null || !s.business.needsTaxAccount),
          page: "/open/business",
        },
        {
          key: "coffees",
          title: s.coffees.onSale > 0 ? w.count(s.coffees.onSale, "coffee") : "Your coffees",
          sub: "One is enough to open",
          done: s.coffees.onSale > 0,
          page: "/coffees",
        },
        {
          key: "days",
          title: days.length > 0 ? `Roast days: ${w.list(days)}` : "Your roast days",
          sub: "And until when people order for each of them",
          done: days.length > 0,
          page: "/days",
        },
        {
          key: "place",
          title: "Pickup and shipping",
          sub: "When you are open, and whether you send boxes",
          done: s.place.ships || (s.place.pickup && s.place.hours),
          page: "/pickup",
        },
        {
          key: "page",
          title: "Your page",
          sub: "Photos, and a few words about you",
          done: s.page.photos > 0 && s.page.story,
          page: "/page",
        },
        {
          key: "bank",
          title: "The bank account",
          sub: "About 10 minutes, in Stripe’s own form",
          done: s.bank.ready,
          page: "/open/bank",
        },
        {
          key: "agreement",
          title: "Read and sign the agreement",
          sub: "It says what an order costs you",
          done: s.agreement !== null,
          page: "/open/agreement",
        },
      ]
    : [];
  return { setup, steps, left: steps.filter((x) => !x.done).length };
}

/** What we say about a shop that wants to open: since when it is with us, until when we answer, or what has to change first (rule 68). */
export function ourLook(
  s: Pick<Setup, "opening">,
  left: number,
  work: Pick<Work, "today" | "timeZone">,
): { readonly title: string; readonly says: string; readonly button?: readonly [string, string] } | null {
  const o = s.opening;
  if (o?.answer === "change")
    return {
      title: "Something has to change first.",
      says: o.whatToChange ? `“${o.whatToChange}”` : "We wrote it to you by email.",
      button: ["Choose a day again", "/open/check"],
    };
  if (o?.answer === "yes")
    return { title: `You open on ${w.longDay(o.on)}.`, says: "We looked at everything, and it is right." };
  if (o)
    return {
      title: `You open on ${w.longDay(o.on)}.`,
      says: `You sent it to us ${w.when(w.dayAt(o.sentAt, work.timeZone), work.today)} at ${w.time(o.sentAt, work.timeZone)}. We look at everything once, until ${w.dayAndTime(o.lookedBy, work.timeZone, work.today)}. If something has to change, it stands here.`,
    };
  if (left === 0)
    return {
      title: "Everything is there.",
      says: "Choose your first day. Then we look at everything once, within one working day.",
      button: ["Choose the day", "/open/check"],
    };
  return null;
}

/** The words at the top until a shop opens, and what is still missing. */
export function SetupWords({
  setup,
  left,
  all,
}: {
  readonly setup: Setup | undefined;
  readonly left: number;
  readonly all: number;
}) {
  const { c } = useLook();
  const { leads, work } = useShop();
  if (!leads)
    return (
      <T k="body" tone="soft">
        The owner or a manager does the last steps. Then your work begins here.
      </T>
    );
  if (!setup) return null;
  const ours = ourLook(setup, left, work);
  if (ours)
    return (
      <Box gap={14}>
        <T k="body" tone="soft">
          {ours.says}
        </T>
        {ours.button ? (
          <Button large to={paths.web(ours.button[1])}>
            {ours.button[0]}
          </Button>
        ) : null}
      </Box>
    );
  return (
    <Box gap={12}>
      <T k="body" tone="soft">
        Seven steps, in any order. Each opens here in the app, and you can stop at any time.
      </T>
      <PartsBar
        h={18}
        parts={[
          { key: "done", part: all - left, color: c.blue },
          { key: "left", part: left, color: c.fill },
        ]}
      />
      <T k="small" tone="soft">
        Then we look at it once, within one working day.
      </T>
    </Box>
  );
}
/** `setup`: only whoever leads the shop gets one. */
export const setupTitle = (
  setup: Setup | undefined,
  left: number,
  work: Pick<Work, "today" | "timeZone">,
): string =>
  !setup
    ? "Until you open"
    : (ourLook(setup, left, work)?.title ??
      `${w.sentence(w.numberWord(left))} ${left === 1 ? "thing" : "things"} until you open.`);
export function SetupRows() {
  const { leads } = useShop();
  const { setup, steps } = useSetup();
  if (!leads) return null;
  const line = (s: (typeof steps)[number]) => (
    <Row
      key={s.key}
      strong={!s.done}
      title={s.title}
      sub={s.done ? undefined : s.sub}
      to={paths.web(s.page)}
      picture={
        <View role="img" aria-label={s.done ? "Done:" : "Still to do:"}>
          <Tick on={s.done} size={34} />
        </View>
      }
    />
  );
  const [open, done] = [steps.filter((s) => !s.done), steps.filter((s) => s.done)];
  return (
    <Loaded of={setup}>
      {() => (
        <Box gap={16}>
          {open.length > 0 ? <Rows inset={62}>{open.map(line)}</Rows> : null}
          {done.length > 0 ? <Rows inset={62}>{done.map(line)}</Rows> : null}
        </Box>
      )}
    </Loaded>
  );
}
