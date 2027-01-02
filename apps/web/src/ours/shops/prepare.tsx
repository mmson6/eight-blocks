"use client";

import {
  forgetPreparedShop,
  type PreparedForUs,
  savePreparedShop,
  sendPreparedShop,
} from "@eightblocks/contracts";
import { PREPARED_DAYS } from "@eightblocks/core/live";
import {
  Button,
  ButtonLink,
  Field,
  Grid,
  Muted,
  Note,
  P,
  Panel,
  Row,
  SmallTitle,
  Split,
  Stack,
  State,
  Text,
  TextArea,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../../browser/api";
import { useCall, Wrong } from "../../browser/use-call";
import { paths } from "../../paths";
import { AskWhy } from "../ask-why";

interface Line {
  readonly name: string;
  readonly to: string;
  readonly says: string | null;
  readonly nothing: string;
}
const linesOf = (t: PreparedForUs): readonly Line[] => [
  {
    name: "Page",
    to: "page",
    says: w.typedPage(t, "their"),
    nothing: "Name, address, two lines about them, and up to twelve photos",
  },
  {
    name: "Coffees",
    to: "coffees",
    says:
      t.coffees.onSale + t.coffees.drafts === 0
        ? null
        : `${t.coffees.onSale} on sale${t.coffees.drafts > 0 ? `, ${t.coffees.drafts} not yet` : ""}`,
    nothing: "From the price list on the wall. Name, taste, price and size are enough",
  },
  {
    name: "Roast days",
    to: "days",
    says: w.typedRoastDays(t),
    nothing: "Which day they roast, and until when an order still makes it",
  },
  {
    name: "Pickup and shipping",
    to: "pickup",
    says: w.typedWays(t),
    nothing: "Their hours, and whether they send boxes",
  },
  {
    name: "License and tax number",
    to: "open/business",
    says: t.license && t.taxAccountEnds ? w.typedLicense(t) : null,
    nothing: `${w.typedLicense(t) ?? "A photo of the paper on the wall"}. ${
      t.license
        ? "Their account at the tax office is missing"
        : "The license for retail, not the one for wholesale"
    }`,
  },
];

/** We sit at their counter with a phone (Web 10.23). */
export function PrepareShop({ shop: t }: { readonly shop: PreparedForUs }) {
  const router = useRouter();
  const [name, setName] = useState(t.personName ?? "");
  const [to, setTo] = useState(t.to ?? "");
  const [message, setMessage] = useState(t.message ?? "");
  const [saved, setSaved] = useState(false);
  const [doing, setDoing] = useState<"send" | "save" | "delete" | null>(null);
  const { busy, wrong, setWrong, run } = useCall();
  const params = { slug: t.slug };
  const who = w.firstName(name) || "the owner";
  const send = (event: FormEvent) => {
    event.preventDefault();
    setSaved(false);
    if (name.trim() === "") return setWrong("Who is it for? Their first name is enough.");
    if (!w.isEmail(to.trim())) return setWrong("Type the email address that they read every day.");
    setDoing("send");
    void run(async () => {
      await askApi(sendPreparedShop, {
        params,
        body: { to: to.trim(), personName: name.trim(), message: message.trim() || null },
      });
      router.refresh();
    });
  };
  const save = () => {
    setDoing("save");
    void run(
      async () => {
        await askApi(savePreparedShop, {
          params,
          body: { to: to.trim() || null, personName: name.trim() || null, message: message.trim() || null },
        });
        setSaved(true);
      },
      (error) => (error.code === "invalid_request" ? "This email address looks wrong." : null),
    );
  };
  const wasSent = t.sentOn !== null && t.until !== null;
  return (
    <Split
      width={340}
      gap={[28, 48]}
      side={
        <Stack gap={16}>
          <Panel>
            <Stack gap={8}>
              <SmallTitle as="h2">What {who} gets</SmallTitle>
              <Text size={15}>
                One email with one button. It proves the address, so the shop belongs to {who} with the first
                press. Then {who} looks at each line and signs.
              </Text>
            </Stack>
          </Panel>
          <Panel>
            <Stack gap={8}>
              <SmallTitle as="h2">What only the owner can do</SmallTitle>
              <Text size={15}>
                Agree, sign, connect the bank, bring in what stands in their own store, and see what they
                keep. Those pages do not open for us.
              </Text>
            </Stack>
          </Panel>
          <div>
            <Button look="quiet" small onClick={() => setDoing("delete")}>
              Delete what we typed
            </Button>
          </div>
        </Stack>
      }
    >
      <Stack gap={[24, 32]}>
        <P size={17}>
          You sit at their counter with a phone. Everything you type is a draft in their name. They see it,
          change it, and sign. You never sign for them.
        </P>
        {wasSent ? (
          <Note
            kind={t.state === "open" ? "calm" : "look"}
            live={false}
            title={
              t.state === "open"
                ? `${who === "the owner" ? "The owner" : who} has not opened it yet`
                : "The button has stopped"
            }
          >
            <span>
              {t.state === "open"
                ? `${w.waitsSince(t.sentOn ?? "", t.until ?? "")}. You can still change everything.`
                : `${w.sentence(w.span(PREPARED_DAYS))} are over. Send it once more, or it is deleted tonight.`}
            </span>
          </Note>
        ) : null}
        <ul className="typed">
          {linesOf(t).map((l) => (
            <li key={l.name}>
              <Stack>
                <Text strong>{l.name}</Text>
                <Muted size={15}>{l.says ?? l.nothing}</Muted>
              </Stack>
              <span className="typed__side">
                {l.says ? <State tone="good">Done</State> : <State>Not yet</State>}
                <ButtonLink look="second" small to={paths.shop(t.slug, l.to)} label={`Open ${l.name}`}>
                  Open
                </ButtonLink>
              </span>
            </li>
          ))}
          <li>
            <Stack>
              <Text strong>What their green coffee costs</Text>
              <Muted size={15}>They type that themselves. It is closed for us</Muted>
            </Stack>
            <span className="typed__side">
              <State>Theirs</State>
            </span>
          </li>
        </ul>
        <form onSubmit={send} noValidate>
          <Stack gap={16}>
            <Grid cols={[1, 2]} gap={14}>
              <Field
                label="Who is it for?"
                placeholder="Kim"
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Field
                label="Send it to"
                type="email"
                inputMode="email"
                autoComplete="off"
                maxLength={200}
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </Grid>
            <TextArea
              label="A line from you"
              optional
              rows={2}
              maxLength={600}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              help="It stands at the top of the email. How far you came stands below it by itself."
            />
            <Wrong>{wrong}</Wrong>
            <Row gap={10} wrap>
              <Button type="submit" full="phone" busy={busy && doing === "send"}>
                {wasSent ? `Send it to ${who} again` : `Send it to ${who}`}
              </Button>
              <Button look="second" full="phone" busy={busy && doing === "save"} onClick={save}>
                Save and finish later
              </Button>
            </Row>
            <div role="status">{saved ? <Muted size={15}>Saved.</Muted> : null}</div>
          </Stack>
        </form>
      </Stack>
      {doing === "delete" ? (
        <AskWhy
          title="Delete what we typed"
          text="The coffees, the photos, the license and everything else go at once. Their page in the directory stays as it is."
          button="Delete it"
          danger
          onClose={() => setDoing(null)}
          send={async (because) => {
            await askApi(forgetPreparedShop, { params, body: { because } });
            router.push(paths.admin(`listings/${t.slug}`));
          }}
        />
      ) : null}
    </Split>
  );
}
