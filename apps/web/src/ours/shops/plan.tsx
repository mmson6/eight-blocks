"use client";

import { type OurShopPage, setShopPlan } from "@eightblocks/contracts";
import { isNotOpenYet } from "@eightblocks/core/live";
import { Button, Field, Grid, Muted, Panel, Select, SmallTitle, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../../browser/api";
import { useCall, Wrong } from "../../browser/use-call";

/** What the shop pays, until when, and something else for it (Web 10.8). */
export function PlanForm({ page: p, mayAll }: { readonly page: OurShopPage; readonly mayAll: boolean }) {
  const router = useRouter();
  const isOpen = !isNotOpenYet(p.state) && p.state.is !== "closed";
  const [plan, setPlan] = useState(p.plan?.code ?? "standard");
  const [from, setFrom] = useState((isOpen ? p.today : p.plan?.from) ?? p.today);
  const [until, setUntil] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  if (p.state.is === "closed" || p.state.is === "page_only") return null;
  const chosen = p.plans.find((x) => x.code === plan);
  const isNow = plan === p.plan?.code;
  // A dearer one waits 30 days for our letter to be read.
  const needsNotice = isOpen && chosen !== undefined && chosen.firstDay > p.today;
  const save = () => {
    if (!from) return setWrong("Which day does it begin?");
    void run(
      async () => {
        await askApi(setShopPlan, {
          params: { slug: p.slug },
          body: { plan, from, until: until || null },
        });
        router.refresh();
      },
      (error) => {
        const { why, firstDay } = error.details;
        return why === "notice"
          ? `It costs more, so it can begin on ${w.day(String(firstDay), p.today)} at the earliest, 30 days after our letter.`
          : why === "signed"
            ? "They signed something cheaper, so they cannot open on this one."
            : why === "days"
              ? "The last day comes before the first one, or the first day is over."
              : null;
      },
    );
  };
  return (
    <Panel>
      <Stack gap={14}>
        <SmallTitle as="h2">Fee plan</SmallTitle>
        <Text size={15}>
          {w.planSays(p.plan, { isOpen, signedBy: p.agreement?.name ?? null, today: p.today })}
        </Text>
        {p.given ? (
          <Text size={15}>
            Before that, from us: {p.given.name}, {w.monthDay(p.given.from)}
            {p.given.until ? ` to ${w.monthDay(p.given.until)}` : ""}.
          </Text>
        ) : null}
        {mayAll && p.plan ? (
          <>
            <Select
              label="Plan"
              value={plan}
              onChange={(e) => {
                setPlan(e.target.value);
                const next = p.plans.find((x) => x.code === e.target.value);
                if (isOpen && next && next.firstDay > from) setFrom(next.firstDay);
              }}
              options={p.plans.map((x) => ({ value: x.code, label: `${x.name}: ${w.ratesShort(x)}` }))}
            />
            <Grid cols={1} gap={12}>
              <Field label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
              <Field
                label="Until"
                optional
                type="date"
                value={until}
                onChange={(e) => setUntil(e.target.value)}
              />
            </Grid>
            <Muted size={14}>
              A first order, every one after, and their own customers, in percent.{" "}
              {needsNotice
                ? `This one costs more, so it begins ${w.monthDay(chosen.firstDay)} at the earliest. We write to them the moment you save.`
                : "A cheaper plan can begin any day. After its last day, what counted before comes back."}
            </Muted>
            <Wrong>{wrong}</Wrong>
            <Button look="second" full busy={busy} disabled={isNow && !until} onClick={save}>
              Save plan
            </Button>
          </>
        ) : null}
      </Stack>
    </Panel>
  );
}
