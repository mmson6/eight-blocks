import type { App } from "@eightblocks/backend";
import {
  done,
  getNews,
  getScorecard,
  listCustomers,
  sendNews,
  takeCustomers,
  takeNewsBack,
  testNews,
} from "@eightblocks/contracts";
import { COUNTS_FROM, GOALS, Refused } from "@eightblocks/core";
import type { Open } from "../open";
import { isoOrNull, photoOf } from "../views";
import { atWork } from "./work";

/** Who buys at a shop, a few words to its followers, and its scorecard (Web 13.1 to 13.3). */
export function customerRoutes(open: Open, app: App) {
  const { customers } = app.pages;

  open(listCustomers, async (call) => customers.list(atWork(call).at, call.query));
  open(takeCustomers, async (call) => ({ customers: await customers.yours(atWork(call).at) }));

  open(getNews, async (call) => {
    const { shop, today, readers, coffees, goesOutOn, mayWriteAt, news } = await app.shopWords.page(
      atWork(call).at.shopId,
    );
    return {
      today,
      timeZone: shop.timeZone,
      readers,
      coffees: coffees.map((c) => ({ id: c.id, name: c.name, photo: photoOf(app, c) })),
      goesOutOn,
      mayWriteAt: isoOrNull(mayWriteAt),
      news: news.map((n) => ({
        id: n.id,
        about: n.about,
        coffee: coffees.find((c) => c.id === n.coffeeId)?.name ?? null,
        body: n.body,
        goesOutOn: n.goesOutOn,
        waits: n.wentOutAt === null,
        people: n.people,
      })),
    };
  });
  open(sendNews, async (call) => {
    await app.shopWords.write(atWork(call).member, call.body);
    return done;
  });
  open(testNews, async (call) => {
    if (!call.me) throw new Refused("sign_in");
    await app.shopWords.test(atWork(call).member, call.body, call.me.email);
    return done;
  });
  open(takeNewsBack, async (call) => {
    await app.shopWords.takeBack(atWork(call).at.shopId, call.params.id);
    return done;
  });

  open(getScorecard, async (call) => {
    const { at } = atWork(call);
    const { score, ...card } = await app.standings.scorecard(at.shopId);
    const { on_time, cancelled, mistakes, answers } = score.goals;
    return {
      today: card.today,
      from: card.from,
      until: card.until,
      orders: score.orders,
      countsFrom: COUNTS_FROM,
      counts: score.counts,
      standing: card.standing,
      stands: card.stands,
      isEarly: card.isEarly,
      onTime: {
        goal: GOALS.on_time.atLeast,
        share: on_time.bps,
        met: on_time.met,
        late: [...score.late],
      },
      cancelled: {
        goal: GOALS.cancelled.atMost,
        share: cancelled.bps,
        met: cancelled.met,
        orders: [...score.cancelled],
      },
      mistakes: {
        goal: GOALS.mistakes.atMost,
        share: mistakes.bps,
        met: mistakes.met,
        what: score.mistakes.map((m) => ({ order: m.number, kind: m.kind })),
      },
      answers: {
        goal: GOALS.answers.atLeast,
        share: answers.bps,
        met: answers.met,
        asked: answers.of,
        withinHours: card.withinHours,
        minutes: score.answerMinutes,
      },
    };
  });
}
