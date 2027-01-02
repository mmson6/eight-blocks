import {
  type Database,
  makeCallCounter,
  makeJobBoard,
  makeOnceStore,
  makeOutboxQueue,
  makePages,
  makePeople,
  makePostgresUnit,
  makeSignIn,
  pingDatabase,
  type SignInSettings,
} from "@eightblocks/adapters";
import {
  type Alarm,
  type BankFeed,
  type Clock,
  type EmailSender,
  type FeePlanReader,
  type FileStore,
  type Geocoder,
  type LabelReader,
  type LetterBox,
  lookWith,
  makeAcceptWelcome,
  makeAddCoffee,
  makeAddDaysOff,
  makeAddExtraRoast,
  makeAddOwnCustomers,
  makeAddOwnProblem,
  makeAddressWasRight,
  makeAgree,
  makeAnswerAccessRequest,
  makeAnswerChoice,
  makeAnswerDetails,
  makeAnswerHere,
  makeAnswerOpening,
  makeAnswerQuestion,
  makeAnswerStoreChange,
  makeAskAboutDisputes,
  makeAskAboutLateBoxes,
  makeAskAboutSilentBoxes,
  makeAskDetails,
  makeAskForInvite,
  makeAskForLostNews,
  makeAskLater,
  makeAskToBeTold,
  makeAskToCollect,
  makeAskToOpen,
  makeAskWhoForgot,
  makeAskWhoMaySell,
  makeAtCounter,
  makeBoxDamaged,
  makeBoxMeasured,
  makeBoxNews,
  makeBringGuestOrders,
  makeBrowserPages,
  makeBusinessRegulars,
  makeBuyItAgain,
  makeBuyLabel,
  makeCancelHandOver,
  makeCancelLabel,
  makeCancelOrder,
  makeCancelRoast,
  makeCannotMake,
  makeChangeCoffee,
  makeChangeMany,
  makeChangeMember,
  makeChangeOrder,
  makeCheckAddressLater,
  makeChooseAfterStop,
  makeChooseLinkName,
  makeClaimByEmail,
  makeClaimByPhone,
  makeClaimForPerson,
  makeCloseChoices,
  makeCloseClaims,
  makeCloseDays,
  makeCloseQuietReports,
  makeCloseRoasts,
  makeCloseShopQuestions,
  makeCloseUnfinished,
  makeCloseUnfinishedPostage,
  makeCompanies,
  makeConfirmHandOver,
  makeConnections,
  makeCutOutBags,
  makeDecideClaim,
  makeDecidePaper,
  makeDecideReport,
  makeDeleteCoffee,
  makeDeleteDaysOff,
  makeDeleteGood,
  makeDeleteRecipe,
  makeDeleteSize,
  makeDisagree,
  makeDisputeNews,
  makeEndArrivals,
  makeEndHolds,
  makeFetchTheirPicture,
  makeFindOrders,
  makeFinishImport,
  makeFinishLeaving,
  makeFollow,
  makeFollowByEmail,
  makeFollowPayments,
  makeFollowUpStops,
  makeFriendPickup,
  makeFromShelf,
  makeGiftDays,
  makeGifts,
  makeGiveBackOldLabels,
  makeGiveNotice,
  makeGoodbye,
  makeHandOver,
  makeHandOverMany,
  makeHandOverRoastery,
  makeHands,
  makeHearAbout,
  makeHideName,
  makeHomeShelf,
  makeImportFromFile,
  makeImportFromStore,
  makeInvite,
  makeInviteAgain,
  makeInvites,
  makeLetPaymentGo,
  makeLetters,
  makeLockScreens,
  makeLookAgain,
  makeLookAtBag,
  makeLookAtDaysOff,
  makeLookAtHandRefund,
  makeLookAtHere,
  makeLookAtImport,
  makeLookAtMove,
  makeLookAtProblem,
  makeLookAtStores,
  makeLookAtWelcome,
  makeLookForWord,
  makeMailCameBack,
  makeMarkReady,
  makeMe,
  makeMoveRoast,
  makeNameForCounter,
  makeNoteLook,
  makeNotMyOrder,
  makeNumbersGreen,
  makeNumbersJobs,
  makeNumbersPaying,
  makeNumbersSending,
  makeNumbersTyping,
  makeOpenBankForm,
  makeOpenReceipt,
  makeOpenRoastsAhead,
  makeOpenShops,
  makeOtherDays,
  makeOurBooks,
  makeOurBoxes,
  makeOurCities,
  makeOurDiscount,
  makeOurDisputes,
  makeOurExcuses,
  makeOurFees,
  makeOurLetters,
  makeOurListings,
  makeOurMistakes,
  makeOurPeople,
  makeOurPoints,
  makeOurShops,
  makeOurStaff,
  makeOurStops,
  makeOurSwitches,
  makeOurTerms,
  makeOwnCustomers,
  makePauseShop,
  makePauses,
  makePay,
  makePayoutNews,
  makePayPostage,
  makePhones,
  makePlaceTestOrder,
  makePlanPayouts,
  makePointsJobs,
  makePostagePrices,
  makePreparedShops,
  makePrintLabels,
  makeQuoteCommission,
  makeReadLabel,
  makeReceiptAgain,
  makeRefundByHand,
  makeRefundLabel,
  makeRefundOtherWay,
  makeRegularTurns,
  makeRemindLabels,
  makeRemindPickups,
  makeRemindUs,
  makeRemoveMember,
  makeRemoveTestOrder,
  makeReopenBatch,
  makeReportConcern,
  makeReportListing,
  makeReportProblem,
  makeResumeShop,
  makeRingLateAnswers,
  makeRingShop,
  makeRingWhenDue,
  makeRoastEarly,
  makeRoasted,
  makeRoastTestOrder,
  makeSampleShop,
  makeSaveBusiness,
  makeSaveGood,
  makeSaveMachine,
  makeSavePage,
  makeSavePlace,
  makeSaveRecipe,
  makeSaveRoastDay,
  makeSaveSet,
  makeSaveSize,
  makeSayGotIt,
  makeSayHere,
  makeSayNewTime,
  makeSeeListing,
  makeSendDispute,
  makeSendLicense,
  makeSendPaper,
  makeSendPayout,
  makeSendPayoutAgain,
  makeSendPicture,
  makeSendRefund,
  makeSetAlerts,
  makeSetCoffeePhotos,
  makeSetCoffeeState,
  makeSetExtra,
  makeSetImportColumns,
  makeSetReadyBags,
  makeSetStore,
  makeSettleDisagreement,
  makeSettlePayment,
  makeSettlePostage,
  makeSettleRefund,
  makeShopAccountNews,
  makeShopDevices,
  makeShopWords,
  makeShopWrites,
  makeSignAgreement,
  makeSortCoffees,
  makeStandings,
  makeStartCheckout,
  makeStartClaim,
  makeStopBatch,
  makeStopRoastDay,
  makeStops,
  makeSuggestRoastery,
  makeTakeInviteBack,
  makeTakeNoticeBack,
  makeTakeOffShelf,
  makeTeamPhones,
  makeTellLatePayouts,
  makeTellListings,
  makeTellOrdersOfTheDay,
  makeTellPeopleInTheMorning,
  makeTellShops,
  makeTheirRegulars,
  makeTickStopStep,
  makeTidyTestOrders,
  makeTidyUp,
  makeTidyUploads,
  makeTurnedUp,
  makeTypeClaimCode,
  makeUndoGotIt,
  makeUndoHandOver,
  makeUndoReady,
  makeUndoRoasted,
  makeWallets,
  makeWarnPhones,
  makeWasItAllRight,
  makeWatchTablets,
  makeWebLinks,
  makeWhatEnded,
  makeWhatIsSoon,
  makeWholesaleAccounts,
  makeWholesaleBills,
  makeWholesaleClock,
  makeWholesaleOrders,
  makeWholesalePages,
  makeWouldLike,
  makeWriteToUs,
  type NoticeSender,
  type PaymentGateway,
  type PayoutGateway,
  type PhoneCaller,
  type Pictures,
  type ReceiptReader,
  type RegularOffer,
  type SalesSystems,
  type SavedCards,
  type Secrets,
  type Sheets,
  type ShippingLabels,
  type TheirStore,
  type WalletCards,
  type WebPages,
} from "@eightblocks/core";
import { regularTerms } from "@eightblocks/words";
import { type AwilixContainer, asFunction, asValue, createContainer, InjectionMode } from "awilix";
import type { Config } from "./config";
import { type Limits, makeLimits } from "./limits";
import { makeLiveCard, makeLiveRoom } from "./mail/live-room";
import { makeEndNotes, makeSendMail } from "./mail/mail-room";
import { toSomebody } from "./mail/nobody";
import { makeSendRegularNote } from "./mail/regular-note";
import { makeWalletRoom } from "./mail/wallet-room";
import { makeRingAlarm } from "./ring-alarm";
import { makeSignInEvents } from "./sign-in-events";
import { withTestLabels } from "./test-labels";
import { makeNoteMistake, makeNoteSilence, makeWatch, makeWorkerRuns } from "./watch";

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
  readonly payouts: PayoutGateway;
  readonly savedCards: SavedCards;
  readonly labels: ShippingLabels;
  readonly mailbox: EmailSender;
  readonly files: FileStore;
  readonly pictures: Pictures;
  readonly alarm: Alarm;
  readonly geocoder: Geocoder;
  readonly theirStore: TheirStore;
  readonly sheets: Sheets;
  readonly labelReader: LabelReader;
  readonly receiptReader: ReceiptReader;
  readonly letterBox: LetterBox;
  readonly salesSystems: SalesSystems;
  readonly bankFeed: BankFeed;
  readonly phone: PhoneCaller;
  /** What a phone shows on its lock screen. */
  readonly notices: NoticeSender;
  /** Cards for the wallets of phones. */
  readonly walletCards: WalletCards;
  readonly webPages: WebPages;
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
  callCounter: ({ database }: Pick<Outside, "database">) => makeCallCounter(database),
  limits: makeLimits,

  pages: makePages,

  // Signing in
  signInEvents: makeSignInEvents,
  signIn: ({ config, clock, signInEvents, signInPlugins, limits }: SignInDeps) =>
    makeSignIn(
      {
        databaseUrl: config.databaseUrl,
        webUrl: config.webUrl,
        secret: config.authSecret,
        google: config.google ?? undefined,
        apple: config.apple ?? undefined,
        androidKeys: config.androidKeys,
        now: () => clock.now(),
        roomOf: limits.roomOf,
        ...(signInPlugins ? { plugins: signInPlugins } : {}),
      },
      signInEvents,
    ),

  // A person with an account
  me: makeMe,
  goodbye: makeGoodbye,
  // Only in the app: the coffee at home, and the phones that show our notices
  homeShelf: makeHomeShelf,
  phones: makePhones,

  // What we do ourselves
  ourStaff: makeOurStaff,
  ourPeople: makeOurPeople,
  ourLetters: makeOurLetters,
  ourListings: makeOurListings,
  ourShops: makeOurShops,
  ourFees: makeOurFees,
  ourDiscount: makeOurDiscount,
  ourPoints: makeOurPoints,
  ourSwitches: makeOurSwitches,
  ourBooks: makeOurBooks,
  ourCities: makeOurCities,
  ourTerms: makeOurTerms,
  preparedShops: makePreparedShops,
  noteLook: makeNoteLook,
  lookAtHandRefund: makeLookAtHandRefund,
  refundByHand: makeRefundByHand,
  refundOtherWay: makeRefundOtherWay,
  settleDisagreement: makeSettleDisagreement,
  ourStops: makeOurStops,
  ourDisputes: makeOurDisputes,
  sendDispute: makeSendDispute,
  ourBoxes: makeOurBoxes,

  // Points
  pointsJobs: makePointsJobs,
  invites: makeInvites,
  gifts: makeGifts,
  giftDays: makeGiftDays,
  /** The words beside the button that begins a regular order stand in one place, also for the server that keeps them. */
  saysRegular: () => (offer: RegularOffer) => regularTerms(offer),
  regularTurns: makeRegularTurns,
  regulars: makeTheirRegulars,

  // Businesses that buy 5 lb bags (docs/WHOLESALE.md)
  companies: makeCompanies,
  wholesaleAccounts: makeWholesaleAccounts,
  wholesaleOrders: makeWholesaleOrders,
  businessRegulars: makeBusinessRegulars,
  wholesaleBills: makeWholesaleBills,
  wholesaleClock: makeWholesaleClock,
  wholesalePages: makeWholesalePages,

  // Buying
  quoteCommission: makeQuoteCommission,
  lookAtBag: makeLookAtBag,
  startCheckout: makeStartCheckout,
  settlePayment: makeSettlePayment,
  pay: makePay,
  letPaymentGo: makeLetPaymentGo,
  closeUnfinished: makeCloseUnfinished,
  followPayments: makeFollowPayments,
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
  buyItAgain: makeBuyItAgain,
  findOrders: makeFindOrders,
  sendRefund: makeSendRefund,
  settleRefund: makeSettleRefund,

  // Somebody is at the counter
  lookAtHere: makeLookAtHere,
  sayHere: makeSayHere,
  answerHere: makeAnswerHere,
  sayGotIt: makeSayGotIt,
  friendPickup: makeFriendPickup,
  lockScreens: makeLockScreens,
  wallets: makeWallets,
  nameForCounter: makeNameForCounter,
  undoGotIt: makeUndoGotIt,
  endArrivals: makeEndArrivals,

  // An order, for the shop
  roasted: makeRoasted,
  undoRoasted: makeUndoRoasted,
  moveRoast: makeMoveRoast,
  cancelRoast: makeCancelRoast,
  cannotMake: makeCannotMake,
  markReady: makeMarkReady,
  undoReady: makeUndoReady,
  handOverMany: makeHandOverMany,
  atCounter: makeAtCounter,
  hideName: makeHideName,
  sayNewTime: makeSayNewTime,
  askLater: makeAskLater,
  roastEarly: makeRoastEarly,
  otherDays: makeOtherDays,
  handOver: makeHandOver,
  undoHandOver: makeUndoHandOver,
  fromShelf: makeFromShelf,
  printLabels: makePrintLabels,
  cancelLabel: makeCancelLabel,
  refundLabel: makeRefundLabel,
  buyLabel: makeBuyLabel,
  boxNews: makeBoxNews,
  boxMeasured: makeBoxMeasured,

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

  // The shelf of a shop
  addCoffee: makeAddCoffee,
  changeCoffee: makeChangeCoffee,
  setCoffeeState: makeSetCoffeeState,
  deleteCoffee: makeDeleteCoffee,
  sortCoffees: makeSortCoffees,
  saveSize: makeSaveSize,
  deleteSize: makeDeleteSize,
  setReadyBags: makeSetReadyBags,
  saveRecipe: makeSaveRecipe,
  deleteRecipe: makeDeleteRecipe,
  setCoffeePhotos: makeSetCoffeePhotos,
  changeMany: makeChangeMany,
  saveSet: makeSaveSet,
  saveGood: makeSaveGood,
  deleteGood: makeDeleteGood,
  wouldLike: makeWouldLike,
  readLabel: makeReadLabel,
  importFromStore: makeImportFromStore,
  importFromFile: makeImportFromFile,
  lookAtImport: makeLookAtImport,
  setImportColumns: makeSetImportColumns,
  finishImport: makeFinishImport,
  fetchTheirPicture: makeFetchTheirPicture,
  cutOutBags: makeCutOutBags,
  setStore: makeSetStore,
  answerStoreChange: makeAnswerStoreChange,

  // Its days, its place and its page
  saveRoastDay: makeSaveRoastDay,
  stopRoastDay: makeStopRoastDay,
  addExtraRoast: makeAddExtraRoast,
  lookAtMove: makeLookAtMove,
  lookAtDaysOff: makeLookAtDaysOff,
  addDaysOff: makeAddDaysOff,
  deleteDaysOff: makeDeleteDaysOff,
  saveMachine: makeSaveMachine,
  savePlace: makeSavePlace,
  savePage: makeSavePage,
  chooseLinkName: makeChooseLinkName,
  addOwnCustomers: makeAddOwnCustomers,

  // Its team
  invite: makeInvite,
  inviteAgain: makeInviteAgain,
  takeInviteBack: makeTakeInviteBack,
  askForInvite: makeAskForInvite,
  lookAtWelcome: makeLookAtWelcome,
  acceptWelcome: makeAcceptWelcome,
  changeMember: makeChangeMember,
  removeMember: makeRemoveMember,
  setAlerts: makeSetAlerts,
  answerAccessRequest: makeAnswerAccessRequest,
  handOverRoastery: makeHandOverRoastery,
  confirmHandOver: makeConfirmHandOver,
  cancelHandOver: makeCancelHandOver,

  // The phones of its team, and what belongs to the shop and to nobody
  teamPhones: makeTeamPhones,
  shopDevices: makeShopDevices,
  webLinks: makeWebLinks,
  takeOffShelf: makeTakeOffShelf,
  hands: makeHands,
  browserPages: makeBrowserPages,
  watchTablets: makeWatchTablets,
  remindLabels: makeRemindLabels,
  warnPhones: makeWarnPhones,

  // Its money
  planPayouts: makePlanPayouts,
  tellLatePayouts: makeTellLatePayouts,
  sendPayout: makeSendPayout,
  sendPayoutAgain: makeSendPayoutAgain,
  payoutNews: makePayoutNews,
  shopAccountNews: makeShopAccountNews,

  // Our own money: the books against theirs, and disputes at banks
  closeDays: makeCloseDays,
  askForLostNews: makeAskForLostNews,
  disputeNews: makeDisputeNews,
  askAboutDisputes: makeAskAboutDisputes,

  // The owner's numbers
  lookAtNumbers: lookWith,
  numbersTyping: makeNumbersTyping,
  numbersGreen: makeNumbersGreen,
  numbersPaying: makeNumbersPaying,
  numbersSending: makeNumbersSending,
  numbersJobs: makeNumbersJobs,
  connections: makeConnections,
  ownCustomers: makeOwnCustomers,
  letters: makeLetters,
  sendRegularNote: makeSendRegularNote,

  // From a page to a shop, and away again
  startClaim: makeStartClaim,
  claimByEmail: makeClaimByEmail,
  claimByPhone: makeClaimByPhone,
  ringShop: makeRingShop,
  ringWhenDue: makeRingWhenDue,
  typeClaimCode: makeTypeClaimCode,
  lookForWord: makeLookForWord,
  claimForPerson: makeClaimForPerson,
  decideClaim: makeDecideClaim,
  closeClaims: makeCloseClaims,
  suggestRoastery: makeSuggestRoastery,
  saveBusiness: makeSaveBusiness,
  sendLicense: makeSendLicense,
  signAgreement: makeSignAgreement,
  openBankForm: makeOpenBankForm,
  askToOpen: makeAskToOpen,
  answerOpening: makeAnswerOpening,
  decidePaper: makeDecidePaper,
  openShops: makeOpenShops,
  askWhoMaySell: makeAskWhoMaySell,
  whatIsSoon: makeWhatIsSoon,
  askDetails: makeAskDetails,
  answerDetails: makeAnswerDetails,
  giveNotice: makeGiveNotice,
  takeNoticeBack: makeTakeNoticeBack,
  finishLeaving: makeFinishLeaving,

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
  reopenBatch: makeReopenBatch,
  chooseAfterStop: makeChooseAfterStop,

  // Talking with us
  writeToUs: makeWriteToUs,
  wasItAllRight: makeWasItAllRight,
  shopWrites: makeShopWrites,
  sendPicture: makeSendPicture,
  sendPaper: makeSendPaper,

  // What happens without anybody pressing a button
  closeUnfinishedPostage: makeCloseUnfinishedPostage,
  closeRoasts: makeCloseRoasts,
  askWhoForgot: makeAskWhoForgot,
  endHolds: makeEndHolds,
  closeChoices: makeCloseChoices,
  remindPickups: makeRemindPickups,
  askAboutLateBoxes: makeAskAboutLateBoxes,
  askAboutSilentBoxes: makeAskAboutSilentBoxes,
  giveBackOldLabels: makeGiveBackOldLabels,
  checkAddressLater: makeCheckAddressLater,
  closeShopQuestions: makeCloseShopQuestions,
  closeQuietReports: makeCloseQuietReports,
  ringLateAnswers: makeRingLateAnswers,
  followUpStops: makeFollowUpStops,
  tidyUploads: makeTidyUploads,
  pauses: makePauses,
  tidyTestOrders: makeTidyTestOrders,
  sampleShop: ({
    config,
    unit,
    clock,
  }: Pick<Outside, "config" | "clock"> & { readonly unit: ReturnType<typeof makePostgresUnit> }) =>
    makeSampleShop({ unit, clock, reviewers: config.appReview?.people ?? [] }),
  openRoastsAhead: makeOpenRoastsAhead,
  lookAtStores: makeLookAtStores,

  // Asking, without buying
  askToBeTold: makeAskToBeTold,
  follow: makeFollow,
  hearAbout: makeHearAbout,
  followByEmail: makeFollowByEmail,
  reportConcern: makeReportConcern,
  reportListing: makeReportListing,
  seeListing: makeSeeListing,
  stops: makeStops,
  tellPeopleInTheMorning: makeTellPeopleInTheMorning,
  tellOrdersOfTheDay: makeTellOrdersOfTheDay,
  tellShops: makeTellShops,
  tellListings: makeTellListings,
  mailCameBack: makeMailCameBack,

  // What keeps the place in order
  postagePrices: makePostagePrices,
  remindUs: makeRemindUs,
  standings: makeStandings,
  ourExcuses: makeOurExcuses,
  shopWords: makeShopWords,
  tidyUp: makeTidyUp,
  whatEnded: makeWhatEnded,
  noteSilence: makeNoteSilence,
  ourMistakes: makeOurMistakes,
  noteMistake: makeNoteMistake,
  watch: makeWatch,
  workerRuns: makeWorkerRuns,

  // What the worker needs
  outboxQueue: ({ database }: Pick<Outside, "database">) => makeOutboxQueue(database),
  jobBoard: ({ database }: Pick<Outside, "database">) => makeJobBoard(database),
  sendMail: makeSendMail,
  endNotes: makeEndNotes,
  liveRoom: makeLiveRoom,
  liveCard: makeLiveCard,
  walletRoom: makeWalletRoom,
  ringAlarm: makeRingAlarm,
};

interface SignInDeps {
  readonly config: Config;
  readonly clock: Clock;
  readonly signInEvents: ReturnType<typeof makeSignInEvents>;
  readonly limits: Limits;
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
  const mailbox = toSomebody(outside.mailbox, outside.config);
  const labels = withTestLabels(outside.labels, outside.config.webUrl);
  for (const [name, value] of Object.entries({ ...outside, mailbox, labels }))
    container.register(name, asValue(value));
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
