import {
  type Database,
  makeJobBoard,
  makeOnceStore,
  makeOutboxQueue,
  makePages,
  makePeople,
  makePostgresUnit,
  makeSignIn,
  pingDatabase,
  type SignInSettings,
} from "@hereabouts/adapters";
import {
  type Alarm,
  type Clock,
  type EmailSender,
  type FeePlanReader,
  type FileStore,
  makeAddOwnProblem,
  makeAddressWasRight,
  makeAgree,
  makeAnswerChoice,
  makeAnswerQuestion,
  makeAnswerTalk,
  makeAskAboutLateBoxes,
  makeAskToBeTold,
  makeAskToCollect,
  makeAskWhoForgot,
  makeBoxDamaged,
  makeBoxNews,
  makeBringGuestOrders,
  makeBuyItAgain,
  makeBuyLabel,
  makeCancelLabel,
  makeCancelOrder,
  makeCancelRoast,
  makeCannotMake,
  makeChangeOrder,
  makeChooseAfterStop,
  makeCloseChoices,
  makeCloseQuietReports,
  makeCloseRoasts,
  makeCloseShopQuestions,
  makeCloseUnfinished,
  makeCloseUnfinishedPostage,
  makeDecideReport,
  makeDisagree,
  makeEndHolds,
  makeFindOrders,
  makeFollow,
  makeFollowByEmail,
  makeFollowUpStops,
  makeFromShelf,
  makeHandOver,
  makeLookAgain,
  makeLookAtBag,
  makeLookAtProblem,
  makeMarkReady,
  makeMoveRoast,
  makeNotMyOrder,
  makeOpenReceipt,
  makePauseShop,
  makePauses,
  makePay,
  makePayPostage,
  makePlaceTestOrder,
  makePrintLabels,
  makeQuoteCommission,
  makeReceiptAgain,
  makeRemindPickups,
  makeRemoveTestOrder,
  makeReopenBatch,
  makeReportConcern,
  makeReportListing,
  makeReportProblem,
  makeResumeShop,
  makeRoasted,
  makeRoastTestOrder,
  makeSeeListing,
  makeSendPicture,
  makeSendRefund,
  makeSendToFriend,
  makeSetExtra,
  makeSettlePayment,
  makeSettlePostage,
  makeSettleRefund,
  makeShopWrites,
  makeStartCheckout,
  makeStopBatch,
  makeStops,
  makeTellPeople,
  makeTickStopStep,
  makeTidyTestOrders,
  makeTidyUploads,
  makeTurnedUp,
  makeUndoHandOver,
  makeUndoRoasted,
  makeWasItAllRight,
  makeWriteToUs,
  type PaymentGateway,
  type Pictures,
  type Secrets,
  type ShippingLabels,
} from "@hereabouts/core";
import { type AwilixContainer, asFunction, asValue, createContainer, InjectionMode } from "awilix";
import type { Config } from "./config";
import { makeSendMail } from "./mail/mail-room";
import { makeRingAlarm } from "./ring-alarm";
import { makeSignInEvents } from "./sign-in-events";

/**
 * What stands outside of our code: the clock, the database, the companies we lean on. Production hands in the real
 * ones (`production.ts`), the tests and the end-to-end server hand in fakes.
 */
export interface Outside {
  readonly config: Config;
  readonly clock: Clock;
  readonly secrets: Secrets;
  readonly database: Database;
  readonly feePlans: FeePlanReader;
  readonly payments: PaymentGateway;
  readonly labels: ShippingLabels;
  readonly mailbox: EmailSender;
  readonly files: FileStore;
  readonly pictures: Pictures;
  readonly alarm: Alarm;
  /** Only the tests add something here. */
  readonly signInPlugins: SignInSettings["plugins"];
}

/**
 * Everything the backend can do, by name. Each entry is a factory that is handed `App` and takes from it what it
 * needs. This file is the only one that knows Awilix (docs/PRINCIPLES.md, part 2).
 */
const parts = {
  unit: makePostgresUnit,
  checkDatabase:
    ({ database }: Pick<Outside, "database">) =>
    () =>
      pingDatabase(database),

  onceStore: ({ database }: Pick<Outside, "database">) => makeOnceStore(database),
  people: ({ database }: Pick<Outside, "database">) => makePeople(database),

  pages: makePages,

  // Signing in
  signInEvents: makeSignInEvents,
  signIn: ({ config, signInEvents, signInPlugins }: SignInDeps) =>
    makeSignIn(
      {
        databaseUrl: config.databaseUrl,
        webUrl: config.webUrl,
        secret: config.authSecret,
        google: config.google ?? undefined,
        apple: config.apple ?? undefined,
        ...(signInPlugins ? { plugins: signInPlugins } : {}),
      },
      signInEvents,
    ),

  // Buying
  quoteCommission: makeQuoteCommission,
  lookAtBag: makeLookAtBag,
  startCheckout: makeStartCheckout,
  settlePayment: makeSettlePayment,
  pay: makePay,
  closeUnfinished: makeCloseUnfinished,
  receiptAgain: makeReceiptAgain,
  openReceipt: makeOpenReceipt,
  notMyOrder: makeNotMyOrder,
  bringGuestOrders: makeBringGuestOrders,

  // An order, for the customer
  cancelOrder: makeCancelOrder,
  changeOrder: makeChangeOrder,
  answerChoice: makeAnswerChoice,
  addressWasRight: makeAddressWasRight,
  settlePostage: makeSettlePostage,
  payPostage: makePayPostage,
  sendToFriend: makeSendToFriend,
  buyItAgain: makeBuyItAgain,
  findOrders: makeFindOrders,
  sendRefund: makeSendRefund,
  settleRefund: makeSettleRefund,

  // An order, for the shop
  roasted: makeRoasted,
  undoRoasted: makeUndoRoasted,
  moveRoast: makeMoveRoast,
  cancelRoast: makeCancelRoast,
  cannotMake: makeCannotMake,
  markReady: makeMarkReady,
  handOver: makeHandOver,
  undoHandOver: makeUndoHandOver,
  fromShelf: makeFromShelf,
  printLabels: makePrintLabels,
  cancelLabel: makeCancelLabel,
  buyLabel: makeBuyLabel,
  boxNews: makeBoxNews,

  // The day of a shop
  setExtra: makeSetExtra,
  askToCollect: makeAskToCollect,
  pauseShop: makePauseShop,
  resumeShop: makeResumeShop,
  placeTestOrder: makePlaceTestOrder,
  roastTestOrder: makeRoastTestOrder,
  removeTestOrder: makeRemoveTestOrder,
  addOwnProblem: makeAddOwnProblem,
  tickStopStep: makeTickStopStep,

  // When something is wrong
  lookAtProblem: makeLookAtProblem,
  reportProblem: makeReportProblem,
  lookAgain: makeLookAgain,
  turnedUp: makeTurnedUp,
  answerQuestion: makeAnswerQuestion,
  agree: makeAgree,
  disagree: makeDisagree,
  boxDamaged: makeBoxDamaged,
  decideReport: makeDecideReport,
  stopBatch: makeStopBatch,
  tellPeople: makeTellPeople,
  reopenBatch: makeReopenBatch,
  chooseAfterStop: makeChooseAfterStop,

  // Talking with us
  writeToUs: makeWriteToUs,
  wasItAllRight: makeWasItAllRight,
  answerTalk: makeAnswerTalk,
  shopWrites: makeShopWrites,
  sendPicture: makeSendPicture,

  // What happens without anybody pressing a button
  closeUnfinishedPostage: makeCloseUnfinishedPostage,
  closeRoasts: makeCloseRoasts,
  askWhoForgot: makeAskWhoForgot,
  endHolds: makeEndHolds,
  closeChoices: makeCloseChoices,
  remindPickups: makeRemindPickups,
  askAboutLateBoxes: makeAskAboutLateBoxes,
  closeShopQuestions: makeCloseShopQuestions,
  closeQuietReports: makeCloseQuietReports,
  followUpStops: makeFollowUpStops,
  tidyUploads: makeTidyUploads,
  pauses: makePauses,
  tidyTestOrders: makeTidyTestOrders,

  // Asking, without buying
  askToBeTold: makeAskToBeTold,
  follow: makeFollow,
  followByEmail: makeFollowByEmail,
  reportConcern: makeReportConcern,
  reportListing: makeReportListing,
  seeListing: makeSeeListing,
  stops: makeStops,

  // What the worker needs
  outboxQueue: ({ database }: Pick<Outside, "database">) => makeOutboxQueue(database),
  jobBoard: ({ database }: Pick<Outside, "database">) => makeJobBoard(database),
  sendMail: makeSendMail,
  ringAlarm: makeRingAlarm,
};

interface SignInDeps {
  readonly config: Config;
  readonly signInEvents: ReturnType<typeof makeSignInEvents>;
  readonly signInPlugins: SignInSettings["plugins"];
}

type Parts = typeof parts;
export type App = Outside & { readonly [Name in keyof Parts]: ReturnType<Parts[Name]> };

// If a factory asks for something that is not there, or of another kind, this line does not compile.
const complete: Readonly<Record<keyof Parts, (app: App) => unknown>> = parts;

export interface Wired {
  readonly app: App;
  /** Closes the connections, in order. */
  close(): Promise<void>;
}

export function wire(outside: Outside): Wired {
  const container: AwilixContainer<App> = createContainer<App>({
    injectionMode: InjectionMode.PROXY,
    strict: true,
  });
  for (const [name, value] of Object.entries(outside)) container.register(name, asValue(value));
  for (const [name, make] of Object.entries(complete)) {
    container.register(name, asFunction(make as (app: App) => unknown).singleton());
  }
  // Build everything once, here. A mistake becomes a server that does not start, not an order that fails.
  const names = Object.keys(container.registrations) as (keyof App)[];
  const app = Object.fromEntries(names.map((name) => [name, container.resolve(name)])) as unknown as App;
  return {
    app,
    async close() {
      await container.dispose();
      await app.signIn.close();
      await app.database.destroy();
    },
  };
}
