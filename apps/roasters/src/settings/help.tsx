import { placeTestOrder } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { Unfold } from "@eightblocks/phone/kit/unfold";
import { byOs } from "@eightblocks/phone/look/os";
import { useStatus } from "@eightblocks/phone/me/me";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { Linking } from "react-native";
import { Pane } from "../kit/pane";
import { Tile } from "../kit/parts";
import { paths } from "../paths";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";
import { useTablet } from "../shop/tablet";

interface Question {
  /** Another page can open this answer. */
  readonly key?: string;
  readonly asks: string;
  readonly says: string;
  /** Only for whoever sees amounts. */
  readonly isMoney?: boolean;
}
/** What people have asked before. Short, because somebody stands at the counter. */
const QUESTIONS: readonly Question[] = [
  {
    asks: "Somebody lost their code",
    says: "The name is enough, unless your shop asks for the code each time. Then press “They have no code” on the order, and look at a photo ID with the same name.",
  },
  {
    asks: "I pressed “All roasted” too early",
    says: "For ten minutes you can take it back at the roast, and nobody has heard of it. After that, say a new time under “Today”, and everybody who waits hears it.",
  },
  {
    asks: "The label printer does not print",
    says: "Open the box again and print once more: a label is paid only once. The printer has to be in the same Wi-Fi as this device. If it does not help, print on plain paper and tape it on.",
  },
  {
    asks: "The tablet does not ring",
    says: "An owner or a manager lets it ring now, under “Tablets”. Look at its volume, at a speaker that it plays to, and whether somebody has set it to quiet. While it is silent, the phones of the team ring.",
  },
  {
    key: "internet",
    asks: "The tablet has no internet",
    says: `Go on as always. It keeps what you hand over, roast, pack and weigh, and sends it as soon as it can. Then look at its settings: is the Wi-Fi on, and is it the one of the shop? That for guests often wants a new login in the morning, and no printer is found in it. ${byOs("If the iPad is locked in this app, press the button at its top or its side three times.", "If the tablet is locked in this app, hold “Back” and “Overview” together.")} Only labels, messages and what moves money need the internet.`,
  },
  {
    asks: "When does the money come?",
    says: "Every Friday, for all bags that people have in their hands by the Sunday before. “Payouts” shows each order to the cent.",
    isMoney: true,
  },
];

/** Somebody to talk to, a test order for somebody new, and what people ask (8.13). */
export function HelpPage({ about }: { readonly about?: string }) {
  const { shop, work, leads, seesMoney, worksThere } = useShop();
  const isShops = useTablet() !== null;
  const company = useStatus().data?.company;
  const go = useGo();
  const { busy, wrong, run } = usePress();
  const [open, setOpen] = useState<string | null>(
    () => QUESTIONS.find((q) => about !== undefined && q.key === about)?.asks ?? null,
  );
  const practice = () =>
    run(
      async () => {
        const { number } = await ask(placeTestOrder, { params: { shop } });
        await renewWork();
        say("This one is only for practice. Nobody pays, and it never counts.");
        go(paths.order(number));
      },
      (error) => (error.code === "too_late" ? "There is one already. You find it under “Orders”." : null),
    );
  return (
    <Pane title="Help" home={isShops ? paths.shop : paths.me} gap={14}>
      <Rows inset={62}>
        <Row
          title="Write to us"
          sub={`An answer within ${w.count(work.promises.answerHours, "working hour")}`}
          picture={<Tile icon="talk" />}
          {...(isShops
            ? { onPress: () => void Linking.openURL(`mailto:${company?.email ?? ""}`).catch(() => undefined) }
            : { to: paths.ours("/help") })}
        />
        {company?.phone ? (
          <Row
            title={`Call us: ${w.phoneNumber(company.phone)}`}
            sub="If nobody picks up, leave a message. We call back"
            picture={<Tile icon="phone" />}
            onPress={() => void Linking.openURL(`tel:${company.phone}`).catch(() => undefined)}
          />
        ) : null}
        {worksThere ? (
          <Row
            title="Something nobody should drink"
            sub="Take the roast off sale. It rings here day and night"
            picture={<Tile icon="warning" shade="red" />}
            to={paths.stopBatch("", "")}
          />
        ) : null}
        {leads && !isShops ? (
          <Row
            title="Practice with a test order"
            sub="For somebody new, or a new tablet. It never counts"
            picture={<Tile icon="people" />}
            busy={busy}
            onPress={() => void practice()}
          />
        ) : null}
      </Rows>
      <Wrong>{wrong}</Wrong>
      <Rows title="What people ask">
        {QUESTIONS.filter((x) => !x.isMoney || seesMoney).map((x) => (
          <Unfold
            key={x.asks}
            title={x.asks}
            isOpen={open === x.asks}
            onPress={() => setOpen(open === x.asks ? null : x.asks)}
          >
            <T k="body" tone="soft">
              {x.says}
            </T>
          </Unfold>
        ))}
      </Rows>
      <Rows title="The small print">
        <Row title="Privacy" to={paths.ours("/privacy")} />
        <Row title="Terms" to={paths.ours("/terms")} />
        <Row title="Open-source parts" to={paths.licenses()} />
      </Rows>
    </Pane>
  );
}
