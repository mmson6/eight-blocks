import {
  createDatabase,
  LONGEST_MS,
  makePictures,
  makePostgresFeePlanReader,
  makeSecrets,
  makeSheets,
} from "@eightblocks/adapters";
import { paths } from "@eightblocks/contracts/paths";
import {
  FakeAlarm,
  FakeBankFeed,
  FakeCards,
  FakeClock,
  FakeFiles,
  FakeGeocoder,
  FakeLabelReader,
  FakeLabels,
  FakeLetterBox,
  FakeMailbox,
  FakeNotices,
  FakePayments,
  FakePayouts,
  FakePhone,
  FakeReceiptReader,
  type FakeSalesSystems,
  FakeTheirStore,
  FakeWallets,
  FakeWebPages,
  fakeSalesSystems,
} from "@eightblocks/testing";
import { loadConfig } from "../config";
import type { Outside } from "../container";
import { DESIGN_DAY } from "./samples";

export * from "./books";
export * from "./business";
export * from "./past-orders";
export * from "./samples";
export * from "./world";

export interface FakeOutside extends Outside {
  readonly clock: FakeClock;
  readonly payments: FakePayments;
  readonly payouts: FakePayouts;
  readonly savedCards: FakeCards;
  readonly phone: FakePhone;
  readonly notices: FakeNotices;
  readonly walletCards: FakeWallets;
  readonly webPages: FakeWebPages;
  readonly labels: FakeLabels;
  readonly mailbox: FakeMailbox;
  readonly files: FakeFiles;
  readonly alarm: FakeAlarm;
  readonly geocoder: FakeGeocoder;
  readonly theirStore: FakeTheirStore;
  readonly labelReader: FakeLabelReader;
  readonly receiptReader: FakeReceiptReader;
  readonly letterBox: FakeLetterBox;
  readonly salesSystems: FakeSalesSystems;
  readonly bankFeed: FakeBankFeed;
}

/** Everything outside is a working fake, except the database. It is always a real one. */
export function fakeOutside(o: {
  readonly databaseUrl: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly signInPlugins?: Outside["signInPlugins"];
}): FakeOutside {
  const database = createDatabase(o.databaseUrl, { longestMs: LONGEST_MS.page });
  const config = loadConfig({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    MAIL_COSTS_DOMAIN: "costs.eightblocks.example",
    RESEND_WEBHOOK_SECRET: "fake",
    // In a test everybody sits at one computer, and an hour takes no time. `limits.test.ts` turns them on.
    CALL_LIMITS: "off",
    // The clock of a test stands still, so ten seconds would never be over. `city-menu.test.ts` turns it on.
    KEEP_MENU_SECONDS: "0",
    ...o.env,
    DATABASE_URL: o.databaseUrl,
  });
  const clock = new FakeClock(DESIGN_DAY);
  const payments = new FakePayments();
  const payouts = new FakePayouts();
  const savedCards = new FakeCards();
  payments.clock = clock;
  payments.cards = savedCards;
  payouts.clock = clock;
  const salesSystems = fakeSalesSystems();
  salesSystems.shopify.clock = clock;
  salesSystems.square.clock = clock;
  salesSystems.square.backTo = `${config.webUrl}${paths.squareConnected}`;
  payouts.onTransfer = (id, amount) => payments.move("transfer", id, -amount);
  return {
    config,
    clock,
    secrets: makeSecrets(config.authSecret),
    database,
    feePlans: makePostgresFeePlanReader(database),
    payments,
    savedCards,
    labels: new FakeLabels(),
    mailbox: new FakeMailbox(),
    files: new FakeFiles(config.filesUrl),
    pictures: makePictures(),
    alarm: new FakeAlarm(),
    geocoder: new FakeGeocoder(),
    theirStore: new FakeTheirStore(),
    // Nothing but bytes goes in, so the real one is no trouble in a test.
    sheets: makeSheets(),
    labelReader: new FakeLabelReader(),
    receiptReader: new FakeReceiptReader(),
    letterBox: new FakeLetterBox(),
    salesSystems,
    bankFeed: new FakeBankFeed(),
    payouts,
    phone: new FakePhone(),
    notices: new FakeNotices(),
    walletCards: new FakeWallets(),
    webPages: new FakeWebPages(),
    signInPlugins: o.signInPlugins,
  };
}
