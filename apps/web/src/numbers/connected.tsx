"use client";

import {
  type AnswerOf,
  askBank,
  askSquare,
  type ConnectPage,
  disconnect,
  finishBank,
  type getSources,
  type SourceNow,
} from "@hereabouts/contracts";
import {
  Button,
  ButtonLink,
  Check,
  Line,
  Lines,
  Muted,
  Note,
  Sheet,
  Stack,
  State,
  Text,
  Title,
} from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { loadStripe } from "../checkout/stripe";
import { paths } from "../paths";
import { TellMeWhen } from "./sources-forms";

const KINDS = ["shopify", "square", "bank"] as const satisfies readonly w.SourceKind[];
/** For Shopify the shop makes a key itself, so that always works. */
type Can = AnswerOf<typeof getSources>["canConnect"];

/** What the shop system, the register and the bank hand in by themselves (Web 18.6). */
export function Connected({
  shop,
  can,
  sources,
  wants,
  changes,
  timeZone,
  today,
}: {
  readonly shop: string;
  readonly can: Can;
  readonly sources: readonly SourceNow[];
  readonly wants: ConnectPage["wants"];
  /** Owner or manager. An accountant only looks. */
  readonly changes: boolean;
  readonly timeZone: string;
  readonly today: string;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState<"square" | "bank" | null>(null);
  const [ending, setEnding] = useState<SourceNow | null>(null);
  const isReading = sources.some((s) => s.lastAt === null && !s.trouble);
  useEffect(() => {
    if (!isReading) return;
    // The first reading takes a minute. Then the page says what it has found.
    const again = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(again);
  }, [isReading, router]);

  return (
    <Stack gap={[6, 10]} as="section">
      <Title>Without typing</Title>
      <Muted size={16}>You let us in once. We only read there, and you can stop it here at any time.</Muted>
      <Lines className="rows--lined" label="Without typing">
        {KINDS.flatMap((kind): ReactNode[] => {
          const mine = sources.filter((s) => s.source === kind);
          if (mine.length > 0)
            return mine.map((s) => (
              <Source
                key={s.id}
                shop={shop}
                source={s}
                changes={changes}
                again={
                  kind === "shopify"
                    ? paths.shop(shop, "review/sources/shopify")
                    : can[kind]
                      ? () => setAsking(kind)
                      : null
                }
                timeZone={timeZone}
                today={today}
                onEnd={() => setEnding(s)}
              />
            ));
          return [
            <Line key={kind} title={w.SOURCE_NAMES[kind]} sub={w.SOURCE_BRINGS[kind]}>
              {!changes ? null : kind === "shopify" ? (
                <ButtonLink
                  look="second"
                  small
                  to={paths.shop(shop, "review/sources/shopify")}
                  label="Connect Shopify"
                >
                  Connect
                </ButtonLink>
              ) : can[kind] ? (
                <Button
                  look="second"
                  small
                  aria-label={`Connect ${kind === "bank" ? "your bank" : w.SOURCE_NAMES[kind]}`}
                  onClick={() => setAsking(kind)}
                >
                  Connect
                </Button>
              ) : (
                <TellMeWhen
                  shop={shop}
                  feature={kind}
                  name={w.SOURCE_NAMES[kind]}
                  asked={wants.includes(kind)}
                />
              )}
            </Line>,
          ];
        })}
      </Lines>
      {changes && can.bank && sources.some((s) => s.source === "bank") ? (
        <div>
          <Button look="quiet" small onClick={() => setAsking("bank")}>
            Connect another account
          </Button>
        </div>
      ) : null}
      {asking === "bank" ? <AskBank shop={shop} onClose={() => setAsking(null)} /> : null}
      {asking === "square" ? (
        <AskSquare
          shop={shop}
          taken={sources.filter((s) => s.source !== "square").flatMap((s) => s.places)}
          onClose={() => setAsking(null)}
        />
      ) : null}
      {ending ? <End shop={shop} source={ending} onClose={() => setEnding(null)} /> : null}
    </Stack>
  );
}

/** One that is connected: how it goes, and what waits for a word. */
function Source({
  shop,
  source: s,
  changes,
  again,
  timeZone,
  today,
  onEnd,
}: {
  readonly shop: string;
  readonly source: SourceNow;
  readonly changes: boolean;
  /** "Connect again": a page, or what happens here. Null: we cannot offer it now. */
  readonly again: string | (() => void) | null;
  readonly timeZone: string;
  readonly today: string;
  readonly onEnd: () => void;
}) {
  const isBank = s.source === "bank";
  const name = isBank ? s.name : `${w.SOURCE_NAMES[s.source]}, ${s.name}`;
  const trouble = s.trouble
    ? w.sourceTrouble(s.source, s.trouble.why, { at: s.trouble.since, timeZone, today })
    : null;
  const last =
    s.lastAt === null
      ? ""
      : `Read ${w.dayAt(s.lastAt, timeZone) === today ? "at" : `on ${w.day(w.dayAt(s.lastAt, timeZone), today)},`} ${w.time(s.lastAt, timeZone)}.`;
  const about = isBank
    ? "What leaves it stands among your costs."
    : `${w.sentence(w.sourcePlaces(s.places))}, since ${w.day(s.startsOn, today)}.`;
  const waiting = s.waits.reduce((n, x) => n + x.count, 0);
  const file = s.waits.find((x) => x.fileId)?.fileId;
  return (
    <Line
      below
      title={name}
      sub={
        trouble
          ? `${trouble.title}. ${trouble.text}`
          : s.lastAt === null
            ? `We are reading ${isBank ? "the last sixty days" : `everything since ${w.day(s.startsOn, today)}`}. This takes a minute.`
            : `${about} ${last}`
      }
    >
      {trouble ? (
        <State tone="look">{s.trouble?.why === "silent" ? "No answer" : "Stopped"}</State>
      ) : s.lastAt === null ? (
        <State>Reading</State>
      ) : waiting > 0 ? null : (
        <State tone="good">Live</State>
      )}
      {changes ? (
        <span className="row row--wrap" style={{ gap: 8 }}>
          {trouble && s.trouble?.why !== "silent" && again ? (
            typeof again === "string" ? (
              <ButtonLink look="second" small to={again} label={`Connect again: ${name}`}>
                Connect again
              </ButtonLink>
            ) : (
              <Button look="second" small aria-label={`Connect again: ${name}`} onClick={again}>
                Connect again
              </Button>
            )
          ) : waiting > 0 ? (
            <ButtonLink
              look="second"
              small
              to={paths.shop(shop, isBank ? "costs/bank" : `review/files/${file}`)}
              label={`${isBank ? w.count(waiting, "payment") : w.count(waiting, "order")} to look at: ${name}`}
            >
              {isBank ? w.count(waiting, "payment") : w.count(waiting, "order")} to look at
            </ButtonLink>
          ) : null}
          <Button look="quiet" small aria-label={`Disconnect ${name}`} onClick={onEnd}>
            Disconnect
          </Button>
        </span>
      ) : null}
    </Line>
  );
}

/** What of it. Then the page of Square opens, and everything else happens there. */
function AskSquare({
  shop,
  taken,
  onClose,
}: {
  readonly shop: string;
  /** Another source speaks for them already. */
  readonly taken: readonly w.SourcePlace[];
  readonly onClose: () => void;
}) {
  const [both, setBoth] = useState(false);
  const { busy, wrong, run } = useCall();
  const go = () =>
    void run(async () => {
      const { url } = await askApi(askSquare, {
        params: { shop },
        body: { places: both ? ["counter", "website"] : ["counter"] },
      });
      window.location.assign(url);
      // The other page needs a moment. Until then nobody presses twice.
      await new Promise(() => {});
    });
  return (
    <Sheet title="Connect Square" onClose={onClose}>
      <Stack gap={18}>
        <Text as="p" size={16}>
          Every hour we read what your register sold: the time, the name, how many, and what it brought.
          Invoices are left out, because those are wholesale. We cannot change anything at Square.
        </Text>
        {taken.includes("website") ? null : (
          <Check checked={both} onChange={(e) => setBoth(e.target.checked)}>
            It also runs my website
          </Check>
        )}
        {taken.includes("counter") ? (
          <Note kind="look" title="Your counter is connected already">
            <span>One place has one source, so no sale counts twice. Disconnect the other one first.</span>
          </Note>
        ) : null}
        <Wrong>{wrong}</Wrong>
        <Button full busy={busy} disabled={taken.includes("counter")} onClick={go}>
          Go to Square
        </Button>
        <Muted>You say yes there and come back here.</Muted>
      </Stack>
    </Sheet>
  );
}

/** The window of the bank opens over the page. What is typed in it goes to the bank and never to us. */
function AskBank({ shop, onClose }: { readonly shop: string; readonly onClose: () => void }) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  // A dialog of ours would lie over the window of the bank.
  const [isOpen, setOpen] = useState(false);
  // Whoever closes this while the window is still on its way does not want it any more.
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);
  const open = () =>
    void run(async () => {
      const { browserKey, scriptUrl, browserSecret, pass } = await askApi(askBank, { params: { shop } });
      const stripe = await loadStripe(scriptUrl, browserKey);
      if (!isHere.current) return;
      setOpen(true);
      try {
        const { error } = await stripe.collectFinancialConnectionsAccounts({ clientSecret: browserSecret });
        if (error) return setWrong(error.message ?? "The window of the bank did not open. Please try again.");
        const { accounts } = await askApi(finishBank, { params: { shop }, body: { pass } });
        if (accounts === 0) return setWrong("You did not pick an account, so nothing is connected.");
        onClose();
        router.refresh();
      } finally {
        setOpen(false);
      }
    });
  if (isOpen) return null;
  return (
    <Sheet title="Connect your bank" onClose={onClose}>
      <Stack gap={18}>
        <Text as="p" size={16}>
          You sign in at your bank, in a window of Stripe. We never see your name or password for it. Then we
          can look at the lines of the account you pick, and never move money.
        </Text>
        <Text as="p" size={16}>
          What leaves the account becomes a cost, and you say once what each payee is for. What is in the
          account goes into the plan for your bank.
        </Text>
        <Wrong>{wrong}</Wrong>
        <Button full busy={busy} onClick={open}>
          Open the window of your bank
        </Button>
      </Stack>
    </Sheet>
  );
}

function End({
  shop,
  source,
  onClose,
}: {
  readonly shop: string;
  readonly source: SourceNow;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const isBank = source.source === "bank";
  const name = isBank ? source.name : w.SOURCE_NAMES[source.source];
  const waiting = source.waits.reduce((n, x) => n + x.count, 0);
  return (
    <Sheet title={`Disconnect ${name}?`} onClose={onClose}>
      <Stack gap={18}>
        <Text as="p" size={16}>
          We stop reading there, and our key is gone. What came in stays with you.{" "}
          {isBank
            ? "From then on you type your costs, or take a photo of each receipt."
            : `From then on you upload a file or type one number each week for ${w.sourcePlaces(source.places)}.`}
          {source.source === "shopify" ? " In Shopify you can also delete the app that you made for it." : ""}
        </Text>
        {waiting > 0 ? (
          <Text as="p" size={16}>
            {w.sentence(isBank ? w.count(waiting, "payment") : w.count(waiting, "order"))}{" "}
            {waiting === 1 ? "still waits" : "still wait"} for a word from you.{" "}
            {waiting === 1 ? "It does" : "They do"} not count then.
          </Text>
        ) : null}
        <Wrong>{wrong}</Wrong>
        <Button
          look="danger"
          full
          busy={busy}
          onClick={() =>
            void run(async () => {
              await askApi(disconnect, { params: { shop, id: source.id } });
              onClose();
              router.refresh();
            })
          }
        >
          Disconnect
        </Button>
        <Button look="second" full onClick={onClose}>
          Keep it
        </Button>
      </Stack>
    </Sheet>
  );
}
