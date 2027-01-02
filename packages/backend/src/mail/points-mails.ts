import { makeTx } from "@eightblocks/adapters";
import { paths } from "@eightblocks/contracts/paths";
import { localTime, pointsEndOn, SYSTEM, takesPointsAway, worthOf } from "@eightblocks/core";
import { pointsChange, pointsEnd, pointsStay } from "@eightblocks/emails";
import { notices } from "@eightblocks/words";
import { personOf } from "./account-mails";
import { hadLetter } from "./had-letter";
import type { MailContext, WriteMail } from "./mail-room";

// Emails about points (Web 5.52, and what changes on 10.14).

const txOf = (context: MailContext) => makeTx(context.trx, SYSTEM, context.clock, context.secrets);

/** 5.52. An order in the meantime starts the year again, and then there is nothing to say. */
const pointsEndMail: WriteMail = async (context, { userId, until }) => {
  const person = await personOf(context, userId ?? "");
  if (!person || !until) return [];
  const { points } = txOf(context);
  const [mine] = await points.sleeping(context.now, person.id);
  const policy = await points.policy(context.now);
  if (!mine || pointsEndOn(mine.last, policy).getTime() !== Date.parse(until)) return [];
  const { timezone, slug } = person.market;
  const end = localTime(new Date(until), timezone).day;
  return [
    {
      to: person.email,
      key: `points_end:${person.id}:${end}`,
      stop: { topic: "points" },
      timeZone: timezone,
      app: {
        userId: person.id,
        words: notices.points_end(end, localTime(context.now, timezone).day),
        opens: "/account/points",
        topic: "offers",
      },
      mail: pointsEnd({
        points: mine.points,
        worthCents: worthOf(mine.points, policy),
        until: end,
        coffeeUrl: `${context.config.webUrl}${paths.coffees(slug)}`,
      }),
    },
  ];
};

/** Like every letter about our rules, it cannot be switched off. */
const pointsChangeMail: WriteMail = async (context, { userId, startsOn, announced }) => {
  const person = await personOf(context, userId ?? "");
  if (!person || !startsOn) return [];
  const { points, ourPoints } = txOf(context);
  const have = await points.free(person.id);
  const [now, then] = await ourPoints.versions(context.now);
  // Taken back before this one left, or everything was used in the meantime.
  if (have <= 0 || !now || !then || then.id !== announced || !takesPointsAway(now, then)) return [];
  return [
    {
      to: person.email,
      key: `points_change:${announced}`,
      timeZone: person.market.timezone,
      mail: pointsChange({
        points: have,
        startsOn,
        worth: { nowCents: worthOf(have, now), thenCents: worthOf(have, then) },
        forADollar: { now: now.forADollar, later: then.forADollar },
        months: { now: now.months, later: then.months },
        pointsUrl: `${context.config.webUrl}${paths.points}`,
      }),
    },
  ];
};

const pointsStayMail: WriteMail = async (context, { userId, startsOn, announced }) => {
  const person = await personOf(context, userId ?? "");
  if (!person || !startsOn) return [];
  if (!(await hadLetter(context, `points_change:${announced}`, person.email))) return [];
  return [
    {
      to: person.email,
      key: `points_stay:${announced}`,
      timeZone: person.market.timezone,
      mail: pointsStay({ startsOn, pointsUrl: `${context.config.webUrl}${paths.points}` }),
    },
  ];
};

export const pointsMails = {
  points_end: pointsEndMail,
  points_change: pointsChangeMail,
  points_stay: pointsStayMail,
} satisfies Record<string, WriteMail>;
