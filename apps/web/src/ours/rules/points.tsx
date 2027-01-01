"use client";

import {
  type OurPointsPage,
  type PointsRules,
  setOurPoints,
  takeBackOurPoints,
} from "@eightblocks/contracts";
import {
  Button,
  Check,
  Field,
  Grid,
  Muted,
  Note,
  Panel,
  Row,
  Select,
  Stack,
  Text,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../../browser/api";
import { useCall, Wrong } from "../../browser/use-call";
import { AskWhy } from "../ask-why";

const FOR_A_DOLLAR = [100, 50, 25, 20, 10] as const;
/** "50 (2¢ each)" */
const worth = (n: number): string => `${n} (${100 / n}¢ each)`;

const says = (r: PointsRules): string =>
  [
    `${w.count(r.perDollar, "point")} for each dollar of coffee`,
    `${r.forADollar} are worth $1`,
    `they end after ${r.months} months without an order`,
    r.alsoWithoutFee ? "also where we earn nothing" : "none where we earn nothing",
    ...(r.alsoWithDiscount ? [] : ["none on an order with a discount"]),
    r.forAFriend > 0
      ? `${r.forAFriend} for each of the two when somebody brings a friend`
      : "nobody can bring a friend",
  ].join(", ");

/** What points bring, what they are worth, and when they end (Web 10.14). */
export function PointsForm({ page: p, mayAll }: { readonly page: OurPointsPage; readonly mayAll: boolean }) {
  const router = useRouter();
  const [f, setF] = useState({
    perDollar: String(p.now.perDollar),
    forADollar: String(p.now.forADollar),
    months: String(p.now.months),
    alsoWithoutFee: p.now.alsoWithoutFee,
    alsoWithDiscount: p.now.alsoWithDiscount,
    forAFriend: String(p.now.forAFriend),
    from: "",
  });
  const [stays, setStays] = useState(false);
  const { busy, wrong, setWrong, run } = useCall();
  const set = (some: Partial<typeof f>) => {
    setF({ ...f, ...some });
    setWrong("");
  };
  const whole = (text: string) => (/^\d{1,4}$/.test(text.trim()) ? Number(text.trim()) : null);
  const [perDollar, months, forAFriend] = [whole(f.perDollar), whole(f.months), whole(f.forAFriend)];
  const forADollar = Number(f.forADollar) as PointsRules["forADollar"];
  /** Somebody who has points loses by it, so they hear it thirty days before. */
  const isWorse = forADollar > p.now.forADollar || (months !== null && months < p.now.months);
  const firstDay = isWorse ? p.firstDay : p.today;
  const when = (day: string) => w.monthDay(day, p.today);
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (perDollar === null || perDollar > 10) return setWrong("Points for a dollar: a number up to 10.");
    if (months === null || months < 6 || months > 60)
      return setWrong("They end after 6 to 60 months without an order.");
    if (forAFriend === null || forAFriend > 1000)
      return setWrong("For a friend: a number up to 1000. 0 ends it.");
    if (f.from && f.from < firstDay)
      return setWrong(`The first day can be ${when(firstDay)} at the earliest.`);
    void run(
      async () => {
        await askApi(setOurPoints, {
          body: {
            perDollar,
            forADollar,
            months,
            alsoWithoutFee: f.alsoWithoutFee,
            alsoWithDiscount: f.alsoWithDiscount,
            forAFriend,
            from: f.from || null,
          },
        });
        router.refresh();
      },
      (error) =>
        error.details.why === "nothing_changes"
          ? "That is what counts already."
          : w.whyNotThatDay(error.details, p.today),
    );
  };
  return (
    <Stack gap={16} as="section" aria-label="Points">
      <Title>Points</Title>
      <Text>
        {w.sentence(says(p.now))}. Since {when(p.now.from)}. We pay them, not the roaster.
      </Text>
      {p.next ? (
        <Note kind="calm" live={false} title={`From ${when(p.next.from)} it is different`}>
          <span>{w.sentence(says(p.next))}.</span>
          {mayAll ? (
            <div style={{ paddingTop: 8 }}>
              <Button look="second" small onClick={() => setStays(true)}>
                Take it back
              </Button>
            </div>
          ) : null}
        </Note>
      ) : null}
      {mayAll && !p.next ? (
        <Panel>
          <form onSubmit={save} noValidate>
            <Stack gap={18}>
              <Grid cols={[1, 3]} gap={14}>
                <Field
                  label="Points per $1 spent"
                  inputMode="numeric"
                  value={f.perDollar}
                  onChange={(e) => set({ perDollar: e.target.value })}
                />
                <Select
                  label="Points worth $1"
                  value={f.forADollar}
                  onChange={(e) => set({ forADollar: e.target.value })}
                  options={FOR_A_DOLLAR.map((n) => ({ value: String(n), label: worth(n) }))}
                />
                <Field
                  label="End after, months unused"
                  inputMode="numeric"
                  value={f.months}
                  onChange={(e) => set({ months: e.target.value })}
                />
              </Grid>
              <Check checked={f.alsoWithoutFee} onChange={(e) => set({ alsoWithoutFee: e.target.checked })}>
                Give points on orders where we earn nothing
              </Check>
              <Check
                checked={f.alsoWithDiscount}
                onChange={(e) => set({ alsoWithDiscount: e.target.checked })}
              >
                Give points on discounted orders
              </Check>
              <Grid cols={[1, 2]} gap={14}>
                <Field
                  label="For bringing a friend, each of the two"
                  inputMode="numeric"
                  value={f.forAFriend}
                  help="When the friend has the first coffee. 0: nobody can invite."
                  onChange={(e) => set({ forAFriend: e.target.value })}
                />
                <Field
                  label="First day (optional)"
                  type="date"
                  min={firstDay}
                  value={f.from}
                  help={
                    isWorse
                      ? `People lose by it. ${w.count(p.out.people, "person", "people")} with points ${p.out.people === 1 ? "hears" : "hear"} it today, and it counts from ${when(p.firstDay)} at the earliest.`
                      : "Without a day it counts from now on."
                  }
                  onChange={(e) => set({ from: e.target.value })}
                />
              </Grid>
              <Wrong>{wrong}</Wrong>
              <Row>
                <Button type="submit" busy={busy} full="phone">
                  Save
                </Button>
              </Row>
            </Stack>
          </form>
        </Panel>
      ) : null}
      <Muted size={15}>
        An order keeps the points of its day. What people have is a debt of ours, and it stands in the books
        every night.
      </Muted>
      {stays ? (
        <AskWhy
          title="The rules stay as they are"
          text="What was announced does not come. Everybody who had our letter hears it."
          button="Take it back"
          onClose={() => setStays(false)}
          send={async (because) => {
            await askApi(takeBackOurPoints, { body: { because } });
            router.refresh();
          }}
        />
      ) : null}
    </Stack>
  );
}
