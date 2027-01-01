import { type AnswerOf, listOrders, listRegularOrders, type OrderBrief } from "@eightblocks/contracts";
import { regularIsOn } from "@eightblocks/core/live";
import { type LongList, useAsk, useAskPages } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { BagPicture, Thumb } from "@eightblocks/phone/kit/coffee";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { openMenu } from "@eightblocks/phone/kit/menu";
import { Page } from "@eightblocks/phone/kit/page";
import { Press } from "@eightblocks/phone/kit/press";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { On, T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { useMe } from "@eightblocks/phone/me/me";
import * as w from "@eightblocks/words";
import { View } from "react-native";
import { BagSign, YouSign } from "../kit/tops";
import { FromUs } from "../me/from-us";
import { paths } from "../paths";
import { NearbyToday } from "../shop/nearby";
import { asksForRefund, cardOfOrder, earlierSays } from "./brief";
import { useBuyAgain } from "./buy-again";
import { useOrderMenu } from "./order-menu";
import { coffeesOf } from "./words";

type Orders = AnswerOf<typeof listOrders>;

/** Orders (App 5.1), and before the first one (5.2). */
export function OrdersScreen() {
  const me = useMe();
  const list = useAskPages(
    listOrders,
    (before) => ({ query: before ? { before } : {} }),
    (page) => page.next,
    { when: Boolean(me), keep: true, fresh: 15 },
  );
  const regular = useAsk(listRegularOrders, {}, { when: Boolean(me), keep: true });
  const refresh = () => Promise.all([list.of.refetch(), regular.refetch()]);
  const first = list.of.data?.[0];
  const isEmpty =
    me === null ||
    (first && first.now.length + first.earlier.length + (regular.data?.regular.length ?? 0) === 0);
  return (
    <Page
      isTab
      leave="none"
      title="Orders"
      right={
        <>
          <BagSign />
          <YouSign />
        </>
      }
      {...(me ? { onRefresh: refresh } : {})}
    >
      <FromUs />
      {isEmpty ? (
        <NothingYet isSignedIn={Boolean(me)} />
      ) : (
        <Loaded of={list.of}>
          {(pages) => <All pages={pages} list={list} regular={regular.data?.regular ?? []} />}
        </Loaded>
      )}
    </Page>
  );
}

function All({
  pages,
  list: { more, isComing },
  regular,
}: {
  readonly pages: readonly Orders[];
  readonly list: LongList<Orders>;
  readonly regular: AnswerOf<typeof listRegularOrders>["regular"];
}) {
  const again = useBuyAgain();
  const now = pages[0]?.now ?? [];
  // Between two answers an order can move from one page to the next.
  const earlier = [...new Map(pages.flatMap((p) => p.earlier).map((o) => [o.number, o])).values()];
  return (
    <>
      {now.length > 0 ? (
        <Box gap={12}>
          {now.map((o) => (
            <NowCard key={o.number} order={o} />
          ))}
        </Box>
      ) : null}
      <Rows>
        {regular.map((r) => (
          <Row
            key={r.id}
            icon="repeat"
            sign="brown"
            title={w.shortCoffee(r.coffee.name)}
            sub={regularIsOn(r.state) ? w.sentence(w.everyWeeks(r.everyWeeks)) : "Paused"}
            to={paths.regular(r.id)}
          />
        ))}
      </Rows>
      {earlier.length > 0 ? (
        <Rows title="Earlier" inset={80}>
          {earlier.map((o) => (
            <Row
              key={o.number}
              strong
              picture={<Thumb look={o.look} />}
              title={coffeesOf(o.coffees)}
              sub={earlierSays(o)}
              to={paths.order(o.number)}
              hasWords
              control={
                o.again.length > 0 && !asksForRefund(o) ? (
                  <Button
                    small
                    narrow
                    kind="soft"
                    onPress={() => again(o.again)}
                    label={`Buy ${coffeesOf(o.coffees)} again`}
                  >
                    Again
                  </Button>
                ) : undefined
              }
            />
          ))}
        </Rows>
      ) : null}
      {more ? (
        <Button kind="soft" onPress={more} busy={isComing}>
          Show older orders
        </Button>
      ) : null}
      {earlier.length > 0 ? (
        <Rows>
          <Row icon="heart" sign="berry" title="What I have tried" sub="With your notes" to={paths.tried} />
        </Rows>
      ) : null}
    </>
  );
}

/** One order on its way, on the color of its coffee. */
export function NowCard({ order: o }: { readonly order: OrderBrief }) {
  const { text } = useLook();
  const menu = useOrderMenu();
  const field = fieldOf(o.look.color);
  return (
    <On field={field}>
      <Press
        feel="card"
        round={byOs(30, 26)}
        to={paths.order(o.number)}
        onHold={() => openMenu({ items: menu(o), picture: <Inside order={o} /> })}
        style={{ minHeight: 172 * Math.min(text, 1.3), backgroundColor: field.field, overflow: "hidden" }}
      >
        <Inside order={o} />
      </Press>
    </On>
  );
}

function Inside({ order: o }: { readonly order: OrderBrief }) {
  const field = fieldOf(o.look.color);
  const says = cardOfOrder(o);
  return (
    <On field={field}>
      <Box flex row at="stretch" style={{ minHeight: 172, backgroundColor: field.field, overflow: "hidden" }}>
        <Box flex spread="between" py={18} style={{ paddingLeft: 20 }}>
          <T k="dateLarge">{says.day}</T>
          <Box>
            <T k="row" w={700}>
              {says.title}
            </T>
            <T k="small" tone="soft">
              {says.text}
            </T>
          </Box>
        </Box>
        <Box w={136} style={{ marginRight: 6 }}>
          <View style={{ position: "absolute", top: 16, left: 5 }}>
            <BagPicture look={o.look} height={210} alt={coffeesOf(o.coffees)} />
          </View>
        </Box>
        <View
          style={{
            position: "absolute",
            left: 0,
            bottom: 0,
            height: 5,
            width: `${says.part * 100}%`,
            backgroundColor: field.ink,
            opacity: 0.55,
          }}
        />
      </Box>
    </On>
  );
}

function NothingYet({ isSignedIn }: { readonly isSignedIn: boolean }) {
  return (
    <>
      <Card gap={14}>
        <T k="heroSmall">Nothing ordered yet.</T>
        <T k="body" tone="soft">
          {isSignedIn
            ? "Your orders, dates and receipts live here."
            : "Your orders, dates and receipts live here. Bought as a guest? Sign in with the same email and they appear."}
        </T>
        <Box row wrap gap={10}>
          <Button narrow to={paths.shop}>
            See coffee
          </Button>
          {isSignedIn ? null : (
            <Button narrow kind="soft" to={paths.signin("/orders")}>
              Sign in
            </Button>
          )}
        </Box>
      </Card>
      {isSignedIn ? null : (
        <Rows>
          <Row
            icon="mail"
            sign="gray"
            title="Find an order without an account"
            sub="We send you a link"
            to={paths.findOrder}
          />
        </Rows>
      )}
      <NearbyToday />
    </>
  );
}
