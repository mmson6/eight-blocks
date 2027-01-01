import { type Clock, Refused, type Secrets, type Tx, type UnitOfWork, type Who } from "@eightblocks/core";
import { type Scoped, withActor, withLook } from "./actor";
import { countOnce } from "./call-counter";
import type { Database } from "./database";
import { asSystem } from "./roles";
import { accountStore } from "./stores/accounts";
import { arrivalStore } from "./stores/arrivals";
import { askStore } from "./stores/asks";
import { bookStore, outboxStore } from "./stores/books";
import { boxStore } from "./stores/boxes";
import { postagePriceStore, reminderStore, tidyStore } from "./stores/care";
import { catalogStore } from "./stores/catalog";
import { checkoutStore } from "./stores/checkouts";
import { choiceStore } from "./stores/choices";
import { claimStore } from "./stores/claims";
import { connectionStore } from "./stores/connections";
import { dayStore } from "./stores/days";
import { friendStore } from "./stores/friends";
import { giftStore } from "./stores/gifts";
import { guestStore } from "./stores/guests";
import { handStore } from "./stores/hands";
import { homeShelfStore } from "./stores/home-shelf";
import { importStore, ownStoreStore } from "./stores/imports";
import { inviteStore } from "./stores/invites";
import { lockScreenStore } from "./stores/lock-screens";
import { mistakeStore } from "./stores/mistakes";
import { numberStore } from "./stores/numbers";
import { orderStore } from "./stores/orders";
import { otherDayStore } from "./stores/other-days";
import { closingStore, disputeStore, switchStore } from "./stores/our-books";
import { ourCityStore, ourTermsStore } from "./stores/our-cities";
import { ourBoxStore, ourDisputeStore, ourProblemStore } from "./stores/our-decisions";
import { ourDiscountStore } from "./stores/our-discounts";
import { ourFeeStore } from "./stores/our-fees";
import { ourListingStore } from "./stores/our-listings";
import { ourShopStore } from "./stores/our-shops";
import { ourCustomerStore, ourLetterStore, ourLogStore, ourStaffStore } from "./stores/ours";
import { payoutStore } from "./stores/payouts";
import { phoneStore } from "./stores/phones";
import { goodStore, placeStore } from "./stores/places";
import { ourPointsStore, pointsStore } from "./stores/points";
import { preparedStore } from "./stores/prepared";
import { problemStore, stopStore } from "./stores/problems";
import { postageStore, refundStore } from "./stores/refunds";
import { regularStore } from "./stores/regulars";
import { roastStore } from "./stores/roasts";
import { sampleShopStore } from "./stores/sample-shops";
import { noticeStore, setupStore } from "./stores/setups";
import { shopDeviceStore } from "./stores/shop-devices";
import { shopNewsStore } from "./stores/shop-news";
import { shopWordStore } from "./stores/shop-words";
import { shoppingStore } from "./stores/shopping";
import { shopStore, testOrderStore } from "./stores/shops";
import { standingStore } from "./stores/standings";
import { talkStore, uploadStore } from "./stores/talks";
import { teamStore } from "./stores/team";
import { teamPhoneStore } from "./stores/team-phones";
import { tellingStore } from "./stores/telling";
import { walletStore } from "./stores/wallets";
import { watchingStore } from "./stores/watching";
import { webLinkStore } from "./stores/web-links";
import { wholesaleStore } from "./stores/wholesale";

export interface UnitDeps {
  readonly database: Database;
  readonly clock: Clock;
  readonly secrets: Secrets;
}

/**
 * Somebody was faster, and the database ended this one. Nothing of it was kept, and the second time it sees what the other one wrote.
 * Two changes waited for each other (40P01, 40001), or both found that something was not there yet and wrote it, and it can be there
 * only once (23505, 23P01): two people who feel ill after the same roast tell us in the same second, and it is stopped once. Or somebody
 * deletes their account, and another window of theirs begins a checkout (23503).
 */
const COLLIDED: readonly unknown[] = ["40P01", "40001", "23505", "23P01", "23503"];
const collided = (error: unknown): boolean =>
  error instanceof Error && "code" in error && COLLIDED.includes(error.code);
/** Whoever this is for has no account anymore (`…_person` in the database), and with it their row in `customer` is gone (`customerOf`). */
const isGone = (error: unknown): boolean => {
  if (!(error instanceof Error)) return false;
  const {
    constraint = "",
    column,
    detail = "",
  } = error as { constraint?: string; column?: string; detail?: string };
  return (
    (constraint.endsWith("_person") && detail.includes("is not present")) ||
    constraint === "checkout_has_somebody" ||
    column === "customer_id"
  );
};
const MOST_TRIES = 5;
/** Not both at the same moment again. */
const aWhile = (tried: number) => new Promise((done) => setTimeout(done, Math.random() * 30 * tried));

/** One use case, one transaction, for one person. */
export function makePostgresUnit({ database, clock, secrets }: UnitDeps): UnitOfWork<Tx> {
  return {
    run: async (who, work) => {
      for (let tried = 1; ; tried++) {
        try {
          return await withActor(database, who, (trx) => work(makeTx(trx, who, clock, secrets)));
        } catch (error) {
          if (isGone(error) && tried > 1) throw new Refused("sign_in", {}, { cause: error });
          if (!(collided(error) || isGone(error)) || tried === MOST_TRIES) throw error;
          await aWhile(tried);
        }
      }
    },
    look: (who, work) => withLook(database, who, (trx) => work(makeTx(trx, who, clock, secrets))),
  };
}

export function makeTx(trx: Scoped, who: Who, clock: Clock, secrets: Secrets): Tx {
  const now = () => clock.now();
  return {
    who,
    once: (key) =>
      asSystem(trx, async () => {
        const done = await trx
          .insertInto("idempotency_key")
          .values({ key, actor: who.kind, request_hash: "", created_at: now() })
          .onConflict((c) => c.doNothing())
          .executeTakeFirst();
        return done.numInsertedOrUpdatedRows === 1n;
      }),
    count: (key, since) => countOnce(trx, key, since),
    shopping: shoppingStore(trx, now, secrets),
    checkouts: checkoutStore(trx, secrets),
    orders: orderStore(trx, now),
    choices: choiceStore(trx),
    arrivals: arrivalStore(trx, now),
    friends: friendStore(trx),
    lockScreens: lockScreenStore(trx),
    wallets: walletStore(trx),
    hands: handStore(trx, who),
    shops: shopStore(trx, who),
    tests: testOrderStore(trx, who, secrets),
    sampleShops: sampleShopStore(trx, secrets),
    points: pointsStore(trx),
    invites: inviteStore(trx),
    gifts: giftStore(trx),
    regulars: regularStore(trx),
    standings: standingStore(trx, now),
    refunds: refundStore(trx),
    postage: postageStore(trx),
    roasts: roastStore(trx, now),
    boxes: boxStore(trx),
    problems: problemStore(trx),
    stops: stopStore(trx, now),
    talks: talkStore(trx, now),
    uploads: uploadStore(trx, who),
    books: bookStore(trx),
    asks: askStore(trx),
    telling: tellingStore(trx, now),
    shopNews: shopNewsStore(trx),
    shopWords: shopWordStore(trx),
    guests: guestStore(trx),
    accounts: accountStore(trx),
    phones: phoneStore(trx),
    homeShelf: homeShelfStore(trx),
    catalog: catalogStore(trx),
    days: dayStore(trx, who, now),
    otherDays: otherDayStore(trx, who, now),
    places: placeStore(trx, who, now),
    goods: goodStore(trx),
    imports: importStore(trx, who, now),
    stores: ownStoreStore(trx, who),
    team: teamStore(trx, who),
    teamPhones: teamPhoneStore(trx),
    shopDevices: shopDeviceStore(trx),
    watching: watchingStore(trx, now),
    webLinks: webLinkStore(trx),
    payouts: payoutStore(trx, who),
    closing: closingStore(trx),
    disputes: disputeStore(trx),
    switches: switchStore(trx),
    postagePrices: postagePriceStore(trx),
    reminders: reminderStore(trx),
    tidying: tidyStore(trx),
    claims: claimStore(trx),
    setups: setupStore(trx, who, now),
    notices: noticeStore(trx, who, now),
    numbers: numberStore(trx, who, now),
    connections: connectionStore(trx, who),
    ourLog: ourLogStore(trx),
    ourStaff: ourStaffStore(trx),
    ourCustomers: ourCustomerStore(trx, secrets),
    ourLetters: ourLetterStore(trx),
    ourListings: ourListingStore(trx),
    ourShops: ourShopStore(trx),
    ourFees: ourFeeStore(trx),
    ourDiscounts: ourDiscountStore(trx),
    ourPoints: ourPointsStore(trx),
    ourCities: ourCityStore(trx),
    ourTerms: ourTermsStore(trx),
    prepared: preparedStore(trx, who),
    ourProblems: ourProblemStore(trx),
    ourDisputes: ourDisputeStore(trx),
    ourBoxes: ourBoxStore(trx),
    mistakes: mistakeStore(trx),
    wholesale: wholesaleStore(trx, now),
    outbox: outboxStore(trx, now),
  };
}
