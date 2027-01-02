import type { Clock, Secrets, Who } from "@eightblocks/core";
import type { Database } from "../database";
import { readCopy, readMe, readSignIns } from "./account";
import { readCheckout } from "./checkout";
import { makeCustomerPages } from "./customers";
import { makeFloorPages } from "./floor";
import { readGift } from "./gift";
import { makeJoiningPages } from "./joining";
import { makeMoneyPages } from "./money";
import { readNotices, readPhoneTopics } from "./notices";
import { makeNumbersPages } from "./numbers";
import { makeOrderPages } from "./orders";
import { makeOursBusinessPages } from "./ours-businesses";
import { makeOursCityPages } from "./ours-cities";
import { makeOursDayPages } from "./ours-day";
import { makeOursHousePages } from "./ours-house";
import { makeOursListingPages } from "./ours-listings";
import { makeOursMoneyPages } from "./ours-money";
import { makeOursNumberPages } from "./ours-numbers";
import { makeOursProblemPages } from "./ours-problems";
import { makeOursRulePages } from "./ours-rules";
import { makeOursShopPages } from "./ours-shops";
import { readPoints } from "./points";
import { makePreparedPages } from "./prepared";
import { makeShelfPages } from "./shelf";
import { makeShopPages } from "./shop";
import { makeShopToolPages } from "./shop-tools";
import { readNotes, readTaste } from "./taste";
import { makeTeamPages } from "./team";
import { makeWorkPages } from "./work";
import { makeWorkProblemPages } from "./work-problems";

export interface PageDeps {
  readonly database: Database;
  readonly clock: Clock;
  readonly secrets: Secrets;
  readonly config: { readonly filesUrl: string; readonly keepMenuSeconds: number };
}

/** What pages read. Each function runs for one person and returns only what that person may see. */
export function makePages({ database, clock, secrets, config }: PageDeps) {
  const fileUrl = (key: string) => `${config.filesUrl}/${key}`;
  return {
    checkout: (who: Who, id: string) => readCheckout(database, who, id, clock.now()),
    me: (who: Who & { readonly kind: "user" }, email: string) => readMe(database, who, email, clock.now()),
    signIns: (userId: string) => readSignIns(database, userId),
    points: (userId: string, timeZone: string) =>
      readPoints(database, userId, { now: clock.now(), timeZone }),
    taste: (userId: string) => readTaste(database, userId, clock.now()),
    gift: (token: string) => readGift(database, secrets, token, { now: clock.now(), fileUrl }),
    notes: (userId: string) => readNotes(database, userId, { now: clock.now(), fileUrl }),
    phoneTopics: (userId: string) => readPhoneTopics(database, userId),
    notices: (userId: string) => readNotices(database, userId, { now: clock.now(), fileUrl }),
    copyOf: (userId: string) => readCopy(database, userId, clock.now()),
    shop: makeShopPages({ database, clock, secrets, fileUrl, keepMenuSeconds: config.keepMenuSeconds }),
    orders: makeOrderPages({ database, clock, secrets }),
    work: makeWorkPages({ database, clock, secrets }),
    floor: makeFloorPages({ database, clock }),
    problems: makeWorkProblemPages({ database, clock, secrets }),
    shelf: makeShelfPages({ database, clock, secrets }),
    shopTools: makeShopToolPages({ database, clock, secrets }),
    customers: makeCustomerPages({ database, clock }),
    team: makeTeamPages({ database, clock, secrets }),
    money: makeMoneyPages({ database, clock, secrets }),
    joining: makeJoiningPages({ database, clock, secrets }),
    numbers: makeNumbersPages({ database }),
    ours: makeOursDayPages({ database, clock, secrets }),
    oursProblems: makeOursProblemPages({ database, clock, secrets }),
    oursListings: makeOursListingPages({ database, clock, secrets }),
    oursShops: makeOursShopPages({ database, clock, secrets }),
    oursRules: makeOursRulePages({ database, clock, secrets }),
    oursHouse: makeOursHousePages({ database, clock, secrets }),
    oursMoney: makeOursMoneyPages({ database, clock, secrets }),
    oursNumbers: makeOursNumberPages({ database, clock, secrets }),
    oursBusinesses: makeOursBusinessPages({ database, clock, secrets }),
    oursCities: makeOursCityPages({ database, clock, secrets }),
    prepared: makePreparedPages({ database, clock, secrets }),
  };
}
export type Pages = ReturnType<typeof makePages>;
