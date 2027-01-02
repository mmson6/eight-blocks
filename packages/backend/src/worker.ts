import { inTrace, newTrace } from "@eightblocks/adapters";
import { allOf, saidBy, whatFailed } from "@eightblocks/core";
import type { App } from "./container";
import { silenceIn } from "./watch";

export interface JobSpec {
  readonly name: string;
  /** When it is due again, after it ran at this moment. */
  readonly next: (now: Date) => Date;
  readonly run: (app: App) => Promise<unknown>;
}

export const everyMinutes =
  (minutes: number) =>
  (now: Date): Date =>
    new Date(now.getTime() + minutes * 60_000);

/** Once a day at this hour of UTC. From seven to eleven it is night everywhere in the United States. */
export const dailyAt =
  (hour: number, minute: number) =>
  (now: Date): Date => {
    const at = new Date(now);
    at.setUTCHours(hour, minute, 0, 0);
    return at > now ? at : new Date(at.getTime() + 24 * 3_600_000);
  };

/** What happens without anybody pressing a button (docs/JOBS_AND_MESSAGES.md, part 2). */
export const JOBS: readonly JobSpec[] = [
  {
    name: "close_roasts",
    next: everyMinutes(1),
    // Regular orders are charged when orders close, and they belong on the shop's list of this roast.
    run: (app) => allOf(app.regularTurns.chargeDue, app.closeRoasts),
  },
  // A roast that was moved, one that was called off, and the roasts of the next weeks.
  { name: "regular_orders_plan", next: everyMinutes(10), run: (app) => app.regularTurns.plan() },
  { name: "regular_orders", next: everyMinutes(1), run: (app) => app.regularTurns.tell() },
  // Somebody pressed "Pay", and no answer came. Their page is looking, too (Web 2.12).
  { name: "payments_in_the_air", next: everyMinutes(1), run: (app) => app.followPayments() },
  {
    name: "payments_nobody_finished",
    next: everyMinutes(5),
    run: (app) => allOf(app.closeUnfinished, app.closeUnfinishedPostage, app.wholesaleBills.closeHalfPaid),
  },
  // A new picture of a coffee: the app shows its bag alone (decisions/0030).
  { name: "bags_to_cut_out", next: everyMinutes(1), run: (app) => app.cutOutBags() },
  { name: "did_the_shop_press", next: everyMinutes(10), run: (app) => app.askWhoForgot() },
  // Somebody at the counter whom nobody has answered for twenty minutes.
  { name: "people_at_counters", next: everyMinutes(1), run: (app) => app.endArrivals() },
  // After everything above, so what somebody has just done leaves the phones of the others in the same round.
  { name: "notices_that_are_over", next: everyMinutes(1), run: (app) => app.endNotes() },
  // The door opens or closes, nobody has answered for three minutes, or a bag has its first day.
  { name: "lock_screens", next: everyMinutes(1), run: (app) => app.liveRoom.showWhatTurns() },
  // The hours on a card in a wallet are over, and the next day stands there.
  { name: "cards_in_wallets", next: everyMinutes(10), run: (app) => app.walletRoom.showWhatTurns() },
  { name: "widgets_of_the_teams", next: everyMinutes(1), run: (app) => app.liveRoom.wakeTeams() },
  { name: "tablets_that_are_dark", next: everyMinutes(1), run: (app) => app.watchTablets() },
  { name: "labels_before_the_mail", next: everyMinutes(5), run: (app) => app.remindLabels() },
  { name: "end_of_holds", next: everyMinutes(10), run: (app) => app.endHolds() },
  { name: "open_choices", next: everyMinutes(10), run: (app) => app.closeChoices() },
  { name: "questions_to_shops", next: everyMinutes(10), run: (app) => app.closeShopQuestions() },
  { name: "pickup_reminders", next: everyMinutes(15), run: (app) => app.remindPickups() },
  { name: "stopped_roasts", next: everyMinutes(30), run: (app) => app.followUpStops() },
  // First what did not reach us, then who has waited too long for a box.
  {
    name: "late_boxes",
    next: everyMinutes(60),
    run: (app) => allOf(app.askAboutSilentBoxes, app.askAboutLateBoxes, app.giveBackOldLabels),
  },
  {
    name: "reports_that_wait",
    next: everyMinutes(60),
    run: (app) => allOf(app.closeQuietReports, app.ringLateAnswers),
  },
  // Nobody said where a gift goes: after fourteen days the giver has the money back.
  { name: "gifts_unanswered", next: everyMinutes(10), run: (app) => app.gifts.giveUp() },
  // The next turn of regular orders of businesses, roasts that moved, and questions that nobody answered.
  { name: "business_orders", next: everyMinutes(10), run: (app) => app.wholesaleClock.plan() },
  { name: "business_bills", next: everyMinutes(60), run: (app) => app.wholesaleBills.hourly() },
  // Ten minutes after "Hand over", when nobody can undo it anymore.
  { name: "points_arrive", next: everyMinutes(1), run: (app) => app.pointsJobs.arrive() },
  { name: "points_end", next: dailyAt(16, 10), run: (app) => app.pointsJobs.end() },
  { name: "pauses", next: everyMinutes(10), run: (app) => app.pauses() },
  { name: "test_orders", next: everyMinutes(60), run: (app) => app.tidyTestOrders() },
  // The made-up shop for the people at Apple and Google. After midnight it has the orders of a new day (decisions/0041).
  { name: "shop_for_trying", next: everyMinutes(10), run: (app) => app.sampleShop.keep() },
  {
    name: "tidy_up",
    next: dailyAt(9, 50),
    run: (app) => allOf(app.whatEnded, app.tidyUploads, app.tidyUp),
  },
  // After midnight everywhere here, so yesterday is over.
  { name: "how_shops_stand", next: dailyAt(9, 5), run: (app) => app.standings.nightly() },
  { name: "phones_we_would_forget", next: dailyAt(15, 5), run: (app) => app.warnPhones() },
  { name: "what_a_box_costs", next: dailyAt(8, 10), run: (app) => app.postagePrices.weekly() },
  { name: "what_we_have_to_do", next: dailyAt(14, 20), run: (app) => app.remindUs() },
  { name: "roasts_ahead", next: dailyAt(8, 40), run: (app) => app.openRoastsAhead() },
  { name: "their_own_stores", next: dailyAt(7, 10), run: (app) => app.lookAtStores() },
  // Eight o'clock is another moment in each city.
  { name: "a_word_in_the_morning", next: everyMinutes(10), run: (app) => app.tellPeopleInTheMorning() },
  { name: "news_for_shops", next: everyMinutes(10), run: (app) => app.tellShops() },
  { name: "orders_of_the_day", next: everyMinutes(5), run: (app) => app.tellOrdersOfTheDay() },
  { name: "how_many_looked", next: everyMinutes(30), run: (app) => app.tellListings() },
  // The money of the shops leaves on Wednesday mornings. Asked often, because each shop has its own clock.
  {
    name: "payouts",
    next: everyMinutes(30),
    run: (app) => allOf(app.planPayouts, app.tellLatePayouts),
  },
  { name: "claims", next: everyMinutes(10), run: (app) => app.closeClaims() },
  { name: "calls_to_shops", next: everyMinutes(5), run: (app) => app.ringWhenDue() },
  { name: "shops_that_open", next: everyMinutes(10), run: (app) => app.openShops() },
  { name: "who_may_sell", next: dailyAt(9, 0), run: (app) => app.askWhoMaySell() },
  { name: "is_this_still_right", next: everyMinutes(60), run: (app) => app.askDetails() },
  { name: "shops_that_leave", next: dailyAt(9, 20), run: (app) => app.finishLeaving() },
  // What we typed in after a visit, and nobody has opened in fourteen days.
  { name: "shops_nobody_wanted", next: dailyAt(9, 25), run: (app) => app.preparedShops.endUnwanted() },
  // The owner's numbers. Asked often, because it is Monday, seven o'clock, at a different moment in each time zone.
  { name: "numbers_of_the_week", next: everyMinutes(10), run: (app) => app.numbersJobs.weeks() },
  { name: "numbers_of_the_month", next: everyMinutes(30), run: (app) => app.numbersJobs.months() },
  { name: "numbers_of_the_day", next: everyMinutes(30), run: (app) => app.numbersJobs.days() },
  // Stores, registers and banks that hand in their numbers by themselves.
  { name: "connected_sources", next: everyMinutes(10), run: (app) => app.connections.pullAll() },
  { name: "people_who_left", next: dailyAt(9, 30), run: (app) => app.goodbye.finish() },
  // What all points are worth is a debt of ours. It stands in the books before they are closed.
  { name: "points_in_the_books", next: dailyAt(9, 55), run: (app) => app.pointsJobs.count() },
  // Our books against the list of the payment company. A difference stops the payouts by itself.
  { name: "our_books_and_theirs", next: dailyAt(10, 0), run: (app) => app.closeDays() },
  { name: "news_of_stripe", next: everyMinutes(60), run: (app) => app.askForLostNews() },
  { name: "disputes_at_banks", next: dailyAt(14, 10), run: (app) => app.askAboutDisputes() },
  { name: "files_nobody_opened", next: dailyAt(9, 40), run: (app) => app.numbersJobs.tidy() },
  // The last one, so every other job of this round has had its turn. Who watches this one stands outside: `getWorker`.
  { name: "are_we_well", next: everyMinutes(5), run: (app) => app.watch(JOBS.slice(0, -1)) },
];

export interface Worker {
  /** Sends what is due. Returns how many rows it worked on. */
  sendWhatWaits(): Promise<number>;
  /** Runs the jobs that are due, and returns their names. */
  runJobs(): Promise<string[]>;
}

export interface WorkerLog {
  /** `trace`: the word of the request that it began with (docs/PRINCIPLES.md, part 5). None: nobody asked for it. */
  error(what: string, error: unknown, trace?: string): void;
}

/** `email picked_up`: which of our many emails it is. Everything else in a message is about somebody. */
const placeOf = ({
  kind,
  payload,
}: {
  readonly kind: string;
  readonly payload: Readonly<Record<string, unknown>>;
}) => (kind === "email" ? `email ${payload.email}` : `message ${kind}`);

export function makeWorker(app: App, log: WorkerLog): Worker {
  const { outboxQueue, jobBoard, clock } = app;

  async function handle(kind: string, payload: Readonly<Record<string, unknown>>): Promise<Date | null> {
    const about = (payload.about ?? {}) as Record<string, string>;
    switch (kind) {
      case "email": {
        const result = await app.sendMail(String(payload.email), about);
        return result === "sent" ? null : result.waitUntil;
      }
      // Somebody has just answered it. The others see who it was, and do not wait for the next minute.
      case "note_over":
        await app.endNotes({ shopId: about.shopId ?? "", key: about.key ?? "", by: about.by ?? "" });
        return null;
      // The order on a lock screen (App C.1). What is true now decides what it says.
      case "live":
        await app.liveRoom.show(about.orderId ?? "");
        return null;
      // The same order as a card in a wallet (App 5.10).
      case "wallet":
        await app.walletRoom.refresh(about.orderId ?? "");
        return null;
      case "widgets":
        await app.liveRoom.wake(about.userId ?? "");
        return null;
      case "dispute":
        await app.sendDispute(about.disputeId ?? "");
        return null;
      case "refund":
        await app.sendRefund(about.refundId ?? "");
        return null;
      case "label":
        await app.buyLabel(about.shipmentId ?? "");
        return null;
      case "label_back":
        await app.refundLabel(about.ref ?? "");
        return null;
      case "check_address":
        return app.checkAddressLater(about);
      case "payout":
        return app.sendPayout(about.payoutId ?? "");
      case "call":
        await app.ringShop(about.claimId ?? "", about.round ?? "");
        return null;
      case "their_picture":
        await app.fetchTheirPicture(about.coffeeId ?? "", about.url ?? "");
        return null;
      case "map_point":
        await app.ourListings.findPoint(about.listing ?? "");
        return null;
      case "letter":
        await app.letters.open(about.letterId ?? "", about.shopId ?? "");
        return null;
      case "letter_paper":
        await app.letters.keep({
          letterId: about.letterId ?? "",
          paperId: about.paperId ?? "",
          shopId: about.shopId ?? "",
        });
        return null;
      case "pull":
        await app.connections.pullNow(about.connectionId ?? "");
        return null;
      case "postage":
        await app.postagePrices.ofShop(about.shopId ?? "");
        return null;
      case "remove_files":
        await app.files.remove((about.keys ?? "").split(" ").filter(Boolean));
        return null;
      case "let_go":
        await app.regularTurns.letGo(about.paymentId ?? "");
        return null;
      case "forget_cards":
        await app.goodbye.forgetCards(about.holder ?? "");
        return null;
      case "alarm":
        return app.ringAlarm(about);
      // From the job that counts the owner's numbers. It names the shop, ids and days, and nothing else.
      case "week_ready":
      case "month_ready":
      case "number_missing":
      case "order_green":
      case "tax_date":
      case "cash_low":
      case "invoice_came":
      case "source_stopped": {
        const { roastery_id: shopId, ...days } = payload as Record<string, string>;
        const result = await app.sendMail(kind, { ...days, shopId: shopId ?? "" });
        return result === "sent" ? null : result.waitUntil;
      }
      default:
        throw new Error(`Nobody handles a message of the kind "${kind}"`);
    }
  }

  return {
    async sendWhatWaits() {
      const waiting = await outboxQueue.take(clock.now(), 20);
      for (const message of waiting) {
        const trace = message.trace ?? `message-${message.id}`;
        try {
          const later = await inTrace(newTrace(trace), () => handle(message.kind, message.payload));
          if (later) await outboxQueue.later(message.id, later);
          else await outboxQueue.done(message.id, clock.now());
        } catch (error) {
          log.error(`message ${message.id} (${message.kind})`, error, trace);
          await app.noteSilence(error);
          // Our plan there is used up. That is no try, so nothing gets stuck, and somebody may take a larger plan any minute.
          const until = silenceIn(error)?.until;
          if (until) {
            const soon = clock.now().getTime() + 15 * 60_000;
            await outboxQueue.later(message.id, new Date(Math.min(until.getTime(), soon)));
            continue;
          }
          await app.noteMistake({ side: "worker", place: placeOf(message), trace }, error);
          const text = error instanceof Error ? error.message : String(error);
          const next = await outboxQueue.failed(message, text, clock.now());
          if (next === "stuck") log.error(`message ${message.id} is stuck`, error, trace);
        }
      }
      return waiting.length;
    },

    async runJobs() {
      const ran: string[] = [];
      for (const job of JOBS) {
        if (!(await jobBoard.take(job.name, clock.now()))) continue;
        let failed: string | null = null;
        const trace = `${job.name}-${clock.now().toISOString()}`;
        try {
          await inTrace(newTrace(trace), () => job.run(app));
        } catch (error) {
          // Forty orders can stumble over the same thing. It is one mistake.
          const each = new Map(whatFailed(error).map((e) => [saidBy(e), e]));
          for (const mistake of each.values()) {
            log.error(`job ${job.name}`, mistake, trace);
            await app.noteSilence(mistake);
            await app.noteMistake({ side: "worker", place: `job ${job.name}`, trace }, mistake);
          }
          failed = error instanceof Error ? error.message : String(error);
        }
        const now = clock.now();
        await jobBoard.done(job.name, now, failed === null ? job.next(now) : everyMinutes(5)(now), failed);
        ran.push(job.name);
      }
      return ran;
    },
  };
}
