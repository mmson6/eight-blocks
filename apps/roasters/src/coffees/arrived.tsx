import { type AnswerOf, getArrived, getGreen, getGreenHere, greenArrived } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { StillComing } from "@eightblocks/phone/kit/loaded";
import { Switch } from "@eightblocks/phone/kit/pick";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { feel } from "@eightblocks/phone/platform/feel";
import { useTyped } from "@eightblocks/phone/platform/typed";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Choice, Hint } from "../kit/parts";
import { paths } from "../paths";
import { useTrouble } from "../shop/pulse";
import { useShop } from "../shop/shop";
import { useTap, whyNot } from "../taps/use-tap";
import { oddDelivery, pounds } from "./arrived-rules";
import { lb } from "./tab";

/** Green coffee stands in the shop (5.12). Whoever leads it says what it cost, too, and everybody else only what it is. */
export function ArrivedSheet() {
  const { can } = useShop();
  // Without a signal it is written down all the same, and the page Green coffee asks for the price later. What is on the screen stays as it was
  // when somebody opened it.
  const hasNoSignal = useTrouble() !== null;
  const [withPrice] = useState(can.manager && !hasNoSignal);
  return withPrice ? <WithPrice /> : <WithoutPrice />;
}

/** Nothing in the list: they write its name. */
const NEW = "new";

type Arrived = AnswerOf<typeof getArrived>;
function WithPrice() {
  const { lot = "" } = useLocalSearchParams<{ lot?: string }>();
  const { shop } = useShop();
  const of = useAsk(getArrived, { params: { shop } }, { fresh: 30 });
  if (!of.data)
    return (
      <Sheet title="Green arrived">
        <StillComing of={[of]} />
      </Sheet>
    );
  return <Form page={of.data} asked={lot} />;
}

/** Everything on the form. It is there again after a call, or after somebody at the counter. */
interface Draft {
  readonly lotId: string;
  readonly isMore: boolean;
  readonly weight: string | null;
  readonly name: string;
  readonly seller: string;
  readonly paid: string | null;
  readonly delivery: string;
  readonly isPaid: boolean;
}
function Form({ page: p, asked }: { readonly page: Arrived; readonly asked: string }) {
  const { shop, work } = useShop();
  const back = useBack(paths.green);
  const { busy, wrong, run } = usePress();
  const waits = p.lots.filter((l) => l.waits);
  const others = p.lots.filter((l) => !l.waits);
  const start = p.lots.find((l) => l.id === asked) ?? waits[0] ?? null;
  const [typed, setTyped, wasSent] = useTyped<Draft | null>("arrived", null);
  // What somebody had begun is about this coffee, or nobody has named one.
  const goesOn =
    typed !== null &&
    (asked === "" || typed.lotId === asked) &&
    (typed.lotId === NEW || p.lots.some((l) => l.id === typed.lotId));
  const draft: Draft = goesOn
    ? typed
    : {
        lotId: start?.id ?? (others[0] ? "" : NEW),
        isMore: start !== null && !start.waits,
        weight: null,
        name: "",
        seller: "",
        paid: null,
        delivery: "",
        isPaid: false,
      };
  const change = (some: Partial<Draft>) => setTyped({ ...draft, ...some });
  const { lotId, isMore, weight, name, seller, paid, delivery, isPaid } = draft;
  const lot = p.lots.find((l) => l.id === lotId) ?? null;
  const text = weight ?? String(lot?.waits?.pounds ?? lot?.bagLb ?? "");
  const n = pounds(text);
  const usualPound = lot?.waits?.centsPerLb ?? lot?.centsPerLb ?? null;
  const total = paid ?? (usualPound && n ? w.centsInField(Math.round(usualPound * n)) : "");
  const cents = w.centsTyped(total);
  const freight = delivery.trim() === "" ? 0 : w.centsTyped(delivery);
  const aPound = n && cents !== null && freight !== null ? Math.round((cents + freight) / n) : null;
  const dearer = aPound !== null && lot?.centsPerLb != null ? aPound - lot.centsPerLb : null;
  const aBag = dearer !== null && lot?.bag ? Math.round(dearer * lot.bag.greenLb) : 0;
  const { data: here } = useAsk(getGreenHere, { params: { shop } }, { keep: true, fresh: 30 });
  const odd = oddDelivery({
    aPound,
    before: lot?.centsPerLb ?? null,
    // What waits for its price has been written down by somebody else, and here it gets one.
    today: lot && !lot.waits ? (here?.arrivedToday.find((a) => a.lot === lot.id) ?? null) : null,
  });
  /** They have read what is odd, and it is right all the same. */
  const [isSure, setIsSure] = useState<string | null>(null);
  const isReady =
    lotId !== "" &&
    n !== null &&
    cents !== null &&
    cents > 0 &&
    freight !== null &&
    (lot !== null || name.trim() !== "");
  const save = () => {
    if (odd && isSure !== odd) return setIsSure(odd);
    void run(async (key) => {
      if (!n || cents === null || freight === null) return;
      await ask(
        greenArrived,
        {
          params: { shop },
          body: {
            purchaseId: lot?.waits?.id ?? null,
            lotId: lot?.id ?? null,
            ...(lot ? {} : { name: name.trim() }),
            supplierId: lot?.supplierId ?? null,
            ...(seller.trim() && !lot?.supplierId ? { supplierName: seller.trim() } : {}),
            pounds: n,
            centsPerLb: Math.max(1, Math.round(cents / n)),
            deliveryCents: freight,
            on: lot?.waits?.arrivedOn ?? work.today,
            code: null,
            receiptId: null,
            paid: isPaid,
          },
        },
        { key },
      );
      wasSent();
      await renew(getGreen, getArrived, getGreenHere);
      feel.done();
      say(`${lb(n)} of ${w.shortCoffee(lot?.name ?? name.trim())} ${n === 1 ? "is" : "are"} on the shelf.`);
      back();
    });
  };
  const choose = (id: string) => {
    feel.tick();
    change({ lotId: id, weight: null, paid: null });
  };
  const line = (l: Arrived["lots"][number]) => (
    <Row
      key={l.id}
      title={w.shortCoffee(l.name)}
      sub={
        l.waits
          ? [
              lb(l.waits.pounds),
              l.waits.arrivedOn
                ? `came in ${w.onDay(l.waits.arrivedOn, work.today)}${l.waits.by ? `, says ${l.waits.by}` : ""}`
                : l.waits.expectedOn
                  ? `expected ${w.onDay(l.waits.expectedOn, work.today)}`
                  : "on the way",
            ].join(", ")
          : `Bags of ${l.bagLb} lb`
      }
      on={l.id === lotId}
      unmarked
      picture={<Choice on={l.id === lotId} />}
      onPress={() => choose(l.id)}
    />
  );
  return (
    <Sheet
      title="Green arrived"
      footer={
        <>
          <Wrong>{wrong ?? (odd && isSure === odd ? odd : null)}</Wrong>
          <Button large busy={busy} off={!isReady} onPress={save}>
            {odd && isSure === odd ? "Yes, that is right" : "It is on the shelf"}
          </Button>
        </>
      }
    >
      <Rows title={waits.length > 0 ? "On the way" : "Which coffee?"} inset={56}>
        {waits.map(line)}
        {waits.length > 0 && !isMore ? (
          <Row
            title="Something else"
            unmarked
            picture={<Choice on={false} />}
            onPress={() => change({ isMore: true })}
          />
        ) : null}
        {isMore || waits.length === 0 ? others.map(line) : null}
        {isMore || waits.length === 0 ? (
          <Row
            title="One that is not in the list"
            on={lotId === NEW}
            unmarked
            picture={<Choice on={lotId === NEW} />}
            onPress={() => choose(NEW)}
          />
        ) : null}
      </Rows>
      {lotId === NEW ? (
        <Fields>
          <Field
            name="What it is called"
            value={name}
            onChange={(next) => change({ name: next })}
            placeholder="Kenya Nyeri"
            maxLength={80}
          />
          <Field
            name="Who sold it"
            value={seller}
            onChange={(next) => change({ seller: next })}
            maxLength={120}
          />
        </Fields>
      ) : null}
      <Fields note="All bags together, in pounds. You can also write 60 kg.">
        <Field
          name="How much is it?"
          value={text}
          onChange={(next) => change({ weight: next })}
          keyboardType="numbers-and-punctuation"
          maxLength={12}
          wrong={text.trim() && n === null ? "Type the weight, like 132, or 60 kg." : undefined}
        />
      </Fields>
      <Fields>
        <Field
          name="You paid for the coffee"
          value={total}
          onChange={(next) => change({ paid: next })}
          keyboardType="decimal-pad"
          placeholder="693.00"
          maxLength={10}
        />
        <Field
          name="You paid for the delivery"
          value={delivery}
          onChange={(next) => change({ delivery: next })}
          keyboardType="decimal-pad"
          placeholder="0.00"
          maxLength={10}
        />
      </Fields>
      {aPound !== null && aPound > 0 ? (
        <Hint icon="chart">
          {`Each pound costs you ${w.usd(aPound)}${freight ? ", delivery included" : ""}.${
            aBag !== 0 && lot?.bag
              ? ` A bag of ${w.shortCoffee(lot.bag.coffee)} leaves you ${w.usd(Math.abs(aBag))} ${aBag > 0 ? "less" : "more"} than before.`
              : " From now on every number uses it."
          }`}
        </Hint>
      ) : null}
      <Rows>
        <Row
          title="It is paid already"
          sub="Then it is in your costs, too"
          control={
            <Switch label="It is paid already" on={isPaid} onChange={(next) => change({ isPaid: next })} />
          }
        />
      </Rows>
    </Sheet>
  );
}

interface CameIn {
  readonly chosen: string | null;
  readonly weight: string | null;
  readonly name: string;
}
const NOTHING_YET: CameIn = { chosen: null, weight: null, name: "" };
function WithoutPrice() {
  const { shop, work } = useShop();
  const of = useAsk(getGreenHere, { params: { shop } }, { keep: true, fresh: 15 });
  const back = useBack(paths.coffees);
  const { busy, wrong, run } = useTap();
  const [isSure, setIsSure] = useState<string | null>(null);
  const [typed, setTyped, wasSent] = useTyped<CameIn | null>("came-in", null);
  const { chosen, weight, name } = typed ?? NOTHING_YET;
  const change = (some: Partial<CameIn>) => setTyped({ chosen, weight, name, ...some });
  if (!of.data)
    return (
      <Sheet title="Green came in">
        <StillComing of={[of]} />
      </Sheet>
    );
  const { waits, lots, arrivedToday } = of.data;
  const at = chosen ?? waits[0]?.id ?? "";
  const wait = waits.find((x) => x.id === at) ?? null;
  const lot = lots.find((x) => x.id === at) ?? null;
  const text = weight ?? (wait ? String(wait.pounds) : lot ? String(lot.bagLb) : "");
  const n = pounds(text);
  const odd = oddDelivery({
    aPound: null,
    before: null,
    today: lot ? (arrivedToday.find((a) => a.lot === lot.id) ?? null) : null,
  });
  const save = async () => {
    if (!n) return;
    if (odd && isSure !== odd) return setIsSure(odd);
    const isDone = await run(
      {
        what: "green_here",
        purchase: wait?.id ?? null,
        lot: lot?.id ?? null,
        name: wait || lot ? null : name.trim(),
        pounds: n,
      },
      (code) => (code === "too_late" ? "Somebody has said it already." : whyNot(code)),
    );
    if (!isDone) return;
    wasSent();
    say(`Thank you. ${lb(n)} of ${wait?.name ?? lot?.name ?? name.trim()} ${n === 1 ? "is" : "are"} here.`);
    back();
  };
  const choose = (id: string) => {
    feel.tick();
    change({ chosen: id, weight: null });
  };
  return (
    <Sheet
      title="Green came in"
      footer={
        <>
          <Wrong>{wrong ?? (odd && isSure === odd ? odd : null)}</Wrong>
          <Button
            large
            busy={busy}
            off={at === "" || n === null || (at === NEW && !name.trim())}
            onPress={() => void save()}
          >
            {odd && isSure === odd ? "Yes, another one" : "It is on the shelf"}
          </Button>
        </>
      }
    >
      {arrivedToday.map((a) => (
        <Hint key={`${a.lot} ${a.pounds}`} icon="check" shade="green">
          {`${lb(a.pounds)} of ${a.name} came in today${a.by ? `, says ${a.by}` : ""}.`}
        </Hint>
      ))}
      <Rows title="What arrived?" inset={56}>
        {waits.map((x) => (
          <Row
            key={x.id}
            title={`${x.name}, ${lb(x.pounds)}`}
            sub={[
              x.from ? `From ${x.from}` : null,
              x.expectedOn ? `expected ${w.onDay(x.expectedOn, work.today)}` : null,
            ]
              .filter(Boolean)
              .join(", ")}
            on={x.id === at}
            unmarked
            picture={<Choice on={x.id === at} />}
            onPress={() => choose(x.id)}
          />
        ))}
        {lots.map((x) => (
          <Row
            key={x.id}
            title={x.name}
            on={x.id === at}
            unmarked
            picture={<Choice on={x.id === at} />}
            onPress={() => choose(x.id)}
          />
        ))}
        <Row
          title="Something else"
          on={at === NEW}
          unmarked
          picture={<Choice on={at === NEW} />}
          onPress={() => choose(NEW)}
        />
      </Rows>
      <Fields note="All bags together, in pounds. You can also write 60 kg.">
        {at === NEW ? (
          <Field
            name="What stands on the bag?"
            value={name}
            onChange={(next) => change({ name: next })}
            maxLength={120}
          />
        ) : null}
        <Field
          name="How much is it?"
          value={text}
          onChange={(next) => change({ weight: next })}
          keyboardType="numbers-and-punctuation"
          maxLength={12}
          wrong={text.trim() && n === null ? "Type the weight, like 132, or 60 kg." : undefined}
        />
      </Fields>
      <Hint icon="dollar">Whoever leads the shop adds what it cost.</Hint>
    </Sheet>
  );
}
