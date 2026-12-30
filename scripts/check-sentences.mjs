// Some sentences hold a number of a rule, in words that read well: "It works for a week." The number stands in the rule, the sentence
// somewhere else. Here is written down which belong together. Whoever changes the number is told which sentences to write anew, and
// whoever changes a sentence says it here, too. A number that we can change ourselves on page 10.16 is never typed: a page gets it with
// what it shows (`CityPromises`).
// Run with `pnpm lint`. Exits 1 and lists what does not fit.

import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const CORE = "packages/core/src";
const USE = `${CORE}/use-cases`;
const MAIL = "packages/emails/src";
const WORDS = "packages/words/src";
const WEB = "apps/web/src";
const APP = "apps/web/app";
const SHOP = `${APP}/roaster/[slug]`;
const PHONE = "apps/mobile/src";
const TABLET = "apps/roasters/src";

/** The file of the rule, its name ("HERE.opensIn" is a line of an object), what it is now, and the files with the sentences about it. */
const RULES = [
  [
    "packages/adapters/src/auth/sign-in.ts",
    "CODE_MINUTES",
    "10",
    {
      [`${WEB}/account/sign-in-form.tsx`]: [
        "A code works for 10 minutes and 5 tries.",
        "They work for 10 minutes.",
      ],
      [`${WEB}/claim/prove.tsx`]: ["A code works for 10 minutes and 5 tries."],
      [`${WEB}/ours/sign-in.tsx`]: ["A code works for 10 minutes and 5 tries.", "They work for 10 minutes."],
      [`${MAIL}/account.ts`]: ["It works for 10 minutes. If you did not ask for it, ignore this email."],
    },
  ],
  [
    "packages/adapters/src/auth/sign-in.ts",
    "CODE_TRIES",
    "5",
    {
      [`${WEB}/account/sign-in-form.tsx`]: ["A code works for 10 minutes and 5 tries."],
      [`${WEB}/claim/prove.tsx`]: ["A code works for 10 minutes and 5 tries."],
      [`${WEB}/ours/sign-in.tsx`]: ["A code works for 10 minutes and 5 tries."],
    },
  ],
  [
    `${USE}/joining/claims.ts`,
    "CLAIM_CODE_MINUTES",
    "15",
    {
      [`${WEB}/claim/code-form.tsx`]: ["They work for 15 minutes."],
      [`${MAIL}/joining.ts`]: ["It works for 15 minutes."],
    },
  ],
  [
    `${USE}/shop/team.ts`,
    "INVITE_DAYS",
    "7",
    {
      [`${WEB}/team/team-page.tsx`]: ["It works for a week."],
      [`${WEB}/team/join.tsx`]: ["An invite works for a week."],
      [`${MAIL}/joining.ts`]: ["The button works for 7 days.", "The invite works for 7 days."],
      [`${TABLET}/settings/invite.tsx`]: ["for seven days."],
      [`${TABLET}/start/invited.tsx`]: ["It worked for a week."],
      [`${WORDS}/team-notices.ts`]: ["Nobody opened it in its week."],
    },
  ],
  [
    `${USE}/ours/prepared.ts`,
    "PREPARED_DAYS",
    "14",
    { [`${APP}/prepared/[link]/page.tsx`]: ["It works for two weeks."] },
  ],
  [
    `${USE}/account/goodbye.ts`,
    "COPY_DAYS",
    "7",
    {
      [`${WEB}/account/details.tsx`]: ["The link works for 7 days."],
      [`${WEB}/ours/customer-steps.tsx`]: ["It works for 7 days, and only for them."],
      [`${WORDS}/policies.ts`]: ["and the link works for 7 days."],
      [`${PHONE}/you/data-copy.tsx`]: ["The link in the email works for 7 days."],
    },
  ],
  [
    `${USE}/account/goodbye.ts`,
    "FORGET_AFTER_DAYS",
    "14",
    {
      [`${APP}/account/delete/page.tsx`]: ["it until 14 days after", "them until 14 days after the last one"],
      [`${WORDS}/policies.ts`]: ["its name and address go 14 days after it arrives"],
    },
  ],
  [
    `${USE}/account/me.ts`,
    "TAKE_EMAIL_BACK_DAYS",
    "7",
    { [`${MAIL}/account.ts`]: ["press the button within 7 days and we change it back"] },
  ],
  [
    "packages/backend/src/mail/order-mails.ts",
    "FIND_LINK_HOURS",
    "24",
    {
      [`${WEB}/orders/find-form.tsx`]: ["It works for 24 hours."],
      [`${MAIL}/orders.ts`]: ["It works for 24 hours.", "They work for 24 hours."],
    },
  ],
  [
    `${USE}/orders/clock.ts`,
    "TWICE_AFTER_DAYS",
    "4",
    { [`${MAIL}/orders.ts`]: ["we ask you once more in four days"] },
  ],
  [
    `${USE}/orders/clock.ts`,
    "ANSWER_HOURS",
    "48",
    {
      [`${WEB}/orders/choice-form.tsx`]: ["No answer until two days after it is back?"],
      [`${PHONE}/orders/choice.tsx`]: ["No answer until two days after it is back?"],
    },
  ],
  [
    `${USE}/orders/clock.ts`,
    "TELL_SHOP_ON_DAY",
    "3",
    {
      [`${WEB}/team/team-page.tsx`]: ["Pickup waiting 3 days"],
      [`${WORDS}/team-notices.ts`]: ["waited for three days"],
    },
  ],
  [
    `${USE}/orders/money-back.ts`,
    "BANK_DAYS",
    "10",
    {
      [`${WEB}/orders/choice-form.tsx`]: ["arrives in 5 to 10 days", "in 5 to 10 days"],
      [`${WEB}/orders/report-page.tsx`]: ["in 5 to 10 days."],
      [`${WEB}/orders/problem-forms.tsx`]: ["5 to 10 days"],
      [`${WEB}/orders/stop-page.tsx`]: ["in 5 to 10 days"],
      [`${MAIL}/orders.ts`]: ["in 5 to 10 days"],
      [`${MAIL}/gifts.ts`]: ["in 5 to 10 days"],
      [`${PHONE}/orders/choice.tsx`]: ["arrives in 5 to 10 days", "in 5 to 10 days", "5 to 10 days"],
      [`${PHONE}/orders/stopped.tsx`]: ["In 5 to 10 days"],
      [`${PHONE}/problems/report.tsx`]: ["in 5 to 10 days."],
      [`${PHONE}/problems/wants.tsx`]: ["5 to 10 days"],
    },
  ],
  [
    `${CORE}/orders/transitions.ts`,
    "UNDO_MINUTES",
    "10",
    {
      [`${WEB}/work/roast-plan.tsx`]: ["here ten minutes later"],
      [`${WEB}/work/roasted.tsx`]: ["The customers get their email ten minutes later."],
      [`${WEB}/ours/rules/cities.tsx`]: ["10 minutes to undo"],
      [`${TABLET}/taps/undo-time.ts`]: ["UNDO_MS = 10 * 60_000"],
      [`${TABLET}/roast/all-roasted.tsx`]: [
        "in ten minutes that theirs is roasted.",
        "about it in ten minutes. Until then you can take it back.",
      ],
      [`${TABLET}/roast/weigh.tsx`]: ["everybody hears it ten minutes later."],
      [`${TABLET}/settings/help.tsx`]: ["For ten minutes you can take it back at the roast"],
    },
  ],
  [
    `${CORE}/orders/transitions.ts`,
    "KEEP_AFTER_HOLD_DAYS",
    "7",
    {
      [`${WEB}/ours/rules/cities.tsx`]: ["the 7 days a bag still waits after its hold"],
      [`${WEB}/orders/order-words.ts`]: ["kept it for one more week"],
      [`${WORDS}/team-notices.ts`]: ["You keep it for seven more days."],
    },
  ],
  [
    `${USE}/problems/report.ts`,
    "REPORT_WAITS_DAYS",
    "7",
    {
      [`${WEB}/orders/report-page.tsx`]: ["Without one we close it after a week"],
      [`${PHONE}/problems/report.tsx`]: ["Without one we close it after a week"],
    },
  ],
  [
    `${CORE}/problems/answer-by.ts`,
    "SECOND_LOOK_HOURS",
    "16",
    {
      [`${WEB}/work/one-problem.tsx`]: ["A person reads both sides again within 2 working days"],
      [`${APP}/orders/[number]/report/[id]/again/page.tsx`]: ["and answers within 2 working days"],
      [`${SHOP}/problems/[id]/disagree/page.tsx`]: ["A person reads both sides again within 2 working days."],
      [`${MAIL}/problems.ts`]: ["answers within 2 working days"],
      [`${TABLET}/problems/disagree.tsx`]: ["A person reads both sides again within two working days."],
      [`${TABLET}/problems/one.tsx`]: ["A person reads both sides again within two working days"],
    },
  ],
  [
    `${USE}/problems/shop-side.ts`,
    "DISAGREE_DAYS",
    "14",
    {
      [`${WEB}/work/disagree-form.tsx`]: ["The 14 days for this are over."],
      [`${MAIL}/problems.ts`]: ["You have 14 days to disagree."],
      [`${TABLET}/problems/disagree.tsx`]: ["More than two weeks have passed, so this one is closed."],
    },
  ],
  [
    `${USE}/problems/stops.ts`,
    "CHOOSE_DAYS",
    "{ quality: 7, safety: 1 }",
    { [`${MAIL}/problems.ts`]: ["If we hear nothing for a day, your customers can take their money back."] },
  ],
  [
    `${USE}/problems/stops.ts`,
    "WARNING_DAYS",
    "30",
    {
      [`${WEB}/ours/stop.tsx`]: ["stays on the page of the roastery for its 30 days"],
      [`${WEB}/ours/stop-roast.tsx`]: ["Everybody can read the warning, for 30 days"],
    },
  ],
  [
    `${CORE}/pricing/fee-change.ts`,
    "NOTICE_DAYS",
    "30",
    {
      [`${WEB}/team/leave-form.tsx`]: ["with 30 days’ notice and no fee"],
      [`${WEB}/setup/agreement-form.tsx`]: [
        "We write 30 days before that ends",
        "We write 30 days before. A higher fee never starts sooner.",
        "30 days’ notice from either side",
      ],
      [`${WEB}/ours/rules/cities.tsx`]: [
        "30 days before a higher fee",
        "30 days later this number can change",
        "hears it 30 days earlier",
      ],
      [`${WEB}/ours/rules/fees.tsx`]: [
        "30 days after our letters",
        "so it begins 30 days after our letters at the earliest",
        "A higher rate needs 30 days",
      ],
      [`${WEB}/ours/rules/terms.tsx`]: ["30 days before", "30 days after our letters"],
      [`${WEB}/ours/rules/agreement.tsx`]: ["at least 30 days from now", "30 days after our letters"],
      [`${WEB}/ours/shops/steps.tsx`]: ["New orders end 30 days after our letter"],
      [`${WEB}/ours/shops/plan.tsx`]: ["at the earliest, 30 days after our letter"],
      [`${APP}/for-roasteries/page.tsx`]: ["30 days’ notice, no fee"],
      [`${WORDS}/shops.ts`]: ["The owner hears it 30 days before."],
      [`${WORDS}/policies.ts`]: [
        "If they become worth less, or end sooner, we write to you 30 days before.",
        "We write to everybody with an account 30 days before",
        "We write to you 30 days before.",
      ],
      [`${MAIL}/joining.ts`]: ["We write 30 days before that ends."],
    },
  ],
  [
    `${CORE}/wholesale/bill.ts`,
    "STOP_LATE_DAYS",
    "14",
    {
      [`${WEB}/frames/business.tsx`]: ["is more than two weeks late"],
      [`${WEB}/business/order-sheet.tsx`]: ["An invoice is more than two weeks late."],
      [`${WEB}/business/event-form.tsx`]: ["An invoice is more than two weeks late."],
      [`${WEB}/wholesale/account-steps.tsx`]: ["Their invoice with us is more than two weeks late."],
      [`${WORDS}/policies.ts`]: [
        "When an invoice of ours is two weeks late, new orders wait until it is paid.",
      ],
    },
  ],
  [
    `${CORE}/wholesale/bill.ts`,
    "REMIND_LATE_DAYS",
    "[3, 10] as const",
    { [`${WEB}/wholesale/bills.tsx`]: ["by ourselves 3 and 10 days after the due day"] },
  ],
  [
    `${CORE}/wholesale/bill.ts`,
    "REMIND_AGAIN_DAYS",
    "3",
    {
      [`${WEB}/wholesale/bills.tsx`]: ["You can send one more every three days."],
      [`${WEB}/wholesale/bill-steps.tsx`]: ["They had one less than three days ago."],
    },
  ],
  [
    `${CORE}/wholesale/bags.ts`,
    "EVENT_NOTICE_DAYS",
    "7",
    {
      [`${WEB}/business/event-form.tsx`]: [
        "The roaster needs a week before the roast.",
        "a week before the roast",
      ],
    },
  ],
  [
    `${CORE}/regular/rhythm.ts`,
    "KNOWN_DAYS",
    "28",
    { [`${WEB}/business/event-form.tsx`]: ["Roast days are known four weeks ahead."] },
  ],
  [
    `${CORE}/shared/certificate.ts`,
    "CERTIFICATE_MONTHS",
    "36",
    {
      [`${WEB}/business/details.tsx`]: ["It counts for three years."],
      [`${WEB}/wholesale/account-steps.tsx`]: [
        "Their certificate is older than three years.",
        "It counts for three years.",
      ],
      [`${WEB}/numbers/buyer-form.tsx`]: ["It counts for three years."],
      [`${SHOP}/tax/page.tsx`]: ["every three years it has to be a new one"],
      [`${MAIL}/wholesale.ts`]: [
        "A certificate counts for three years.",
        "A resale certificate counts for three years",
      ],
    },
  ],
  [
    `${CORE}/quality/scorecard.ts`,
    "SCORE_DAYS",
    "30",
    {
      [`${WEB}/customers/scorecard.tsx`]: ["until every goal of the last 30 days is met", "Last 30 days,"],
      [`${MAIL}/shops.ts`]: ["As soon as the last 30 days meet every goal", "The last 30 days are fine."],
    },
  ],
  [
    `${CORE}/directory/shop-news.ts`,
    "NEWS_IN_30_DAYS",
    "2",
    {
      [`${WEB}/customers/news.tsx`]: [
        "You have written twice in 30 days already.",
        "You wrote twice in 30 days",
      ],
    },
  ],
  [
    `${CORE}/directory/followers.ts`,
    "TELL_BEFORE_EACH",
    "2",
    {
      [`${WEB}/account/email-topics.tsx`]: ["At most two a week from one roaster"],
      [`${APP}/account/following/page.tsx`]: ["at most twice a week for one roaster"],
      [`${PHONE}/me/notice-settings.tsx`]: ["At most two a week from one roaster"],
    },
  ],
  [
    `${USE}/telling/morning.ts`,
    "ASK_AFTER_DAYS",
    "7",
    {
      [`${WEB}/work/problems.tsx`]: ["We ask a week after somebody’s first bag of a coffee"],
      [`${WEB}/account/email-topics.tsx`]: ["A week after a coffee that is new to you"],
      [`${WEB}/orders/order-words.ts`]: ["In a week we ask you one question."],
      [`${SHOP}/review/coffees/[id]/page.tsx`]: ["the question we ask a week after an order here"],
      [`${MAIL}/orders.ts`]: ["We ask once for each coffee, a week after you first have it."],
      [`${TABLET}/problems/pattern.tsx`]: ["We ask a week after somebody’s first bag of a coffee"],
    },
  ],
  [
    `${USE}/work/day.ts`,
    "REMIND_PAUSED_AFTER_DAYS",
    "3",
    {
      [`${WEB}/work/pause-form.tsx`]: ["We remind you after 3 days"],
      [`${TABLET}/settings/pause.tsx`]: ["We remind you after three days"],
    },
  ],
  [
    `${CORE}/directory/license.ts`,
    "RECEIPT_DAYS",
    "30",
    { [`${WEB}/ours/shops/one.tsx`]: ["carries the old one 30 days further"] },
  ],
  [
    `${CORE}/points/invite.ts`,
    "INVITE_KEPT_DAYS",
    "30",
    { [`${APP}/hi/[word]/page.tsx`]: ["For your first order here, within 30 days."] },
  ],
  [
    `${CORE}/business/steps.ts`,
    "NOT_NOW_DAYS",
    "28",
    {
      [`${WEB}/numbers/step-list.tsx`]: ["“Not now” keeps a thing away for four weeks."],
      [`${WORDS}/numbers.ts`]: ["You will not read about it for four weeks."],
    },
  ],
  [
    `${CORE}/business/connected.ts`,
    "SHOWN_DAYS",
    "60",
    { [`${WEB}/numbers/connected.tsx`]: ["the last sixty days"] },
  ],
  [
    `${CORE}/business/forecast.ts`,
    "MIN_WEEKS",
    "4",
    {
      [`${WEB}/numbers/before-first.tsx`]: [
        "After 4 weeks",
        "After four weeks we show what is usual for you",
      ],
      [`${SHOP}/ahead/roasting/page.tsx`]: ["After four weeks we can look ahead"],
      [`${SHOP}/ahead/green/page.tsx`]: ["After four weeks we know how much you use"],
    },
  ],
  [
    `${USE}/numbers/paying.ts`,
    "KEEP_RECEIPTS_YEARS",
    "7",
    {
      [`${WEB}/numbers/send-receipt.tsx`]: ["We keep it for seven years, for the tax office."],
      [`${SHOP}/costs/receipts/[id]/page.tsx`]: ["We keep the picture for seven years, for the tax office."],
      [`${SHOP}/review/sources/everything/route.ts`]: ["under Costs, for seven years"],
      [`${WORDS}/policies.ts`]: ["7 years, or until you delete them"],
      [`${TABLET}/numbers/receipt.tsx`]: ["We keep the picture for seven years, for the tax office."],
    },
  ],
  [
    `${USE}/numbers/jobs.ts`,
    "TELL_TAX_DAYS",
    "10",
    {
      [`${WEB}/numbers/filed-form.tsx`]: ["We remind you ten days before."],
      [`${SHOP}/review/alerts/page.tsx`]: ["Ten days before, and on the last day if you have not filed"],
    },
  ],
  [
    `${USE}/numbers/jobs.ts`,
    "TELL_GREEN_DAYS",
    "7",
    { [`${SHOP}/review/alerts/page.tsx`]: ["Seven days before the last day"] },
  ],
  [
    `${USE}/numbers/open.ts`,
    "PLAN_WEEKS",
    "10",
    {
      [`${SHOP}/ahead/cash/page.tsx`]: ["The next ten weeks"],
      [`${SHOP}/ahead/page.tsx`]: ["each of the next 70 days"],
      [`${TABLET}/numbers/tab.tsx`]: ["we look ten weeks ahead"],
    },
  ],
  [
    `${USE}/send-picture.ts`,
    "LARGEST_FILE",
    "10 * 1024 * 1024",
    {
      [`${WEB}/numbers/send-receipt.tsx`]: ["JPG, PNG or PDF, up to 10 MB."],
      [`${WEB}/browser/paper.tsx`]: ["or a PDF, up to 10 MB."],
      [`${WEB}/browser/photos.tsx`]: ["JPG or PNG, up to 10 MB."],
      [`${WEB}/shelf/new-coffee.tsx`]: ["JPG or PNG, up to 10 MB."],
      [`${WEB}/setup/page-form.tsx`]: ["JPG or PNG, up to 10 MB."],
    },
  ],
  [
    `${USE}/shop/imports.ts`,
    "LARGEST_SHEET",
    "20 * 1024 * 1024",
    {
      [`${WEB}/shelf/import-forms.tsx`]: ["CSV or Excel, up to 20 MB", "This file is over 20 MB."],
      [`${WEB}/numbers/file-forms.tsx`]: ["CSV or Excel, up to 20 MB"],
    },
  ],
  [
    `${CORE}/business/find-steps.ts`,
    "SEASON_NOTICE_DAYS",
    "14",
    {
      [`${SHOP}/ahead/seasons/page.tsx`]: ["Tell me two weeks before each date"],
      [`${SHOP}/review/alerts/page.tsx`]: ["Two weeks before, in the Monday review only"],
    },
  ],
  [
    `${CORE}/problems/handling.ts`,
    "REPORTS_COUNT_DAYS",
    "90",
    {
      [`${WEB}/ours/problems.tsx`]: ["reports in 90 days on, a person looks."],
      [`${WEB}/ours/problem.tsx`]: ["Reports, 90 days"],
      [`${APP}/admin/customers/[id]/page.tsx`]: ["Reports, 90 days"],
      [`${WORDS}/cities.ts`]: ["report in 90 days"],
      [`${WORDS}/ours.ts`]: ["Several reports from this customer in 90 days"],
    },
  ],
  [
    `${USE}/wholesale/bills.ts`,
    "UNDO_OUT_MINUTES",
    "10",
    {
      [`${TABLET}/orders/business.tsx`]: [
        "hears it in ten minutes.",
        "You can take it back for ten minutes.",
      ],
    },
  ],
  [
    `${CORE}/points/points.ts`,
    "POINTS_WARN_DAYS",
    "30",
    {
      [`${PHONE}/you/points.tsx`]: ["We tell you a month before any would go."],
    },
  ],
  [
    `${CORE}/shelf/at-home.ts`,
    "SAY_IT_DAYS_BEFORE",
    "3",
    {
      [`${PHONE}/me/notice-settings.tsx`]: ["About 3 days before"],
      [`${PHONE}/shelf/shelf.tsx`]: ["About three days before, and only if a roast is still in time."],
    },
  ],
  [
    `${CORE}/orders/here.ts`,
    "HERE.opensIn",
    "5 * MINUTE",
    {
      [`${WEB}/work/at-counter.tsx`]: ["We open in 5 minutes"],
      [`${TABLET}/counter/ring.tsx`]: ["We open in 5 minutes", "In 5 min"],
      [`${TABLET}/out/notice-buttons.ts`]: ["We open in 5 minutes"],
      [`${TABLET}/today/stage.tsx`]: ["We open in 5 minutes"],
      [`${WORDS}/notices.ts`]: ["opens in 5 minutes"],
    },
  ],
  [
    `${CORE}/orders/here.ts`,
    "HERE.tabletAlone",
    "MINUTE",
    {
      [`${WORDS}/team.ts`]: ["If nobody taps the tablet for a minute"],
    },
  ],
  [
    `${USE}/shop/devices.ts`,
    "DEVICE.itsMeMinutes",
    "10",
    {
      [`${TABLET}/team/is-it-you.tsx`]: [
        "will show what you can see, for ten minutes.",
        "That was more than ten minutes ago.",
      ],
      [`${TABLET}/team/its-me.tsx`]: [
        "shows what you can see, for ten minutes.",
        "will show numbers for ten minutes.",
        "they work for ten minutes.",
      ],
      [`${TABLET}/team/this-tablet.tsx`]: ["For numbers and prices, ten minutes"],
      [`${WORDS}/team-notices.ts`]: ["will show numbers for ten minutes."],
      [`${MAIL}/account.ts`]: ["Then it shows what you can see, for ten minutes."],
    },
  ],
  [
    `${USE}/shop/devices.ts`,
    "DEVICE.itsMeAsks",
    "3",
    {
      [`${TABLET}/team/its-me.tsx`]: ["Three times is enough for now. Ask again in ten minutes."],
    },
  ],
  [
    `${USE}/orders/shop.ts`,
    "OLDEST_TAP_HOURS",
    "72",
    {
      [`${TABLET}/taps/missed.tsx`]: ["It was tapped more than three days ago"],
    },
  ],
  [
    `${TABLET}/counter/touch.ts`,
    "DARK_AFTER_MS",
    "120_000",
    {
      [`${TABLET}/start/ring.tsx`]: ["After two minutes it turns dark and quiet"],
    },
  ],
];

const read = new Map();
/** Without line breaks, and without what React needs to keep a space. */
const textOf = (file) => {
  if (!read.has(file))
    read.set(
      file,
      readFileSync(path.join(root, file), "utf8")
        .replace(/\{" "\}/g, " ")
        .replace(/\s+/g, " "),
    );
  return read.get(file);
};
const wrong = [];
let sentences = 0;
for (const [file, name, value, places] of RULES) {
  const [whole, line] = name.split(".");
  const all = new RegExp(`\\bconst ${whole}(?:: [^=]+)? = ([^;]+);`).exec(textOf(file))?.[1];
  const found = line ? new RegExp(`\\b${line}: ([^,]+),`).exec(all ?? "")?.[1] : all;
  const said = Object.entries(places).flatMap(([where, all]) => all.map((s) => `  ${where}: “${s}”`));
  if (found !== value) {
    wrong.push(
      `${file}: ${name} is ${found ?? "gone"}, and these sentences were written for ${value}. Write them anew, then its new value in scripts/check-sentences.mjs:\n${said.join("\n")}`,
    );
  }
  for (const [where, all] of Object.entries(places))
    for (const sentence of all) {
      sentences++;
      if (!textOf(where).includes(sentence))
        wrong.push(
          `${where} does not say “${sentence}” anymore. Does the new sentence still fit ${name} (${value}) of ${file}? Then write it into scripts/check-sentences.mjs`,
        );
    }
}
if (wrong.length > 0) {
  console.error(wrong.join("\n\n"));
  process.exit(1);
}
console.log(`${sentences} sentences say what ${RULES.length} rules do.`);
