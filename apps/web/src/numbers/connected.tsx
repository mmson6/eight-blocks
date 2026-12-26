"use client";

import {
  askBank,
  askToConnect,
  type ConnectPage,
  disconnect,
  finishBank,
  type SourceNow,
  type StoreSource,
} from "@hereabouts/contracts";
import {
  Button,
  ButtonLink,
  Check,
  Field,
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
type Can = Readonly<Record<w.SourceKind, boolean>>;
const THEIR_PLACE: Readonly<Record<StoreSource, w.SourcePlace>> = { shopify: "website", square: "counter" };

/** What the shop system, the register and the bank hand in by themselves (Web 18.6). */
export function Connected({
  shop,
  can,
  sources,
  wants,
  changes,
  timeZone,
  today,
  first,
}: {
  readonly shop: string;
  readonly can: Can;
  readonly sources: readonly SourceNow[];
  readonly wants: ConnectPage["wants"];
  /** Owner or manager. An accountant only looks. */
  readonly changes: boolean;
  readonly timeZone: string;
  readonly today: string;
  /** Somebody comes from the app store of Shopify, and their store is known. */
  readonly first: { readonly source: StoreSource; readonly store: string } | null;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState<w.SourceKind | null>(changes && first ? first.source : null);
  const [ending, setEnding] = useState<SourceNow | null>(null);
  const isReading = sources.some((s) => s.lastAt === null && !s.trouble);
  useEffect(() => {
    if (!isReading) return;
    // The first reading takes a minute. Then the page says what it has found.
    const again = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(again);
  }, [isReading, router]);

  const some = KINDS.some((k) => can[k]) || sources.length > 0;
  return (
    <Stack gap={[6, 10]} as="section">
      <Title>{some ? "Without typing" : "Soon without typing"}</Title>
      <Muted size={16}>
        {some
          ? "You say yes on their page, once. We only read there, and you can stop it here at any time."
          : "We build these after the launch. Until then a file or two minutes on Monday do the same job."}
      </Muted>
      <Lines className="rows--lined" label={some ? "Without typing" : "Soon without typing"}>
        {KINDS.flatMap((kind): ReactNode[] => {
          const mine = sources.filter((s) => s.source === kind);
          if (mine.length > 0)
            return mine.map((s) => (
              <Source
                key={s.id}
                shop={shop}
                source={s}
                changes={changes}
                canAgain={can[kind]}
                timeZone={timeZone}
                today={today}
                onAgain={() => setAsking(kind)}
                onEnd={() => setEnding(s)}
              />
            ));
          return [
            <Line key={kind} title={w.SOURCE_NAMES[kind]} sub={w.SOURCE_BRINGS[kind]}>
              {!changes ? null : can[kind] ? (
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
      {asking === "shopify" || asking === "square" ? (
        <AskStore
          shop={shop}
          source={asking}
          store={first?.source === asking ? first.store : storeOf(sources, asking)}
          taken={sources.filter((s) => s.source !== asking).flatMap((s) => s.places)}
          onClose={() => setAsking(null)}
        />
      ) : null}
      {ending ? <End shop={shop} source={ending} onClose={() => setEnding(null)} /> : null}
    </Stack>
  );
}

const storeOf = (sources: readonly SourceNow[], kind: StoreSource): string =>
  kind === "shopify" ? (sources.find((s) => s.source === kind)?.name ?? "") : "";

/** One that is connected: how it goes, and what waits for a word. */
function Source({
  shop,
  source: s,
  changes,
  canAgain,
  timeZone,
  today,
  onAgain,
  onEnd,
}: {
  readonly shop: string;
  readonly source: SourceNow;
  readonly changes: boolean;
  readonly canAgain: boolean;
  readonly timeZone: string;
  readonly today: string;
  readonly onAgain: () => void;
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
          {trouble && s.trouble?.why !== "silent" && canAgain ? (
            <Button look="second" small aria-label={`Connect again: ${name}`} onClick={onAgain}>
              Connect again
            </Button>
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

/** Which store, and what of it. Then the page of the other company opens, and everything else happens there. */
function AskStore({
  shop,
  source,
  store: before,
  taken,
  onClose,
}: {
  readonly shop: string;
  readonly source: StoreSource;
  readonly store: string;
  /** Another source speaks for them already. */
  readonly taken: readonly w.SourcePlace[];
  readonly onClose: () => void;
}) {
  const name = w.SOURCE_NAMES[source];
  const isShopify = source === "shopify";
  const own = THEIR_PLACE[source];
  const other: w.SourcePlace = own === "website" ? "counter" : "website";
  const [store, setStore] = useState(before);
  const [both, setBoth] = useState(false);
  const [people, setPeople] = useState(false);
  const [bad, setBad] = useState<string | null>(null);
  const { busy, wrong, run } = useCall();
  const go = () => {
    if (isShopify && store.trim() === "") return setBad("Type the address of your store.");
    void run(
      async () => {
        const { url } = await askApi(askToConnect, {
          params: { shop },
          body: {
            source,
            store: isShopify ? store : null,
            places: both ? [own, other] : [own],
            people: isShopify && people,
          },
        });
        window.location.assign(url);
        // The other page needs a moment. Until then nobody presses twice.
        await new Promise(() => {});
      },
      (error) => {
        if (error.details.field !== "store") return null;
        setBad("This is no address of a store at Shopify. It ends in myshopify.com.");
        return " ";
      },
    );
  };
  return (
    <Sheet title={`Connect ${name}`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          go();
        }}
      >
        <Stack gap={18}>
          <Text as="p" size={16}>
            {isShopify
              ? "Every hour we read your orders: the day, the coffee, how many, and what they brought. We cannot change anything in your store."
              : "Every hour we read what your register sold: the time, the name, how many, and what it brought. We cannot change anything at Square."}
          </Text>
          {isShopify ? (
            <Field
              label="The address of your store at Shopify"
              placeholder="blue-door.myshopify.com"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              help="It stands in Shopify under Settings, Domains. The address on which you work there is fine, too."
              value={store}
              onChange={(e) => {
                setStore(e.target.value);
                setBad(null);
              }}
              wrong={bad}
            />
          ) : null}
          <Stack gap={12}>
            {taken.includes(other) ? null : (
              <Check checked={both} onChange={(e) => setBoth(e.target.checked)}>
                {isShopify ? "It also runs my register" : "It also runs my website"}
              </Check>
            )}
            {isShopify ? (
              <Check
                checked={people}
                onChange={(e) => setPeople(e.target.checked)}
                sub="Names and email addresses. Only you see them, and we never write to anybody on our own."
              >
                Also show me who comes back
              </Check>
            ) : null}
          </Stack>
          {taken.includes(own) ? (
            <Note kind="look" title={`${w.sentence(w.sourcePlaces([own]))} is connected already`}>
              <span>One place has one source, so no sale counts twice. Disconnect the other one first.</span>
            </Note>
          ) : null}
          <Wrong>{wrong}</Wrong>
          <Button type="submit" full busy={busy} disabled={taken.includes(own)}>
            Go to {name}
          </Button>
          <Muted>You say yes there and come back here.</Muted>
        </Stack>
      </form>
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
          {source.source === "shopify" ? " In Shopify you can also delete our app." : ""}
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
