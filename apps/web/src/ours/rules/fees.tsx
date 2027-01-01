"use client";

import {
  addFeePlan,
  changeFeePlan,
  deleteFeePlan,
  type OurFeesPage,
  type Rates,
  takeFeeBack,
} from "@eightblocks/contracts";
import { Button, Field, Grid, Icon, Muted, Note, Row, Sheet, Stack, Table, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../../browser/api";
import { useCall, Wrong } from "../../browser/use-call";
import { bpsOf, percentInField } from "../../numbers/typed";
import { AskWhy } from "../ask-why";

type Plan = OurFeesPage["plans"][number];

/** Every plan, with what is coming (Web 10.13). */
export function PlanTable({ page: p, mayAll }: { readonly page: OurFeesPage; readonly mayAll: boolean }) {
  const [open, setOpen] = useState<Plan | "new" | null>(null);
  const [told, setTold] = useState<string | null>(null);
  return (
    <Stack gap={16}>
      <Table
        caption="Fee plans"
        columns={[
          { name: "Plan", width: "26%" },
          { name: "First order", right: true, width: "15%" },
          { name: "Repeat", right: true, width: "13%" },
          { name: "Their own customer", right: true, width: "18%" },
          { name: "Roasteries", right: true, width: "14%" },
          { name: <span className="sr-only">Change it</span> },
        ]}
        rows={p.plans.map((plan) => {
          const edit = mayAll ? (
            <Button
              key="e"
              look="second"
              small
              aria-label={`Edit ${plan.name}`}
              onClick={() => setOpen(plan)}
            >
              Edit
            </Button>
          ) : null;
          const coming = plan.coming
            ? `From ${w.monthDay(plan.coming.on)}: ${w.ratesShort(plan.coming)}`
            : null;
          return {
            key: plan.family,
            cells: [
              <Stack key="n">
                <span>{plan.name}</span>
                {coming ? <Muted size={13}>{coming}</Muted> : null}
              </Stack>,
              w.percent(plan.first),
              w.percent(plan.repeat),
              w.percent(plan.own),
              String(plan.shops),
              edit,
            ],
            phone: {
              title: plan.name,
              sub: (
                <>
                  {`${w.percent(plan.first)} first, ${w.percent(plan.repeat)} repeat, ${w.percent(plan.own)} own`}
                  <br />
                  {w.count(plan.shops, "roastery", "roasteries")}
                  {coming ? (
                    <>
                      <br />
                      {coming}
                    </>
                  ) : null}
                </>
              ),
              action: edit,
            },
          };
        })}
      />
      {mayAll ? (
        <div>
          <Button look="second" small onClick={() => setOpen("new")}>
            <Icon name="plus" size={18} />
            New plan
          </Button>
        </div>
      ) : null}
      <div role="status">{told ? <Note title={told} live={false} /> : null}</div>
      {open ? (
        <PlanSheet
          plan={open === "new" ? null : open}
          firstDay={p.firstDay}
          today={p.today}
          onClose={() => setOpen(null)}
          onDone={setTold}
        />
      ) : null}
    </Stack>
  );
}

const RATES = [
  ["first", "First order"],
  ["repeat", "Repeat"],
  ["own", "Their own"],
] as const;

function PlanSheet({
  plan,
  firstDay,
  today,
  onClose,
  onDone,
}: {
  /** null: a new one. */
  readonly plan: Plan | null;
  readonly firstDay: string;
  readonly today: string;
  readonly onClose: () => void;
  readonly onDone: (told: string) => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(plan?.name ?? "");
  const [typed, setTyped] = useState({
    first: plan ? percentInField(plan.first) : "",
    repeat: plan ? percentInField(plan.repeat) : "",
    own: plan ? percentInField(plan.own) : "0",
  });
  const [from, setFrom] = useState(firstDay);
  const [takesBack, setTakesBack] = useState(false);
  const { busy, wrong, setWrong, run } = useCall();
  const read = (): Rates | null => {
    const [first, repeat, own] = [bpsOf(typed.first), bpsOf(typed.repeat), bpsOf(typed.own)];
    return first === null || repeat === null || own === null ? null : { first, repeat, own };
  };
  const rates = read();
  const goesUp =
    plan !== null &&
    rates !== null &&
    plan.keepsRates &&
    (rates.first > plan.first || rates.repeat > plan.repeat || rates.own > plan.own);
  const goesDown =
    plan !== null &&
    rates !== null &&
    plan.keepsRates &&
    !goesUp &&
    (rates.first < plan.first || rates.repeat < plan.repeat || rates.own < plan.own);
  const shops = plan ? w.count(plan.shops, "roastery", "roasteries") : "";
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim().length < 2) return setWrong("How is it called?");
    if (!rates || Object.values(rates).some((bps) => bps < 0 || bps > 5000)) {
      return setWrong("Three numbers from 0 to 50, like 25 or 12.5.");
    }
    void run(
      async () => {
        if (!plan) {
          await askApi(addFeePlan, { body: { name: name.trim(), rates } });
          onDone(`${name.trim()} is there. A roastery gets it on its own page.`);
        } else {
          const answer = await askApi(changeFeePlan, {
            params: { family: plan.family },
            body: { name: name.trim(), rates, from: goesUp ? from : null },
          });
          onDone(
            answer.from
              ? `${name.trim()} changes ${answer.from === today ? "today" : `on ${w.monthDay(answer.from)}`}. ${
                  answer.told === 0
                    ? "No roastery has it, so nobody had to hear it."
                    : `${w.sentence(w.numberWord(answer.told))} ${answer.told === 1 ? "letter is" : "letters are"} on the way.`
                }`
              : `${name.trim()} is saved.`,
          );
        }
        onClose();
        router.refresh();
      },
      (error) =>
        error.details.why === "name"
          ? "Another plan has this name."
          : error.details.why === "notice"
            ? `The first day can be ${w.day(String(error.details.firstDay), today)}, 30 days after our letters.`
            : error.details.why === "one_is_coming"
              ? "Another change of this plan is on its way. Take it back first, or wait for its first day."
              : null,
    );
  };
  const remove = () =>
    run(
      async () => {
        await askApi(deleteFeePlan, { params: { family: plan?.family ?? "" } });
        onDone(`${plan?.name} is deleted.`);
        onClose();
        router.refresh();
      },
      (error) => (error.code === "too_late" ? "A roastery has had it, so it stays." : null),
    );
  if (plan?.coming && takesBack) {
    const { on } = plan.coming;
    return (
      <AskWhy
        title={`Take back the fee of ${w.monthDay(on)}`}
        text="What the roasteries pay today goes on. Everybody who got our letter hears that nothing changes after all."
        button="Take it back"
        onClose={onClose}
        send={async (because) => {
          const { told } = await askApi(takeFeeBack, { params: { family: plan.family }, body: { because } });
          onDone(`Nothing changes on ${w.monthDay(on)}. ${told === 0 ? "" : "The roasteries hear it now."}`);
          router.refresh();
        }}
        says={(error) =>
          error.code === "changed_meanwhile"
            ? "It has begun already."
            : error.code === "too_late"
              ? "A roastery has signed for it, and one of its rates is lower than today. So it comes."
              : null
        }
      />
    );
  }
  return (
    <Sheet title={plan ? `Edit ${plan.name}` : "New plan"} onClose={onClose}>
      <form onSubmit={save} noValidate>
        <Stack gap={18}>
          {plan?.coming ? (
            <Note kind="look" live={false} title={`Other rates come on ${w.monthDay(plan.coming.on)}`}>
              <span>
                {w.ratesShort(plan.coming)}: a first order, every one after, and their own customers.{" "}
                <button type="button" className="inline" onClick={() => setTakesBack(true)}>
                  Take it back
                </button>
              </span>
            </Note>
          ) : null}
          <Field label="Name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          <Grid cols={[1, 3]} gap={14}>
            {RATES.map(([key, label]) => (
              <Field
                key={key}
                label={label}
                inputMode="decimal"
                value={typed[key]}
                onChange={(e) => {
                  setTyped({ ...typed, [key]: e.target.value });
                  setWrong("");
                }}
              />
            ))}
          </Grid>
          {goesUp ? (
            <>
              <div className="narrow-tool">
                <Field
                  label="First day"
                  type="date"
                  min={firstDay}
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                />
              </div>
              <Text size={15}>
                It costs more, so it begins 30 days after our letters at the earliest. They leave when you
                save{plan.shops > 0 ? `, to ${shops}` : ""}. Whoever gives notice before that day keeps the
                rate of today until the last order.
              </Text>
            </>
          ) : goesDown ? (
            <Text size={15}>
              It costs less, so it counts from now on
              {plan.shops > 0 ? `, and ${shops} hear it today` : ""}.
            </Text>
          ) : null}
          <Wrong>{wrong}</Wrong>
          <Row gap={10} wrap>
            <Button type="submit" busy={busy} full="phone">
              Save
            </Button>
            {plan && !plan.keepsRates ? (
              <Button look="danger" full="phone" onClick={() => void remove()}>
                Delete it
              </Button>
            ) : null}
          </Row>
        </Stack>
      </form>
    </Sheet>
  );
}

/** What holds for all of them. */
export function FeeNotes({ page: p }: { readonly page: OurFeesPage }) {
  return (
    <Stack gap={12}>
      <Note live={false} title="Past orders never change">
        <span>Each order keeps a copy of the rate it was sold at.</span>
      </Note>
      <Note live={false} title="A higher rate needs 30 days">
        <span>
          You name the first day, and we write to every shop on the plan. A lower rate can start today.
        </span>
      </Note>
      {p.partners.map((m) => (
        <Note
          key={m.market}
          live={false}
          title={`Early partners${p.partners.length > 1 ? ` in ${m.market}` : ""}: ${m.taken} of ${m.places} places`}
        >
          <span>
            {m.taken < m.places
              ? `The next ${w.count(m.places - m.taken, "shop reads", "shops read")} this plan on their agreement, for ${m.months} months from the day they open. Whoever comes later starts on Standard.`
              : "All places are taken. Every new shop starts on Standard."}
          </span>
        </Note>
      ))}
    </Stack>
  );
}
