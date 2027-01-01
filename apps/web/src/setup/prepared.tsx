"use client";

import {
  type ApiError,
  keepOnlyPage,
  letTypedShopGo,
  markPreparedLine,
  type PreparedLine,
  refusePreparedShop,
  signAndOpen,
  type TypedShop,
  takePreparedShop,
} from "@eightblocks/contracts";
import {
  Button,
  Check,
  Field,
  Grid,
  Inline,
  Muted,
  Note,
  P,
  Row,
  Select,
  Sheet,
  Stack,
  State,
  Text,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { auth } from "../browser/sign-in";
import { useCall, Wrong } from "../browser/use-call";
import { paths, withQuery } from "../paths";

/** The button of our email, before its first press. */
export interface FirstPress {
  readonly link: string;
  readonly to: string;
  readonly hasAccount: boolean;
  readonly isSignedIn: boolean;
}

/** Where each line can be changed. */
const LINES: readonly {
  readonly line: PreparedLine;
  readonly to: string;
  readonly name: (t: TypedShop) => string;
  readonly says: (t: TypedShop, on: string) => string | null;
  readonly nothing: string;
}[] = [
  {
    line: "page",
    to: "page",
    name: () => "Your page",
    says: (t) => w.typedPage(t),
    nothing: "A photo and two lines about you are missing",
  },
  {
    line: "coffees",
    to: "coffees",
    name: (t) => w.coffeesTitle(t.coffees.onSale),
    says: (t) => w.typedCoffees(t),
    nothing: "None yet",
  },
  {
    line: "roast_days",
    to: "days",
    name: (t) => (t.roastDays.length > 1 ? "Roast days" : "Roast day"),
    says: (t) => w.typedRoastDays(t),
    nothing: "When you roast, and until when people can order",
  },
  {
    line: "ways",
    to: "pickup",
    name: () => "Pickup and shipping",
    says: (t) => w.typedWays(t),
    nothing: "Choose pickup, shipping, or both",
  },
  {
    line: "license",
    to: "open/business",
    name: () => "Your license and tax number",
    says: (t) => w.typedLicense(t),
    nothing: "A photo of your food license, and your tax account",
  },
  {
    line: "fees",
    to: "open/agreement",
    name: () => "What it costs",
    says: (t, on) => w.feesInWords(t.fees, t.daysToOpen.find((d) => d.on === on)?.cheaperUntil ?? null),
    nothing: "",
  },
];
/**
 * We typed the shop in after a visit, and its owner looks through it, line by line (Web 6.20). It opens from the button in our
 * email. The first press of anything makes the page theirs, and until they say so nothing of it is public.
 */
export function PreparedShop({
  shop: t,
  first,
  startsWithNo,
}: {
  readonly shop: TypedShop;
  readonly first: FirstPress | null;
  /** They came from "Delete it now" in the email. */
  readonly startsWithNo?: boolean;
}) {
  const router = useRouter();
  const [on, setOn] = useState(
    t.daysToOpen.find((d) => new Date(`${d.on}T12:00:00Z`).getUTCDay() === 1)?.on ??
      t.daysToOpen[0]?.on ??
      "",
  );
  const [looked, setLooked] = useState(false);
  const [agrees, setAgrees] = useState(false);
  const [name, setName] = useState("");
  const [title, setTitle] = useState("Owner");
  const [noOpen, setNoOpen] = useState(startsWithNo === true);
  const [doing, setDoing] = useState<string | null>(null);
  const { busy, wrong, setWrong, run } = useCall();
  const params = { shop: t.slug };

  /** The first press. Whoever has an account types a code first, and comes back here. */
  const enter = async (): Promise<boolean> => {
    if (!first) return true;
    if (!first.isSignedIn) {
      const signIn = () =>
        window.location.assign(
          withQuery("/signin", { next: paths.prepared(encodeURIComponent(first.link)), email: first.to }),
        );
      if (first.hasAccount) {
        signIn();
        return false;
      }
      try {
        await auth("/sign-in/button", { link: first.link });
      } catch (error) {
        if ((error as ApiError).code !== "HAS_ACCOUNT") throw error;
        signIn();
        return false;
      }
    }
    await askApi(takePreparedShop, { params: { link: first.link } });
    return true;
  };
  const says = (error: ApiError): string | null => {
    if (error.code === "code_ended" || error.code === "CODE_ENDED") {
      return "The button has stopped working. Load the page again.";
    }
    if (error.code === "changed_meanwhile") {
      return "Something in the agreement changed a moment ago. Load the page again, and read it once more.";
    }
    return error.details.why === "missing"
      ? "Something is still missing. You find it in the list above."
      : null;
  };
  /** A fresh load afterwards: with the first press every page knows the shop and the person. */
  const press = (what: string, work: () => Promise<string>) => {
    setDoing(what);
    void run(async () => {
      if (!(await enter())) return;
      window.location.assign(paths.shop(t.slug, await work()));
    }, says).finally(() => setDoing(null));
  };
  const mark = (line: PreparedLine) => {
    if (first)
      return press(line, async () => {
        await askApi(markPreparedLine, { params: { ...params, line } });
        return "prepared";
      });
    setDoing(line);
    void run(async () => {
      await askApi(markPreparedLine, { params: { ...params, line } });
      router.refresh();
    }, says).finally(() => setDoing(null));
  };
  const sign = (event: FormEvent) => {
    event.preventDefault();
    if (!looked) return setWrong("Check the first box when you have looked at everything.");
    if (!agrees) return setWrong("Check the second box. It says that you may sign for the business.");
    if (name.trim().length < 2) return setWrong("Type your name to sign.");
    if (title.trim() === "") return setWrong("Type what you are in the business, like Owner.");
    press("sign", async () => {
      await askApi(signAndOpen, {
        params,
        body: {
          version: t.agreement.version,
          plan: t.fees.plan,
          name: name.trim(),
          title: title.trim(),
          looked: true,
          agrees: true,
          on,
        },
      });
      return "open/wait";
    });
  };
  const roast = t.firstRoasts.find((r) => w.dayAt(r.orderBy, t.timeZone) >= on);

  return (
    <Stack gap={[28, 44]}>
      <ul className="typed">
        {LINES.map(({ line, to, name: nameOf, says: words, nothing }) => {
          const text = words(t, on);
          const isRight = t.checked.includes(line);
          const lineName = nameOf(t);
          const verb = line === "fees" ? "Look" : text === null ? "Add it" : "Change";
          return (
            <li key={line}>
              <Stack>
                <Text strong size={17}>
                  {lineName}
                </Text>
                <Muted size={15}>{text ?? nothing}</Muted>
              </Stack>
              <span className="typed__side">
                {isRight ? (
                  <State tone="good">Right</State>
                ) : text === null ? null : (
                  <Button
                    look="second"
                    small
                    busy={busy && doing === line}
                    aria-label={`It is right: ${lineName}`}
                    onClick={() => mark(line)}
                  >
                    It is right
                  </Button>
                )}
                <Button
                  look="second"
                  small
                  busy={busy && doing === `to ${line}`}
                  aria-label={`${verb}: ${lineName}`}
                  onClick={() => press(`to ${line}`, async () => to)}
                >
                  {verb}
                </Button>
              </span>
            </li>
          );
        })}
      </ul>

      {t.missing.length > 0 ? (
        <Note kind="look" live={false} title="Before you can take orders">
          <span>Still missing: {w.missingInWords(t.missing)}. Your page alone needs none of it.</span>
        </Note>
      ) : null}

      <form onSubmit={sign} noValidate>
        <Stack gap={20}>
          <div>
            <Check checked={looked} onChange={(e) => setLooked(e.target.checked)}>
              I looked at everything and it is right
            </Check>
            <Check checked={agrees} onChange={(e) => setAgrees(e.target.checked)}>
              I can sign for {t.legalName ?? t.name}, and I agree to{" "}
              <a className="inline" href={t.agreement.url} target="_blank" rel="noopener">
                the agreement
              </a>
            </Check>
          </div>
          <Grid cols={[1, 3]} gap={16}>
            <Field
              label="Type your name to sign"
              autoComplete="name"
              maxLength={80}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setWrong("");
              }}
            />
            <Field label="Title" maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} />
            <Select
              label="Open on"
              value={on}
              onChange={(e) => setOn(e.target.value)}
              options={t.daysToOpen.map((d) => ({ value: d.on, label: w.day(d.on, t.today) }))}
            />
          </Grid>
          {roast ? (
            <Muted size={15}>
              We look at it once before. Your first roast here would be {w.day(roast.on, t.today)}, and orders
              for it close {w.dayAndTime(roast.orderBy, t.timeZone, t.today)}.
            </Muted>
          ) : null}
          <Wrong>{wrong}</Wrong>
          <Row gap={10} wrap>
            <Button
              type="submit"
              full="phone"
              busy={busy && doing === "sign"}
              disabled={t.missing.length > 0}
            >
              Sign and open on {w.monthDay(on)}
            </Button>
            <Button
              look="second"
              full="phone"
              busy={busy && doing === "keep"}
              onClick={() =>
                press("keep", async () => {
                  await askApi(keepOnlyPage, { params });
                  return "";
                })
              }
            >
              Only keep my page, no orders
            </Button>
          </Row>
          <Muted size={15}>
            You got here from the button in our email, so this is already your page. The bank account can wait
            until {w.span(t.bankDays)} after your first order.
          </Muted>
          <div>
            <Button look="quiet" small onClick={() => setNoOpen(true)}>
              I do not want it
            </Button>
          </div>
        </Stack>
      </form>
      {noOpen ? <No shop={t} first={first} onClose={() => setNoOpen(false)} /> : null}
    </Stack>
  );
}

/** Nothing of it was public, so nothing of it stays. */
function No({
  shop: t,
  first,
  onClose,
}: {
  readonly shop: TypedShop;
  readonly first: FirstPress | null;
  readonly onClose: () => void;
}) {
  const [isDone, setDone] = useState(false);
  const { busy, wrong, run } = useCall();
  const go = () =>
    run(async () => {
      if (first) await askApi(refusePreparedShop, { params: { link: first.link } });
      else await askApi(letTypedShopGo, { params: { shop: t.slug } });
      setDone(true);
    });
  return (
    <Sheet
      title={isDone ? "It is deleted" : "Delete what we typed?"}
      onClose={isDone ? () => window.location.assign("/") : onClose}
    >
      <Stack gap={20}>
        <P size={17}>
          {isDone
            ? "Everything we typed and every photo we took is gone. Your roastery stays in our directory with what is public anyway."
            : `The coffees, the photos and everything else that we typed for ${t.name} go at once, and nobody but you and us has seen them. Your roastery stays in our directory with what is public anyway.`}
        </P>
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          {isDone ? (
            <Inline to="/">To the front page</Inline>
          ) : (
            <>
              <Button look="danger" busy={busy} full="phone" onClick={() => void go()}>
                Delete it
              </Button>
              <Button look="second" full="phone" onClick={onClose}>
                Keep it
              </Button>
            </>
          )}
        </Row>
      </Stack>
    </Sheet>
  );
}
