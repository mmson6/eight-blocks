import type { RoasterPage } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Box } from "../kit/box";
import { Button } from "../kit/button";
import { Thumb } from "../kit/coffee";
import { Icon } from "../kit/icon";
import { Loaded } from "../kit/loaded";
import { Page } from "../kit/page";
import { Press } from "../kit/press";
import { Card, Row, Rows } from "../kit/rows";
import { T } from "../kit/text";
import { fieldOf } from "../look/colors";
import { useLook } from "../look/look";
import { paths } from "../paths";
import { shortCoffee } from "../shop/words";
import { useFollow } from "./follow";
import { type MonthDay, monthOf } from "./month";
import { useRoaster } from "./use-roaster";

/** The roast days of a month and what is roasted on them (App 3.12). */
export function ScheduleScreen() {
  const { shop = "" } = useLocalSearchParams<{ shop: string }>();
  const page = useRoaster(shop);
  return (
    <Page
      title="Roast schedule"
      sub={page.data?.name}
      home={paths.roaster(shop)}
      onRefresh={page.refetch}
      footer={page.data && page.data.kind === "shop" ? <TellMe roaster={page.data} /> : undefined}
    >
      <Loaded of={page}>
        {(r) => (
          <>
            <Month roaster={r} />
            {r.plan.length > 0 ? (
              <Rows
                inset={80}
                note={r.roastDays.length > 0 ? `Every ${w.weekdays(r.roastDays)}.` : undefined}
              >
                {r.plan.map((line) => {
                  const [first] = line.coffees;
                  const names = line.coffees.map((c) => shortCoffee(c.name)).join(", ");
                  return (
                    <Row
                      key={line.on}
                      strong
                      picture={first ? <Thumb look={first.look} /> : undefined}
                      title={w.longDay(line.on)}
                      sub={`${names}. Order by ${w.deadline(line.orderBy, r.timeZone, r.market.today)}`}
                      to={
                        first && line.coffees.length === 1
                          ? paths.coffee(r.slug, first.slug)
                          : paths.roaster(r.slug)
                      }
                    />
                  );
                })}
              </Rows>
            ) : (
              <T k="body" tone="soft">
                No roast is planned right now.
              </T>
            )}
          </>
        )}
      </Loaded>
    </Page>
  );
}

function TellMe({ roaster }: { readonly roaster: RoasterPage }) {
  const { press, busy } = useFollow(roaster);
  return (
    <Button kind="soft" icon={roaster.following ? "check" : "bell"} onPress={press} busy={busy}>
      {roaster.following ? "We tell you before each roast" : "Tell me before each roast"}
    </Button>
  );
}

const WEEK = ["S", "M", "T", "W", "T", "F", "S"] as const;

function Month({ roaster: r }: { readonly roaster: RoasterPage }) {
  const { today } = r.market;
  const [ahead, setAhead] = useState(0);
  const month = monthOf(r, ahead);
  const step = (by: number, icon: "back" | "next", label: string, off: boolean) => (
    <Press
      label={label}
      off={off}
      quick
      onPress={() => setAhead(ahead + by)}
      style={{
        width: 44,
        height: 44,
        alignItems: "center",
        justifyContent: "center",
        opacity: off ? 0.3 : 1,
      }}
    >
      <Icon name={icon} size={20} stroke={2.2} />
    </Press>
  );
  return (
    <Card p={14}>
      <Box row spread="between" pb={4}>
        <T w={600} style={{ paddingLeft: 6 }}>
          {month.name}
        </T>
        <Box row>
          {step(-1, "back", "The month before", ahead === 0)}
          {step(1, "next", "The next month", ahead >= 2)}
        </Box>
      </Box>
      <Box row aria-hidden>
        {WEEK.map((d, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: two days begin with the same letter
          <Box key={i} flex at="center" pb={4}>
            <T k="tiny" tone="soft" maxFontSizeMultiplier={1.2}>
              {d}
            </T>
          </Box>
        ))}
      </Box>
      {month.weeks.map((week) => (
        <Box key={week.find((d) => d)?.on} row>
          {week.map((d, i) => (
            <Day key={d?.on ?? i} day={d} today={today} />
          ))}
        </Box>
      ))}
    </Card>
  );
}

function Day({ day: d, today }: { readonly day: MonthDay | null; readonly today: string }) {
  const { c } = useLook();
  const field = d?.color ? fieldOf(d.color) : null;
  if (!d) return <Box flex h={48} />;
  return (
    <Box
      flex
      h={48}
      at="center"
      spread="center"
      accessible
      accessibilityLabel={`${w.longDay(d.on)}${d.roasts ? ", roast day" : ""}${d.on === today ? ", today" : ""}`}
    >
      <Box
        w={38}
        h={38}
        round={19}
        at="center"
        spread="center"
        {...(field ? { bg: field.field } : {})}
        style={d.on === today && !field ? { borderWidth: 1.5, borderColor: c.ink } : {}}
      >
        <T
          k="row"
          w={field ? 700 : 400}
          color={field?.ink ?? (d.on < today ? c.soft : c.ink)}
          maxFontSizeMultiplier={1.2}
        >
          {w.dayNumber(d.on)}
        </T>
      </Box>
    </Box>
  );
}
