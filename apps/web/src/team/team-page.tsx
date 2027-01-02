"use client";

import {
  type AnswerOf,
  deleteInvite,
  type getPhoneAlerts,
  type getTeam,
  invitePerson,
  invitePersonAgain,
} from "@eightblocks/contracts";
import { INVITE_DAYS, TELL_SHOP_ON_DAY } from "@eightblocks/core/live";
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
  Select,
  SmallTitle,
  Split,
  Stack,
  Table,
  type TableRow,
  Text,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { type AlertChoice, AlertToggles } from "./alert-toggles";
import { PhoneAlerts } from "./phone-alerts";
import { ROLES, roleOf, type TeamRole } from "./team-words";
import { AppForShops } from "./the-app";

type Team = AnswerOf<typeof getTeam>;

/** Who works here, who was invited, who asks, and what this person hears about (Web 9.4). */
export function TeamPage({
  shop,
  team,
  today,
  owner,
  leads,
  phone,
  shopHours,
  numbers,
}: {
  readonly shop: string;
  readonly team: Team;
  readonly today: string;
  readonly owner: boolean;
  /** Owner or manager: the tablets of the shop are theirs to add. */
  readonly leads: boolean;
  /** What comes to the phone of this person. */
  readonly phone: AnswerOf<typeof getPhoneAlerts>;
  readonly shopHours: number;
  /** They see the numbers of the shop, and can hear about them. */
  readonly numbers: boolean;
}) {
  const mine = (
    <Stack gap={28}>
      <Alerts shop={shop} alerts={team.alerts} numbers={numbers} />
      {phone.alerts.length > 0 ? (
        <PhoneAlerts shop={shop} today={today} shopHours={shopHours} alerts={phone} />
      ) : null}
    </Stack>
  );
  if (!owner) {
    return (
      <Stack gap={28} className="narrow-tool">
        {leads ? <ToTheTablets shop={shop} hasTablet={phone.hasTablet} /> : null}
        {mine}
      </Stack>
    );
  }
  return (
    <Split width={360} gap={[32, 40]} side={mine}>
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
        <ToTheTablets shop={shop} hasTablet={phone.hasTablet} />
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

/** What belongs to the shop and not to a person. */
const ToTheTablets = ({ shop, hasTablet }: { readonly shop: string; readonly hasTablet: boolean }) => (
  <Lined as="section">
    <Stack gap={12}>
      <SmallTitle as="h2">Tablets and phones of the shop</SmallTitle>
      <Muted as="p">
        {hasTablet
          ? "The one at the counter rings when somebody says “I am here”."
          : "A tablet at the counter rings when somebody says “I am here”, and everybody on the shift can use it. An old iPad is enough."}
      </Muted>
      <div>
        <ButtonLink look="second" small to={paths.shop(shop, "team/devices")}>
          {hasTablet ? "Look at them" : "Add one"}
        </ButtonLink>
      </div>
      <AppForShops />
    </Stack>
  </Lined>
);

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
      // "Send again" makes a new one for the same address, and the button goes on saying "Sent".
      key: i.email,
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
    if (!w.isEmail(to)) return setWrong("Type an email, like name@example.com.");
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
              <Text size={15}>
                The invite is on its way to {sentTo}. It works for {w.span(INVITE_DAYS)}.
              </Text>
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

const ALERTS: readonly AlertChoice[] = [
  { topic: "new_order_each", name: "New orders", sub: "Email for each one" },
  { topic: "new_orders_daily", name: "One email a day instead", sub: "At 6:15 pm, after the cutoff" },
  { topic: "browser_sound", name: "Sound in the browser", sub: "When Today is open" },
  {
    topic: "pickup_waiting",
    name: `Pickup waiting ${TELL_SHOP_ON_DAY} days`,
    sub: "Email in the morning, so you can write to them",
  },
  { topic: "problem", name: "A problem was reported", sub: "Email at once. The page shows it anyway" },
];

const Alerts = ({
  shop,
  alerts,
  numbers,
}: {
  readonly shop: string;
  readonly alerts: Team["alerts"];
  readonly numbers: boolean;
}) => (
  <Lined as="section">
    <SmallTitle as="h2">Alerts for you</SmallTitle>
    {/* The accountant hears about tax dates only, and that switch stands with the numbers. */}
    <AlertToggles shop={shop} alerts={alerts} choices={ALERTS.filter((a) => a.topic in alerts)} />
    {numbers ? (
      <Muted size={14}>
        <Inline to={paths.shop(shop, "review/alerts")}>Alerts about your numbers</Inline>
      </Muted>
    ) : null}
  </Lined>
);
