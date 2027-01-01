import type { AccountNow, BusinessAccounts, Work } from "@eightblocks/contracts";
import { accountIsOver } from "@eightblocks/core/live";
import {
  ButtonLink,
  Halves,
  Muted,
  Note,
  P,
  Row,
  SmallTitle,
  Stack,
  State,
  Table,
  TextLink,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../paths";
import { CopyButton } from "../setup/copy-button";
import { Asks } from "./asks";
import { WholesaleTabs } from "./tabs";

/** What it is, and what it costs, before a shop has said how it supplies businesses. */
export function Begin({
  shop,
  rates,
}: {
  readonly shop: string;
  readonly rates: BusinessAccounts["ratesNow"];
}) {
  return (
    <Stack gap={[24, 32]}>
      <Halves>
        <Stack gap={8}>
          <SmallTitle as="h2">For the cafés and offices you have</SmallTitle>
          <P>
            They order here instead of by text. Their bags stand in your roast plan, their regular orders
            repeat by themselves, and each delivery is on an invoice with the right sales tax. They pay you
            the way they do today, and it costs you nothing, for good.
          </P>
        </Stack>
        <Stack gap={8}>
          <SmallTitle as="h2">For the ones you do not know yet</SmallTitle>
          <P>
            Offices nearby find you, try a sample, and order. You say yes to each of them once. We take{" "}
            {w.ratesSay(rates)}, only from accounts that found you here, and collect the money for you once a
            month.
          </P>
        </Stack>
      </Halves>
      <div>
        <ButtonLink to={paths.shop(shop, "wholesale/settings")}>Set it up</ButtonLink>
      </div>
      <Muted size={15}>Two minutes: how the bags get there, and then your prices for 5 lb.</Muted>
    </Stack>
  );
}

type OneAccount = BusinessAccounts["accounts"][number];
const USUALLY: w.Says<AccountNow, [OneAccount], string> = {
  asked: () => "Wants to join",
  open: (_, a) => (a.usual.length > 0 ? w.usually(a.usual) : "Now and then"),
  declined: () => "You said no",
  closed: () => "Closed",
};

export function Accounts({
  work,
  page: p,
  site,
}: {
  readonly work: Work;
  readonly page: BusinessAccounts;
  /** The address of our website. */
  readonly site: string;
}) {
  const { slug } = work;
  const shown = p.accounts.filter((a) => !accountIsOver(a.state));
  const ended = p.accounts.filter((a) => accountIsOver(a.state));
  const newPapers = shown.filter((a) => a.newCertificate && a.state.is === "open");
  // What a new business wants stands with its account. Events and samples have a page of their own.
  const asks = p.asks.filter((o) => o.state.is === "asked" && !o.state.withAccount);
  const saw = p.offer?.rates;
  const isOther =
    saw !== undefined &&
    (saw.firstBps !== p.ratesNow.firstBps ||
      saw.laterBps !== p.ratesNow.laterBps ||
      saw.firstMonths !== p.ratesNow.firstMonths);
  const row = (a: OneAccount) => {
    const kind = w.companyKind(a.kind, a.drinkers);
    const { state } = a;
    const isNew = state.is === "asked";
    const usual = w.say(USUALLY, state, a);
    const pays = state.is === "open" ? w.howTheyPay(state.pays, state.payDays) : "";
    const owes = a.owesCents > 0 ? w.usd(a.owesCents) : state.is === "open" ? "Nothing" : "";
    const button = (
      <ButtonLink
        key="open"
        look={isNew ? "main" : "second"}
        small
        to={paths.shop(slug, `wholesale/accounts/${a.id}`)}
        label={`${isNew ? "Approve" : "Open"} ${a.name}`}
      >
        {isNew ? "Approve" : "Open"}
      </ButtonLink>
    );
    return {
      key: a.id,
      cells: [
        a.name,
        kind,
        isNew ? (
          <State key="s" tone="look">
            {usual}
          </State>
        ) : (
          usual
        ),
        pays,
        owes,
        button,
      ],
      phone: {
        title: a.name,
        sub: [kind, usual, pays].filter(Boolean).join(". "),
        ...(a.owesCents > 0 ? { value: owes, under: "owes" } : {}),
        action: button,
      },
    };
  };
  const table = (rows: BusinessAccounts["accounts"], caption: string) => (
    <Table
      caption={caption}
      columns={[
        { name: "Account", width: "21%" },
        { name: "Kind", width: "22%" },
        { name: "Usually", width: "18%" },
        { name: "Pays", width: "18%" },
        { name: "Owes", right: true, width: "10%" },
        { name: <span className="sr-only">Open it</span>, right: true },
      ]}
      rows={rows.map(row)}
    />
  );
  const link = `${site}${paths.business("", "", { with: slug })}`;
  return (
    <Stack gap={[22, 28]}>
      <WholesaleTabs work={work} on="accounts" />
      <Asks shop={slug} asks={asks} today={p.today} />
      {newPapers.length > 0 ? (
        <Note
          kind="look"
          title={`${w.list(newPapers.map((a) => a.name))} sent ${newPapers.length === 1 ? "a resale certificate" : "resale certificates"}`}
        >
          <span>Until you have looked at it, sales tax is on what they buy.</span>
          <Row gap={14} wrap>
            {newPapers.map((a) => (
              <TextLink key={a.id} size={15} to={paths.shop(slug, `wholesale/accounts/${a.id}`)}>
                Look at it: {a.name}
              </TextLink>
            ))}
          </Row>
        </Note>
      ) : null}
      {isOther ? (
        <Note kind="info" title={`For new accounts we take ${w.ratesSay(p.ratesNow)} now`} live={false}>
          <span>
            You said yes to {w.ratesSay(saw)}, and that stays for every account you have. Offices that find
            you from now on count with what you have agreed to until you say yes to the new numbers.
          </span>
          <TextLink size={15} to={paths.shop(slug, "wholesale/settings")}>
            Look at it
          </TextLink>
        </Note>
      ) : null}
      {shown.length === 0 ? (
        <P>
          Nobody yet. Add the cafés and offices that buy from you, or wait until one finds you. Your price
          list is what they see first.
        </P>
      ) : (
        table(shown, "Accounts")
      )}
      <Muted size={14} as="p">
        Accounts you bring with you pay you directly at 0% commission. An office drinks the coffee, so its
        price has sales tax on it. A cafe that sells it on pays none, if you hold its certificate.
      </Muted>
      {ended.length > 0 ? (
        <Stack gap={10} as="section">
          <SmallTitle as="h2">Not anymore</SmallTitle>
          {table(ended, "Closed accounts")}
        </Stack>
      ) : null}
      <Halves>
        <Stack gap={8}>
          <SmallTitle as="h2">A link for cafés you know</SmallTitle>
          <Muted as="p">
            Whoever opens an account through it is yours, and costs you nothing:{" "}
            <strong className="t--break">{link.replace(/^https?:\/\//, "")}</strong>
          </Muted>
          <Row>
            <CopyButton text={link}>Copy the link</CopyButton>
          </Row>
        </Stack>
        <Stack gap={8}>
          <SmallTitle as="h2">How you supply them</SmallTitle>
          <Muted as="p">
            {w.sentence(
              w.list(
                [
                  p.offer?.deliversMiles
                    ? `you bring it within ${w.count(p.offer.deliversMiles, "mile")}`
                    : "",
                  p.offer?.ships ? "you ship with USPS" : "",
                  p.offer?.pickup ? "they pick it up" : "",
                ].filter(Boolean),
              ),
            )}
            . {p.offer?.takesNew ? "New businesses can ask." : "Only accounts you bring."}
          </Muted>
          <Row>
            <ButtonLink look="second" small to={paths.shop(slug, "wholesale/settings")}>
              Change it
            </ButtonLink>
          </Row>
        </Stack>
      </Halves>
    </Stack>
  );
}
