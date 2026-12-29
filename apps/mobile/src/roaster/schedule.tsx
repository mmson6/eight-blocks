import type { RoasterPage } from "@eightblocks/contracts";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { DayNumber, Month } from "@eightblocks/phone/kit/month";
import { Page } from "@eightblocks/phone/kit/page";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { paths } from "../paths";
import { useFollow } from "./follow";
import { roastOn } from "./roast-on";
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
            <RoastMonth roaster={r} />
            {r.plan.length > 0 ? (
              <Rows
                inset={80}
                note={r.roastDays.length > 0 ? `Every ${w.weekdays(r.roastDays)}.` : undefined}
              >
                {r.plan.map((line) => {
                  const [first] = line.coffees;
                  const names = line.coffees.map((c) => w.shortCoffee(c.name)).join(", ");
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

/** A day with a roast stands on the color of its first coffee. */
function RoastMonth({ roaster: r }: { readonly roaster: RoasterPage }) {
  const { c } = useLook();
  const { today } = r.market;
  return (
    <Card p={14}>
      <Month
        today={today}
        least={0}
        most={2}
        day={(on) => {
          const { roasts, color } = roastOn(r, on);
          const field = color ? fieldOf(color) : null;
          return (
            <Box
              flex
              at="center"
              spread="center"
              accessible
              accessibilityLabel={`${w.longDay(on)}${roasts ? ", roast day" : ""}${on === today ? ", today" : ""}`}
            >
              <DayNumber
                on={on}
                ground={field?.field}
                ink={field?.ink ?? (on < today ? c.soft : c.ink)}
                isToday={on === today}
                strong={field !== null}
              />
            </Box>
          );
        }}
      />
    </Card>
  );
}
