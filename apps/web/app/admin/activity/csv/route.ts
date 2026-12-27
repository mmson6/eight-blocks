import { getListingActivity } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { ask } from "../../../../src/server/api";
import { csvFile, fileFor } from "../../../../src/server/csv";

/** The list of whom to call next as a file (Web 10.11). */
export const GET = (request: Request) =>
  fileFor(request, async () => {
    const wish = new URL(request.url).searchParams.get("days");
    const days = wish === "90" || wish === "all" ? wish : "30";
    const page = await ask(getListingActivity, { query: { days } });
    return csvFile(`listing-activity-${days === "all" ? "all" : `${days}-days`}-${page.today}`, [
      [
        "Roastery",
        "Viewed the page",
        "Went to their site",
        "Asked to be told",
        "Chose a joined roaster",
        "Claimed",
        "Last contact",
        "How",
        "What they said",
        "No more emails",
      ],
      ...page.listings.map((l) => [
        l.name,
        l.viewed,
        l.website,
        l.asked,
        l.nearby,
        l.claimedOn,
        l.lastContact?.on ?? null,
        l.lastContact ? (w.CONTACTED[l.lastContact.how] ?? l.lastContact.how) : null,
        l.lastContact?.note ?? null,
        l.saidNo ? "yes" : "no",
      ]),
    ]);
  });
