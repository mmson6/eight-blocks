"use client";

import {
  type Customer,
  changePoints,
  deleteCustomer,
  doForCustomer,
  joinCustomers,
  type StaffCan,
  writeToPerson,
} from "@eightblocks/contracts";
import { COPY_DAYS } from "@eightblocks/core/live";
import { Button, Field, Muted, Panel, Row, Sheet, SmallTitle, Stack, TextArea } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { AskWhy } from "./ask-why";

type Doing = "write" | "points" | "join" | "sign_out" | "send_data" | "delete" | "stop" | "resume";

interface Step {
  readonly title: string;
  readonly text: string;
  readonly button: string;
  readonly danger?: boolean;
}
const stepsFor = (name: string): Readonly<Record<Exclude<Doing, "write">, Step>> => ({
  points: {
    title: "Give points",
    text: `${name} sees them at once, as “From us”. A minus in front takes some away, and never more than there are.`,
    button: "Save",
  },
  join: {
    title: "Join with another account",
    text: `The other account becomes part of this one: its orders, points, shelf, follows and addresses. ${name} signs in with this one from then on. Cards do not come along, so a regular order of the other account waits until ${name} picks one. It cannot be undone.`,
    button: "Join them",
    danger: true,
  },
  sign_out: {
    title: "Sign out everywhere",
    text: `Every phone and computer of ${name} is signed out. The next time they need a new code.`,
    button: "Sign out everywhere",
  },
  send_data: {
    title: "Send a copy of their data",
    text: `They get an email with a link. It works for ${COPY_DAYS} days, and only for them.`,
    button: "Send it",
  },
  delete: {
    title: "Delete this account",
    text: "The same as if they did it themselves. An order that is on its way still arrives, and the account ends after it. We keep what the tax office wants to see, without a name.",
    button: "Delete it",
    danger: true,
  },
  stop: {
    title: "Stop this account",
    text: `No new orders from this email, and regular ones end. Paid ones go on, and ${name} can still write to us.`,
    button: "Stop it",
    danger: true,
  },
  resume: {
    title: "Let them order again",
    text: "They can buy again at once.",
    button: "Let them order",
  },
});

const NO: Readonly<Record<string, string>> = {
  guest: "They have no account.",
  owns_a_shop: "They are the only owner of a shop. Somebody else has to become an owner first.",
  still_paying: "Their bank is looking at a payment right now. Try again in a few minutes.",
  the_same: "That is the same account.",
  stopped: "It is stopped already. Load the page again.",
  not_stopped: "They can order already. Load the page again.",
  not_found: "There is no account with this address.",
};

/** What one of us may do for a customer. Each step asks why, and the log keeps it (Web 10.20). */
export function CustomerSteps({
  customer: c,
  can,
  write,
}: {
  readonly customer: Customer;
  readonly can: StaffCan;
  /** Opens the letter at once, about this order. */
  readonly write: string | null;
}) {
  const [doing, setDoing] = useState<Doing | null>(write === null ? null : "write");
  const name = w.firstName(c.name) || "them";
  const close = () => setDoing(null);
  const button = (what: Doing, words: string, look: "second" | "danger" = "second") => (
    <Button look={look} full onClick={() => setDoing(what)}>
      {words}
    </Button>
  );
  return (
    <Panel>
      <Stack gap={10}>
        <SmallTitle as="h2">Do something</SmallTitle>
        {button("write", `Write to ${name}`)}
        {c.hasAccount ? button("points", "Give points") : null}
        {can === "everything" && c.hasAccount ? button("join", "Join with another account") : null}
        {c.hasAccount ? button("sign_out", "Sign out everywhere") : null}
        {c.hasAccount ? button("send_data", "Send a copy of their data") : null}
        {can === "everything" && c.hasAccount ? button("delete", "Delete this account", "danger") : null}
        {c.stop ? button("resume", "Let them order again") : button("stop", "Stop this account", "danger")}
        <Muted size={14}>
          Each of these first asks for one line that says why. It goes in the log with your name.
        </Muted>
      </Stack>
      {doing === "write" ? <WriteSheet customer={c} name={name} about={write} onClose={close} /> : null}
      {doing && doing !== "write" ? (
        <WhySheet customer={c} doing={doing} step={stepsFor(name)[doing]} onClose={close} />
      ) : null}
    </Panel>
  );
}

function WhySheet({
  customer: c,
  doing,
  step,
  onClose,
}: {
  readonly customer: Customer;
  readonly doing: Exclude<Doing, "write">;
  readonly step: Step;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [points, setPoints] = useState("");
  const params = { id: c.id };
  const many = /^[-−+]?\d{1,6}$/.test(points.trim()) ? Number(points.trim().replace("−", "-")) : 0;
  return (
    <AskWhy
      title={step.title}
      text={step.text}
      button={step.button}
      danger={step.danger === true}
      onClose={onClose}
      check={() => {
        if (doing === "join" && !email.includes("@")) return "Which address does the other account have?";
        return doing === "points" && many === 0 ? "How many points? A whole number, like 50 or -50." : null;
      }}
      send={async (because, key) => {
        if (doing === "join") await askApi(joinCustomers, { params, body: { email: email.trim(), because } });
        else if (doing === "points")
          await askApi(changePoints, { params, body: { points: many, because } }, { key });
        else if (doing === "delete") await askApi(deleteCustomer, { params, body: { because } });
        else await askApi(doForCustomer, { params, body: { what: doing, because } });
        if (doing === "delete") router.push(paths.admin("customers"));
        router.refresh();
      }}
      says={(error) =>
        error.details.field === "points"
          ? `They have ${w.count(Number(error.details.have), "point")}. Nobody can lose more than that.`
          : (NO[String(error.details.why ?? error.code)] ?? null)
      }
    >
      {doing === "points" ? (
        <Field
          label="Points"
          inputMode="text"
          placeholder="50"
          help={`They have ${c.points?.now ?? 0} now.`}
          value={points}
          onChange={(e) => setPoints(e.target.value)}
        />
      ) : null}
      {doing === "join" ? (
        <Field
          label="Email of the other account"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      ) : null}
    </AskWhy>
  );
}

function WriteSheet({
  customer: c,
  name,
  about,
  onClose,
}: {
  readonly customer: Customer;
  readonly name: string;
  readonly about: string | null;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!body.trim()) return setWrong("There is nothing to send yet.");
    void run(
      async (key) => {
        const { talkId } = await askApi(
          writeToPerson,
          { params: { id: c.id }, body: { body, ...(about ? { number: about } : {}) } },
          { key },
        );
        router.push(paths.admin(`messages/talk/${talkId}`));
        router.refresh();
      },
      (error) => NO[String(error.details.why ?? "")] ?? null,
    );
  };
  return (
    <Sheet title={about ? `Write to ${name} about ${about}` : `Write to ${name}`} onClose={onClose}>
      <form onSubmit={send} noValidate className="stack" style={{ gap: 20 }}>
        <TextArea
          label={`What ${name} reads`}
          help="They get it by email and can answer there."
          rows={7}
          maxLength={4000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button type="submit" busy={busy}>
            Send
          </Button>
          <Button look="second" onClick={onClose}>
            Cancel
          </Button>
        </Row>
      </form>
    </Sheet>
  );
}
