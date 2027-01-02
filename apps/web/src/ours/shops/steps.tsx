"use client";

import { doForShop, endWithShop, holdShop, type OurShopPage, releaseShop } from "@eightblocks/contracts";
import { isInBusiness, NOTICE_DAYS } from "@eightblocks/core/live";
import { Button, Check, Panel, SmallTitle, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../../browser/api";
import { AskWhy } from "../ask-why";

type Doing = "hold" | "end" | "notice_back" | "free_page" | "come_back";
const CHANGED = "It was changed a moment ago. Load the page again.";

/** "Let orders go on": the way back from our own stop. */
export function LetGoOn({ page: p }: { readonly page: OurShopPage }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <div>
      <Button small look="second" onClick={() => setOpen(true)}>
        Let orders go on
      </Button>
      {open ? (
        <AskWhy
          title="Let orders go on"
          text="New orders are open at once, and the owner gets an email. If a rule stops them for another reason, they stay stopped, and the owner reads why."
          button="Open them"
          onClose={() => setOpen(false)}
          send={async (because) => {
            await askApi(releaseShop, { params: { slug: p.slug }, body: { because } });
            router.refresh();
          }}
          says={(error) => (error.code === "changed_meanwhile" ? CHANGED : null)}
        />
      ) : null}
    </div>
  );
}

/** Stopping new orders, ending the work with a shop, and the ways back (docs/FLOWS.md, part 7). */
export function IfItGoesWrong({ page: p, mayAll }: { readonly page: OurShopPage; readonly mayAll: boolean }) {
  const router = useRouter();
  const [doing, setDoing] = useState<Doing | null>(null);
  const [atOnce, setAtOnce] = useState(false);
  const isOpen = isInBusiness(p.state);
  const params = { slug: p.slug };
  const close = () => setDoing(null);
  const button = (what: Doing, words: string, look: "second" | "danger" = "second") => (
    <Button key={what} look={look} full onClick={() => setDoing(what)}>
      {words}
    </Button>
  );
  const buttons = [
    isOpen && p.held?.because !== "us" ? button("hold", "Stop new orders") : null,
    isOpen && mayAll && !p.notice?.byUs ? button("end", "Close this roastery", "danger") : null,
    isOpen && mayAll && p.notice?.byUs && p.notice.lastOrderOn > p.today
      ? button("notice_back", "Take our notice back")
      : null,
    mayAll && p.canBeFreed ? button("free_page", "Take the page back", "danger") : null,
    mayAll && p.state.is === "closed" ? button("come_back", "Let them come back") : null,
  ].filter(Boolean);
  if (buttons.length === 0) return null;
  const done = async (work: Promise<unknown>) => {
    await work;
    router.refresh();
  };
  const changed = {
    says: (error: { code: string }) => (error.code === "changed_meanwhile" ? CHANGED : null),
  };
  return (
    <Panel>
      <Stack gap={10}>
        <SmallTitle as="h2">If something goes wrong</SmallTitle>
        {buttons}
      </Stack>
      {doing === "hold" ? (
        <AskWhy
          title="Stop new orders"
          text="At once, until one of us lets them go on. The page stays up, and what is paid goes on. The owner reads your words in an email and on Today."
          label="What the owner reads"
          help="Say why, and what has to happen first."
          long
          button="Stop them"
          danger
          onClose={close}
          send={(note) => done(askApi(holdShop, { params, body: { note } }))}
          {...changed}
        />
      ) : null}
      {doing === "end" ? (
        <AskWhy
          title={`Close ${p.name}`}
          text={`New orders end ${NOTICE_DAYS} days after our letter, the same as when a shop gives notice. What people have paid for is still made${
            p.openOrders > 0 ? `: ${w.count(p.openOrders, "order")} right now` : ""
          }. The last payout comes as always.`}
          label="What the owner reads"
          help="The reason, in your own words. It leaves in the same minute."
          long
          button={atOnce ? "Close it now" : "Send our notice"}
          danger
          onClose={close}
          send={(because) => done(askApi(endWithShop, { params, body: { because, atOnce } }))}
          {...changed}
        >
          <Check
            checked={atOnce}
            onChange={(e) => setAtOnce(e.target.checked)}
            sub="Only if somebody could be hurt, or a name or a license was not true."
          >
            New orders stop this minute
          </Check>
        </AskWhy>
      ) : null}
      {doing === "notice_back" ? (
        <AskWhy
          title="Take our notice back"
          text="They stay, and orders have no last day anymore. The owner gets an email."
          button="They stay"
          onClose={close}
          send={(because) => done(askApi(doForShop, { params, body: { what: "notice_back", because } }))}
          {...changed}
        />
      ) : null}
      {doing === "free_page" ? (
        <AskWhy
          title="Take the page back"
          text="For a page that somebody should not have. Nobody is on its team anymore, and nobody sees it until you have compared what stands on it. Then the right owner can claim it. It cannot be undone."
          label="What they read"
          help="Everybody on the team gets it by email."
          long
          button="Take it back"
          danger
          onClose={close}
          send={async (because) => {
            await askApi(doForShop, { params, body: { what: "free_page", because } });
            router.push(`/admin/listings/${p.slug}`);
          }}
          {...changed}
        />
      ) : null}
      {doing === "come_back" ? (
        <AskWhy
          title="Let them come back"
          text="They have their page again, without orders. To sell they go through set-up once more and sign the agreement of today."
          button="Let them come back"
          onClose={close}
          send={(because) => done(askApi(doForShop, { params, body: { what: "come_back", because } }))}
          says={(error) =>
            error.details.why === "somebody_else" ? "Somebody else has the page now." : changed.says(error)
          }
        />
      ) : null}
    </Panel>
  );
}
