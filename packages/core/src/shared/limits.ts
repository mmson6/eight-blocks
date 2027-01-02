// How long, how often and how large: every number of ours that a sentence names, too. The rule and the sentence both take it from here, so they
// cannot say two different things, and another answer from Mike is one line. Amounts and rates are not here: they stand in the database.

// ---- Signing in, and links from an email ----

/** A code from an email: so long, and so many tries (docs/JOBS_AND_MESSAGES.md, part 6). */
export const CODE_MINUTES = 10;
export const CODE_TRIES = 5;
/** The code that we read out on the phone to whoever claims a page. */
export const CLAIM_CODE_MINUTES = 15;
/** The link for a guest who looks for an order. */
export const FIND_LINK_HOURS = 24;
/** An invite to the team of a shop (Web 5.21). */
export const INVITE_DAYS = 7;
/** The button in our email about a page that we typed. After that we delete what we typed. */
export const PREPARED_DAYS = 14;
/** The link in the email with a copy of the data. */
export const COPY_DAYS = 7;
/** So long the old address can say "that was not me" (Web 5.44). */
export const TAKE_EMAIL_BACK_DAYS = 7;
/** An order can still be reported so long after it is over. Then nobody needs its name anymore. */
export const FORGET_AFTER_DAYS = 14;
/** So long a browser remembers whose link was opened. */
export const INVITE_KEPT_DAYS = 30;

// ---- An order ----

/** So long a press can be taken back. Nobody hears of it before. */
export const UNDO_MINUTES = 10;
/** So long somebody can take back that an order of a business went out. */
export const UNDO_OUT_MINUTES = 10;
/** How long a tap may have waited on a device without a signal. */
export const OLDEST_TAP_HOURS = 72;
/** Two days are enough to read an email, and short enough that nobody waits for nothing. */
export const ANSWER_HOURS = 48;
/** On this morning the shop hears of a bag that nobody has picked up, if somebody there wants to (Web 9.4). */
export const TELL_SHOP_ON_DAY = 3;
/** They say that it is still not right: we ask once more after so long. */
export const TWICE_AFTER_DAYS = 4;
/**
 * After the hold the shop keeps the bag this much longer. The customer can still come for it, or have it mailed once. Then the shop may do with
 * it what it wants.
 */
export const KEEP_AFTER_HOLD_DAYS = 7;
/** Somebody is at the counter, and the door is still closed: "We open in 5 minutes". */
export const OPENS_IN_MINUTES = 5;
/** A tablet rings alone for so long. Then the phones of the team ring, too. */
export const TABLET_ALONE_MINUTES = 1;
/** So long a bank needs until the money is there. We tell the customer the last day. */
export const BANK_FIRST_DAY = 5;
export const BANK_DAYS = 10;
/** We know the roasts of four weeks. */
export const KNOWN_DAYS = 28;
/** With so many days of coffee left at home we write, if a roast is still in time. */
export const SAY_IT_DAYS_BEFORE = 3;
/** A week with a new coffee, then the question. For three more mornings it lets other news go first. */
export const ASK_AFTER_DAYS = 7;

// ---- Something is wrong ----

/** What stays with a report that nobody answered. */
export const REPORT_WAITS_DAYS = 7;
/** "Ask us to look again", and a shop that disagrees: somebody else reads all of it within so many working days (Web 3.16). */
export const SECOND_LOOK_DAYS = 2;
/** So long after the decision a shop can say that it was different. */
export const DISAGREE_DAYS = 14;
/** So long people can choose after a roast was stopped. After a safety stop the money goes back on the next day. */
export const CHOOSE_DAYS = { quality: 7, safety: 1 } as const;
/** So long the warning stands at the top of the shop's page (docs/PROBLEMS.md, part 4). */
export const WARNING_DAYS = 30;
/** Reports of one customer count together for so long. */
export const REPORTS_COUNT_DAYS = 90;

// ---- A shop ----

/** Between our letter and the first day of a higher fee or a new agreement (Web 5.27, 6.7, 10.13). */
export const NOTICE_DAYS = 30;
/** So much longer an old license counts here once its renewal is paid **(proposed)**. */
export const RECEIPT_DAYS = 30;
/** A break without a last day: after so many days we ask once whether it is meant. */
export const REMIND_PAUSED_AFTER_DAYS = 3;
/** The days that count for how well a shop does. */
export const SCORE_DAYS = 30;
/** So often a shop writes to its followers in thirty days. */
export const NEWS_IN_30_DAYS = 2;
/** A shop with more roast days than this in its week writes to a follower once a week. */
export const TELL_BEFORE_EACH = 2;
/** "It is me" on a tablet: so long, and so often in that time. */
export const ITS_ME_MINUTES = 10;
export const ITS_ME_ASKS = 3;
/** A picture or a receipt, and a list as a file (docs/JOBS_AND_MESSAGES.md, part 6). */
export const LARGEST_FILE_MB = 10;
export const LARGEST_SHEET_MB = 20;

// ---- The numbers of an owner ----

/** Fewer weeks say nothing about the next ones. */
export const MIN_WEEKS = 4;
/** How far the plan for the bank and the calendar of a shop go: on one page. */
export const PLAN_WEEKS = 10;
/** "Not now" keeps a thing away for so long. */
export const NOT_NOW_DAYS = 28;
/** So far back a shop system lets a new app look, and more is not needed: older weeks come in as a file. */
export const SHOWN_DAYS = 60;
/** The tax office can ask for a receipt for a long time. */
export const KEEP_RECEIPTS_YEARS = 7;
/** Before the last day for the sales tax, for green coffee, and before a date of the season (Web 16.13). */
export const TELL_TAX_DAYS = 10;
export const TELL_GREEN_DAYS = 7;
export const SEASON_NOTICE_DAYS = 14;

// ---- Cafés and offices ----

/** Cafés and offices buy bags of five pounds, and no others. */
export const BAG_LB = 5;
/** A roaster hears about an event so long before the roast. */
export const EVENT_NOTICE_DAYS = 7;
/** We remind by ourselves so many days after the due day. The roaster can send one more itself, but not every day. */
export const REMIND_LATE_DAYS = [3, 10] as const;
export const REMIND_AGAIN_DAYS = 3;
/** A bill of ours that is so late: nothing new can be ordered until it is paid, and one of us calls. */
export const STOP_LATE_DAYS = 14;
/** A resale certificate is renewed after so long. */
export const CERTIFICATE_YEARS = 3;

// ---- Points ----

/** We write so many days before any would go. */
export const POINTS_WARN_DAYS = 30;
