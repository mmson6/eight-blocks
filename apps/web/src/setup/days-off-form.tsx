"use client";

import { type AnswerOf, addDaysOff, lookAtDaysOff } from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Field,
  Grid,
  Inline,
  Muted,
  Note,
  Panel,
  Row,
  SmallTitle,
  Split,
  Stack,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { plusDays } from "../work/line-words";

type Look = AnswerOf<typeof lookAtDaysOff>;

/** Closed for some days, and what that touches (Web 8.10). */
export function DaysOffForm({ shop, today }: { readonly shop: string; readonly today: string }) {
  const router = useRouter();
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [reason, setReason] = useState("");
  const [look, setLook] = useState<Look | null>(null);
  const { busy, wrong, setWrong, run } = useCall();
  const last = until || from;
  const fits = from !== "" && last >= from;
  useEffect(() => {
    if (!fits) return setLook(null);
    let over = false;
    askApi(lookAtDaysOff, { params: { shop }, query: { from, until: last } })
      .then((a) => !over && setLook(a))
      .catch(() => undefined);
    return () => {
      over = true;
    };
  }, [fits, from, last, shop]);
  const full = look?.roasts.filter((r) => r.orders > 0) ?? [];
  const empty = look?.roasts.filter((r) => r.orders === 0) ?? [];
  const save = () => {
    if (!fits)
      return setWrong(from === "" ? "Choose the first day." : "The last day comes before the first one.");
    void run(async () => {
      await askApi(addDaysOff, {
        params: { shop },
        body: { from, until: last, reason: reason.trim() || null },
      });
      router.push(paths.shop(shop, "days"));
      router.refresh();
    });
  };
  return (
    <Split
      width={320}
      gap={[28, 64]}
      side={
        <Panel>
          <Stack gap={20}>
            <Stack gap={8}>
              <SmallTitle as="h2">If a roast has orders</SmallTitle>
              <Muted as="p" size={16}>
                We ask you to move them to another day before you save. Each customer gets one email and can
                take a refund instead.
              </Muted>
            </Stack>
            <Stack gap={8}>
              <SmallTitle as="h2">If a bag waits for pickup</SmallTitle>
              <Muted as="p" size={16}>
                Whoever it belongs to gets one email, and we hold it as many days longer as you are closed.
              </Muted>
            </Stack>
          </Stack>
        </Panel>
      }
    >
      <Stack gap={24}>
        <Grid cols={2} gap={16}>
          <Field
            label="From"
            type="date"
            min={today}
            max={plusDays(today, 365)}
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setWrong("");
            }}
          />
          <Field
            label="To"
            type="date"
            min={from || today}
            max={plusDays(today, 480)}
            value={last}
            onChange={(e) => {
              setUntil(e.target.value);
              setWrong("");
            }}
          />
        </Grid>
        <Field
          label="Reason, for customers"
          optional
          maxLength={60}
          placeholder="Memorial Day"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        {full.length > 0 ? (
          <Note
            kind="look"
            title={
              full.length === 1
                ? "One roast has orders"
                : `${w.sentence(w.numberWord(full.length))} roasts have orders`
            }
          >
            {full.map((r, i) => (
              <span key={r.id}>
                {i > 0 ? " " : ""}
                {w.day(r.on, today)} has {w.count(r.orders, "order")}.{" "}
                <Inline to={paths.shop(shop, `roasts/${r.on}/move`)}>Move it first</Inline>.
              </span>
            ))}
          </Note>
        ) : empty.length > 0 ? (
          <Note
            title={
              empty.length === 1
                ? "One roast is affected"
                : `${w.sentence(w.numberWord(empty.length))} roasts are affected`
            }
            live={false}
          >
            {w.list(empty.map((r) => w.day(r.on, today)))} {empty.length === 1 ? "has" : "have"} no orders
            yet.
            {look?.next ? ` Customers will see ${w.day(look.next, today)} as the next roast.` : ""}
          </Note>
        ) : null}
        {look && look.waiting > 0 ? (
          <Muted as="p">
            {w.count(look.waiting, "bag")} {look.waiting === 1 ? "waits" : "wait"} for pickup. Whoever{" "}
            {look.waiting === 1 ? "it belongs" : "they belong"} to has more time, and we write to them.
          </Muted>
        ) : null}
        <Wrong>{wrong}</Wrong>
        <Row gap={12} wrap>
          <Button busy={busy} disabled={full.length > 0} onClick={save}>
            Save
          </Button>
          <ButtonLink look="second" to={paths.shop(shop, "days")}>
            Cancel
          </ButtonLink>
        </Row>
      </Stack>
    </Split>
  );
}
