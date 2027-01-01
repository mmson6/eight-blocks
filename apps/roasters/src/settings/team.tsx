import {
  type AnswerOf,
  answerAccessRequest,
  deleteInvite,
  getAccessRequest,
  getShopMenu,
  getTeam,
  invitePersonAgain,
  listShopDevices,
  type Role,
} from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { CARD_ROUND, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { Unfold } from "@eightblocks/phone/kit/unfold";
import { useLook } from "@eightblocks/phone/look/look";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { Face } from "../kit/face";
import { Pane } from "../kit/pane";
import { Hint, Tile } from "../kit/parts";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { useShop } from "../shop/shop";

type Team = AnswerOf<typeof getTeam>;

const renewTeam = () => renew(getTeam, getShopMenu, getAccessRequest);

/** Who works here, who was invited, and who asks to come in (8.5). Only an owner sees it. */
export function TeamPage() {
  const { shop, can } = useShop();
  const isPhone = useShape() === "phone";
  const of = useAsk(getTeam, { params: { shop } }, { keep: true, fresh: 30 });
  const invite = (
    <Button {...(isPhone ? { large: true } : { small: true, narrow: true })} icon="plus" to={paths.invite}>
      Invite somebody
    </Button>
  );
  if (!can.owner)
    return (
      <Pane title="Team" home={paths.shop}>
        <T k="body" tone="soft">
          Only an owner sees who is on the team, and invites somebody.
        </T>
      </Pane>
    );
  return (
    <Pane
      title="Team"
      home={paths.shop}
      gap={12}
      onRefresh={() => of.refetch()}
      {...(isPhone ? { footer: invite } : { right: invite })}
    >
      <Loaded of={of} needs="Your team">
        {(t) => <Shown team={t} />}
      </Loaded>
    </Pane>
  );
}

function Shown({ team: t }: { readonly team: Team }) {
  const { shop, work } = useShop();
  const devices =
    useAsk(listShopDevices, { params: { shop } }, { keep: true, fresh: 60 }).data?.devices ?? [];
  const isAlone = t.people.length === 1 && t.invites.length === 0 && t.requests.length === 0;
  // A phone can belong to the shop, too.
  const [kind = "tablet", another] = [...new Set(devices.map((d) => d.kind))];
  return (
    <>
      {t.requests.map((r) => (
        <Asks key={r.id} id={r.id} name={r.name} says={r.says} />
      ))}
      <Rows inset={72}>
        {t.people.map((p, i) => (
          <Row
            key={p.id}
            strong
            title={p.name || p.email}
            sub={roleLine(p)}
            picture={<Face name={p.name || p.email} at={i} />}
            {...(p.me ? {} : { to: paths.web(`/team/${p.id}`) })}
          />
        ))}
      </Rows>
      {isAlone ? (
        <Hint icon="people">You are alone here. Invite somebody, or add a tablet for the shop.</Hint>
      ) : null}
      <Rows inset={62}>
        <Row
          title={
            devices.length === 0
              ? "A tablet for the shop"
              : `${w.count(devices.length, another ? "device" : kind)} in the shop`
          }
          sub={
            devices.length === 0
              ? "It rings when somebody is at the counter"
              : w.sentence(w.list(devices.map((d) => w.goesOn(w.DEVICE_PLACES[d.place ?? "all"]))))
          }
          picture={<Tile icon="tablet" />}
          to={paths.shopAt("tablets")}
        />
      </Rows>
      {t.invites.length > 0 ? <Invited team={t} today={work.today} /> : null}
      {t.handOver ? (
        <Rows inset={62}>
          <Row
            title={`You are handing the roastery over to ${t.handOver.to}`}
            sub={t.handOver.confirmed ? "They have not said yes yet" : "It waits for your yes"}
            picture={<Tile icon="key" />}
            to={paths.web("/team/hand-over")}
          />
        </Rows>
      ) : null}
    </>
  );
}
const SEES: Partial<Readonly<Record<Role, string>>> = { accountant: ". Sees numbers, no customers" };
const roleLine = (p: Team["people"][number]): string =>
  `${w.roleName(p.role)}${SEES[p.role] ?? ""}${p.me ? ". That is you" : ""}`;

/** Somebody says that they work here. Whoever knows them lets them in. */
function Asks({
  id,
  name,
  says,
}: {
  readonly id: string;
  readonly name: string;
  readonly says: "owner" | "works_there";
}) {
  const { shop } = useShop();
  const { c } = useLook();
  const { data } = useAsk(getAccessRequest, { params: { shop, id } }, { keep: true, fresh: 60 });
  const { busy, wrong, run } = usePress();
  const first = w.firstName(name);
  const answer = (value: "staff" | "owner" | "unknown_person") =>
    run(async () => {
      await ask(answerAccessRequest, { params: { shop, id }, body: { answer: value } });
      await renewTeam();
      feel.done();
      say(value === "unknown_person" ? "Thank you. They do not get in." : `${first} is on your team now.`);
    });
  return (
    <Box gap={12} p={16} bg={c.card} round={CARD_ROUND}>
      <Box row gap={14}>
        <Face name={name} at={4} />
        <Box flex gap={1}>
          <T k="row" w={600}>
            {`${name} asks to join`}
          </T>
          <T k="rowSub" tone="soft">
            {[data?.email, says === "owner" ? "Says: “I own this shop”" : "Says: “I work here”"]
              .filter(Boolean)
              .join(". ")}
          </T>
        </Box>
      </Box>
      <Box row wrap gap={8}>
        <Button small flex busy={busy} onPress={() => void answer(says === "owner" ? "owner" : "staff")}>
          {says === "owner" ? "Yes, as an owner" : "Yes, as staff"}
        </Button>
        <Button kind="soft" small flex off={busy} onPress={() => void answer("unknown_person")}>
          {`I do not know ${first}`}
        </Button>
      </Box>
      <Wrong>{wrong}</Wrong>
    </Box>
  );
}

function Invited({ team: t, today }: { readonly team: Team; readonly today: string }) {
  const { shop } = useShop();
  const { busy, wrong, run } = usePress();
  const [open, setOpen] = useState<string | null>(null);
  const again = (id: string) =>
    run(async () => {
      await ask(invitePersonAgain, { params: { shop, id } });
      await renewTeam();
      setOpen(null);
      say("A new link is on its way. The old one does not work anymore.");
    });
  const back = (id: string) =>
    run(async () => {
      await ask(deleteInvite, { params: { shop, id } });
      await renewTeam();
      setOpen(null);
    });
  return (
    <>
      <Rows title="Invited" inset={72}>
        {t.invites.map((i) => (
          <Unfold
            key={i.id}
            title={i.email}
            sub={
              i.until < today
                ? `${w.roleName(i.role)}. The link has ended`
                : `${w.roleName(i.role)}. The link works until ${w.when(i.until, today)}`
            }
            picture={<Face name={i.email} at={3} />}
            isOpen={open === i.id}
            onPress={() => setOpen(open === i.id ? null : i.id)}
          >
            <Box row gap={8}>
              <Button kind="soft" small flex busy={busy} onPress={() => void again(i.id)}>
                Send it again
              </Button>
              <Button kind="soft" small flex busy={busy} onPress={() => void back(i.id)}>
                Take it back
              </Button>
            </Box>
          </Unfold>
        ))}
      </Rows>
      <Wrong>{wrong}</Wrong>
    </>
  );
}
