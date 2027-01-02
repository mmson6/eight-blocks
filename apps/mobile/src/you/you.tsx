import { getAccount, getMyInvite, getTaste, listCards, listRegularOrders } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Icon } from "@eightblocks/phone/kit/icon";
import { Page } from "@eightblocks/phone/kit/page";
import { Press } from "@eightblocks/phone/kit/press";
import { Round } from "@eightblocks/phone/kit/round";
import { CARD_ROUND, Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { useMe } from "@eightblocks/phone/me/me";
import * as w from "@eightblocks/words";
import { cardName } from "../me/cards";
import { useNewNotices } from "../me/new-notices";
import { paths } from "../paths";

const Gear = () => <Round icon="gear" label="Settings" to={paths.settings} />;

/** The account (App 8.1), and what works without one (8.2). */
export function YouScreen() {
  const me = useMe();
  if (me === null) return <Guest />;
  return <Mine name={me?.name} email={me?.email} points={me?.points} />;
}

function Guest() {
  return (
    <Page title="You" leave="close" home={paths.today} right={<Gear />}>
      <Card p={20} gap={14}>
        <T k="coffee">Keep your orders in one place.</T>
        <T k="body" tone="soft">
          Points, regular orders, and your shelf on every phone you use.
        </T>
        <Button to={paths.signin(String(paths.you))}>Sign in or join</Button>
      </Card>
      <Rows>
        <Row
          icon="box"
          sign="brown"
          title="Find an order"
          sub="With the email you used"
          to={paths.findOrder}
        />
        <Row icon="help" sign="gray" title="Help" to={paths.help} />
      </Rows>
    </Page>
  );
}

function Mine({
  name,
  email,
  points,
}: {
  readonly name: string | undefined;
  readonly email: string | undefined;
  readonly points: number | undefined;
}) {
  const when = email !== undefined;
  const account = useAsk(getAccount, {}, { keep: true, when });
  const taste = useAsk(getTaste, {}, { keep: true, when }).data;
  const regular = useAsk(listRegularOrders, {}, { keep: true, when }).data?.regular;
  const cards = useAsk(listCards, {}, { when, fresh: 60 }).data?.cards;
  const invite = useAsk(getMyInvite, {}, { keep: true, when }).data?.invite;
  const news = useNewNotices();
  const a = account.data;
  const now = a?.points ?? points ?? 0;
  const some = (n: number | undefined) => (n ? String(n) : undefined);
  return (
    <Page
      title={name?.trim() || "You"}
      sub={email}
      leave="close"
      home={paths.today}
      right={<Gear />}
      onRefresh={account.refetch}
    >
      <Points now={now} worthCents={a?.pointsWorthCents ?? 0} />
      <Rows>
        <Row icon="bell" title="Notices" end={news > 0 ? `${news} new` : undefined} to={paths.notices} />
        <Row
          icon="heart"
          sign="berry"
          title="Following"
          end={a && a.following > 0 ? w.count(a.following, "roaster") : undefined}
          to={paths.following}
        />
        <Row
          icon="leaf"
          sign="green"
          title="My taste"
          end={taste?.taste ? w.taste(taste.taste.family) : undefined}
          to={paths.myTaste}
        />
        <Row
          icon="repeat"
          sign="brown"
          title="Regular orders"
          end={some(regular?.length)}
          to={paths.regulars}
        />
      </Rows>
      <Rows>
        <Row icon="pin" sign="brown" title="Addresses" end={some(a?.addresses)} to={paths.addresses} />
        <Row
          icon="card"
          sign="steel"
          title="Cards"
          end={cards?.length === 1 && cards[0] ? cardName(cards[0]) : some(cards?.length)}
          to={paths.cards}
        />
        <Row icon="person" sign="gray" title="Name and email" to={paths.details} />
      </Rows>
      <Rows>
        <Row icon="gift" sign="berry" title="Send coffee as a gift" to={paths.gift()} />
        {invite ? (
          <Row
            icon="talk"
            sign="green"
            title={`Bring a friend, get ${w.count(invite.points, "point")}`}
            to={paths.invite}
          />
        ) : null}
        <Row icon="help" sign="gray" title="Help" to={paths.help} />
      </Rows>
    </Page>
  );
}

function Points({ now, worthCents }: { readonly now: number; readonly worthCents: number }) {
  const { c } = useLook();
  return (
    <Press
      feel="card"
      to={paths.points}
      round={CARD_ROUND}
      style={{ backgroundColor: c.blue, padding: 20, flexDirection: "row", alignItems: "center", gap: 12 }}
    >
      <Box flex>
        <T k="coffee" color={c.onBlue}>
          {w.count(now, "point")}
        </T>
        <T k="small" color={c.onBlue}>
          {worthCents > 0 ? `${w.usd(worthCents)} off your next bag` : "You get some with every bag"}
        </T>
      </Box>
      <Icon name="next" size={20} color={c.onBlue} stroke={2.4} />
    </Press>
  );
}
