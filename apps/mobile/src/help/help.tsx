import { listOrders, listTalks, type Talk } from "@eightblocks/contracts";
import { isTalkNews } from "@eightblocks/core/live";
import { useAsk } from "@eightblocks/phone/api/query";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { StillComing } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { useMe } from "@eightblocks/phone/me/me";
import * as w from "@eightblocks/words";
import { cardOfOrder } from "../orders/brief";
import { paths } from "../paths";
import { usePromises } from "./use-promises";

/** Short questions, answers that somebody can act on, and a person (App 8.24). */
export function HelpScreen() {
  const me = useMe();
  const { status, promises } = usePromises();
  const when = Boolean(me);
  const orders = useAsk(listOrders, { query: {} }, { keep: true, when }).data?.now ?? [];
  const talks = (useAsk(listTalks, {}, { keep: true, when, fresh: 15 }).data?.talks ?? []).filter((t) =>
    isTalkNews(t.state),
  );
  return (
    <Page title="Help" home={paths.you}>
      {talks.length > 0 ? (
        <Rows title="You and us">
          {talks.map((t) => (
            <Row
              key={t.id}
              icon="talk"
              sign={t.state.is === "open" ? "gray" : "green"}
              title={
                t.state.is === "open"
                  ? "We are on it"
                  : t.with === "shop" && t.shop
                    ? w.lineFrom(t.shop)
                    : "We answered"
              }
              sub={t.orderNumber ? `About ${t.orderNumber}` : w.shorten(firstLine(t), 60)}
              to={t.orderNumber ? paths.talk(t.orderNumber, t.with) : paths.thread(t.id)}
            />
          ))}
        </Rows>
      ) : null}
      {orders.length > 0 ? (
        <Rows title="About an order" inset={80}>
          {orders.slice(0, 3).map((o) => {
            const says = cardOfOrder(o);
            return (
              <Row
                key={o.number}
                strong
                picture={<Thumb look={o.look} size={48} />}
                title={says.title}
                sub={says.text}
                to={paths.problem(o.number)}
              />
            );
          })}
        </Rows>
      ) : null}
      <Rows>
        <Row
          icon="talk"
          sign="green"
          title="Write to us"
          sub={
            promises
              ? `A person answers within ${w.workingHours(promises.answerHours)}`
              : "A person answers, Monday to Friday"
          }
          to={paths.contact()}
        />
      </Rows>
      {promises ? (
        w.help(promises).map((part, p) => (
          <Rows key={part.title} title={part.title}>
            {part.answers.map((a, n) => (
              <Row key={a.ask} title={a.ask} to={paths.answer(p, n)} />
            ))}
          </Rows>
        ))
      ) : (
        <StillComing of={[status]} />
      )}
    </Page>
  );
}

const firstLine = (t: Talk): string => t.lines.find((l) => l.author === "customer")?.body ?? t.about;
