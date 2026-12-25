"use client";

import {
  type Customer,
  deleteCustomer,
  doForCustomer,
  joinCustomers,
  type StaffCan,
  writeToPerson,
} from "@hereabouts/contracts";
import { Button, Field, Muted, P, Panel, Row, Sheet, SmallTitle, Stack, TextArea } from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

type Doing = "write" | "join" | "sign_out" | "send_data" | "delete" | "stop" | "resume";

interface Step {
  readonly title: string;
  readonly text: string;
  readonly button: string;
  readonly danger?: boolean;
}
const stepsFor = (name: string): Readonly<Record<Exclude<Doing, "write">, Step>> => ({
  join: {
    title: "Join with another account",
    text: `The other account becomes part of this one: its orders, shelf, follows and addresses. ${name} signs in with this one from then on. It cannot be undone.`,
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
    text: "They get an email with a link. It works for 7 days, and only for them.",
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
    text: `No new orders from this email. Paid ones go on, and ${name} can still write to us.`,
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
  const [because, setBecause] = useState("");
  const [email, setEmail] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (doing === "join" && !email.includes("@"))
      return setWrong("Which address does the other account have?");
    if (because.trim().length < 3) return setWrong("Say why, in one line.");
    const params = { id: c.id };
    void run(
      async () => {
        if (doing === "join") await askApi(joinCustomers, { params, body: { email: email.trim(), because } });
        else if (doing === "delete") await askApi(deleteCustomer, { params, body: { because } });
        else await askApi(doForCustomer, { params, body: { what: doing, because } });
        onClose();
        if (doing === "delete") router.push(paths.admin("customers"));
        router.refresh();
      },
      (error) => NO[String(error.details.why ?? error.code)] ?? null,
    );
  };
  return (
    <Sheet title={step.title} onClose={onClose}>
      <form onSubmit={send} noValidate className="stack" style={{ gap: 20 }}>
        <P>{step.text}</P>
        {doing === "join" ? (
          <Field
            label="Email of the other account"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        ) : null}
        <Field
          label="Why"
          help="One line for the log. Customers never see it."
          maxLength={500}
          value={because}
          onChange={(e) => setBecause(e.target.value)}
        />
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button type="submit" look={step.danger ? "danger" : "main"} busy={busy}>
            {step.button}
          </Button>
          <Button look="second" onClick={onClose}>
            Cancel
          </Button>
        </Row>
      </form>
    </Sheet>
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
