"use client";

import {
  type AlertTopic,
  type AnswerOf,
  deleteInvite,
  type getTeam,
  invitePerson,
  invitePersonAgain,
  setAlerts,
} from "@hereabouts/contracts";
import {
  Button,
  ButtonLink,
  Field,
  Grid,
  Inline,
  Lined,
  Muted,
  Note,
  Row,
  Rule,
  Select,
  SmallTitle,
  Split,
  Stack,
  Table,
  type TableRow,
  Text,
  Toggle,
} from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import { useRouter } from "next/navigation";
import { type FormEvent, Fragment, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { ROLES, roleOf, type TeamRole } from "./team-words";

type Team = AnswerOf<typeof getTeam>;

/** Who works here, who was invited, who asks, and what this person hears about (Web 9.4). */
export function TeamPage({
  shop,
  team,
  today,
  owner,
}: {
  readonly shop: string;
  readonly team: Team;
  readonly today: string;
  readonly owner: boolean;
}) {
  if (!owner) {
    return (
      <div className="narrow-tool">
        <Alerts shop={shop} alerts={team.alerts} />
      </div>
    );
  }
  return (
    <Split width={360} gap={[32, 40]} side={<Alerts shop={shop} alerts={team.alerts} />}>
      <Stack gap={20}>
        {team.stillRight ? (
          <Note kind="look" title="Is this still right?">
            <span>
              Once a year we ask you to look at your name, address, phone and bank.{" "}
              <Inline to={paths.shop(shop, "check")}>Look at them</Inline>
            </span>
          </Note>
        ) : null}
        {team.requests.map((r) => (
          <Note key={r.id} kind="look" title={`${r.name} asks to join`}>
            <span>
              {r.says === "owner" ? "As the owner of this shop. " : "As somebody who works here. "}
              <Inline to={paths.shop(shop, `team/requests/${r.id}`)}>Answer</Inline>
            </span>
          </Note>
        ))}
        {team.handOver ? (
          <Note kind="look" title={`You are handing the roastery over to ${team.handOver.to}`}>
            <span>
              {team.handOver.confirmed ? "They have not said yes yet. " : "It waits for your yes. "}
              <Inline to={paths.shop(shop, "team/hand-over")}>Look at it</Inline>
            </span>
          </Note>
        ) : null}
        <People shop={shop} team={team} today={today} />
        <AddSomeone shop={shop} />
        <Stack gap={6}>
          {team.leavesOn ? (
            <Text as="p" size={16}>
              You stop selling here. The last day for new orders is {w.day(team.leavesOn, today)}.{" "}
              <Inline to={paths.shop(shop, "leave")}>Look at the dates</Inline>
            </Text>
          ) : (
            <Row gap={24} wrap>
              <a className="link" href={paths.shop(shop, "team/hand-over")}>
                Hand over the roastery
              </a>
              <a className="link" href={paths.shop(shop, "leave")}>
                Stop selling here
              </a>
            </Row>
          )}
        </Stack>
      </Stack>
    </Split>
  );
}

function People({
  shop,
  team,
  today,
}: {
  readonly shop: string;
  readonly team: Team;
  readonly today: string;
}) {
  const rows: TableRow[] = team.people.map((p) => {
    const name = p.name || p.email;
    const role = roleOf(p.role);
    const edit = p.me ? null : (
      <ButtonLink key="edit" look="second" small to={paths.shop(shop, `team/${p.id}`)} label={`Edit ${name}`}>
        Edit
      </ButtonLink>
    );
    return {
      key: p.id,
      cells: [p.me ? `${name}, you` : name, `${role?.name}: ${role?.short}`, edit],
      phone: { title: p.me ? `${name}, you` : name, sub: `${role?.name}: ${role?.short}`, action: edit },
    };
  });
  const invites: TableRow[] = team.invites.map((i) => {
    const text = `Invited ${w.monthDay(i.sentOn)}, ${roleOf(i.role)?.name.toLowerCase()}. Works until ${w.day(i.until, today)}`;
    const again = <Invited key="again" shop={shop} id={i.id} email={i.email} />;
    return {
      key: i.id,
      cells: [
        <span key="mail" className="t--break">
          {i.email}
        </span>,
        text,
        again,
      ],
      phone: { title: <span className="t--break">{i.email}</span>, sub: text, action: again },
    };
  });
  return (
    <Table
      caption="The team"
      columns={[
        { name: "Name", width: "34%" },
        { name: "Can do" },
        { name: <span className="sr-only">Change</span>, width: "20%" },
      ]}
      rows={[...rows, ...invites]}
    />
  );
}

/** An invite that nobody has used: once more, or take it back. */
function Invited({
  shop,
  id,
  email,
}: {
  readonly shop: string;
  readonly id: string;
  readonly email: string;
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const [sent, setSent] = useState(false);
  return (
    <Stack gap={4}>
      <Button
        look="second"
        small
        busy={busy}
        aria-label={`${sent ? "Sent" : "Send again"} to ${email}`}
        onClick={() =>
          void run(async () => {
            await askApi(invitePersonAgain, { params: { shop, id } });
            setSent(true);
            router.refresh();
          })
        }
      >
        {sent ? "Sent" : "Send again"}
      </Button>
      <button
        type="button"
        className="link"
        aria-label={`Take it back, the invite of ${email}`}
        onClick={() =>
          void run(async () => {
            await askApi(deleteInvite, { params: { shop, id } });
            router.refresh();
          })
        }
      >
        Take it back
      </button>
      <Wrong>{wrong}</Wrong>
    </Stack>
  );
}

function AddSomeone({ shop }: { readonly shop: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<TeamRole>("staff");
  const [sentTo, setSentTo] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const send = (event: FormEvent) => {
    event.preventDefault();
    const to = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(to)) return setWrong("Type an email, like name@example.com.");
    void run(
      async () => {
        await askApi(invitePerson, { params: { shop }, body: { email: to, role } });
        setSentTo(to);
        setEmail("");
        router.refresh();
      },
      (error) => (error.details.why === "on_the_team" ? "They are on your team already." : null),
    );
  };
  return (
    <Lined>
      <form onSubmit={send} noValidate>
        <Stack gap={12}>
          <SmallTitle as="h2">Add someone</SmallTitle>
          <Grid cols={[1, 2]} gap={12}>
            <Field
              label="Email"
              type="email"
              inputMode="email"
              autoComplete="off"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setWrong("");
                setSentTo("");
              }}
            />
            <Select
              label="Can do"
              value={role}
              onChange={(e) => setRole(e.target.value as TeamRole)}
              options={ROLES.map((r) => ({ value: r.value, label: r.name }))}
            />
          </Grid>
          <Muted size={14}>{roleOf(role)?.long}.</Muted>
          <Wrong>{wrong}</Wrong>
          <div role="status">
            {sentTo ? (
              <Text size={15}>The invite is on its way to {sentTo}. It works for a week.</Text>
            ) : null}
          </div>
          <div>
            <Button type="submit" look="second" busy={busy}>
              Send an invite
            </Button>
          </div>
        </Stack>
      </form>
    </Lined>
  );
}

const ALERTS: readonly { readonly topic: AlertTopic; readonly name: string; readonly sub: string }[] = [
  { topic: "new_order_each", name: "New orders", sub: "Email for each one" },
  { topic: "new_orders_daily", name: "One email a day instead", sub: "At 6:15 pm, after the cutoff" },
  { topic: "browser_sound", name: "Sound in the browser", sub: "When Today is open" },
  { topic: "pickup_waiting", name: "Pickup waiting 3 days", sub: "So you can call or ship" },
];

/** What this person hears about. It counts at once, and it is only theirs. */
function Alerts({ shop, alerts: first }: { readonly shop: string; readonly alerts: Team["alerts"] }) {
  const [alerts, setAll] = useState(first);
  const { wrong, run } = useCall();
  const change = (topic: AlertTopic, on: boolean) => {
    const before = alerts;
    const next = { ...alerts, [topic]: on };
    // One email for each order, or one a day: never both.
    if (on && topic === "new_order_each") next.new_orders_daily = false;
    if (on && topic === "new_orders_daily") next.new_order_each = false;
    setAll(next);
    void run(async () => {
      try {
        await askApi(setAlerts, { params: { shop }, body: { alerts: { [topic]: on } } });
      } catch (error) {
        setAll(before);
        throw error;
      }
    });
  };
  return (
    <Lined as="section">
      <SmallTitle as="h2">Alerts for you</SmallTitle>
      <Stack gap={2}>
        {ALERTS.map((a, i) => (
          <Fragment key={a.topic}>
            {i > 0 ? <Rule /> : null}
            <Toggle
              label={a.name}
              sub={a.sub}
              on={alerts[a.topic] ?? false}
              onChange={(on) => change(a.topic, on)}
            />
          </Fragment>
        ))}
      </Stack>
      <Wrong>{wrong}</Wrong>
    </Lined>
  );
}
