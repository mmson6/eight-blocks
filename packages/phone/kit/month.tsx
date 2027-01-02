import * as w from "@eightblocks/words";
import { type ReactNode, useState } from "react";
import { edgeOf } from "../look/colors";
import { useLook } from "../look/look";
import { feel } from "../platform/feel";
import { Box } from "./box";
import { Icon } from "./icon";
import { Press } from "./press";
import { T } from "./text";
import { weeksOf } from "./weeks";

const LETTERS = ["S", "M", "T", "W", "T", "F", "S"] as const;
export const DAY_HEIGHT = 48;

/** One month with its days, and a way to the ones beside it. */
export function Month({
  today,
  start = 0,
  least,
  most,
  day,
}: {
  readonly today: string;
  /** The month that is open first, counted from this one. */
  readonly start?: number;
  readonly least: number;
  readonly most: number;
  readonly day: (on: string) => ReactNode;
}) {
  const [ahead, setAhead] = useState(start);
  const { name, weeks } = weeksOf(today, ahead);
  const step = (by: number, icon: "back" | "next", label: string) => {
    const off = ahead + by < least || ahead + by > most;
    return (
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
  };
  return (
    <Box>
      <Box row spread="between" pb={4}>
        <T w={600} style={{ paddingLeft: 6 }}>
          {name}
        </T>
        <Box row>
          {step(-1, "back", "The month before")}
          {step(1, "next", "The next month")}
        </Box>
      </Box>
      <Box row aria-hidden>
        {LETTERS.map((letter, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: two days begin with the same letter
          <Box key={i} flex at="center" pb={4}>
            <T k="tiny" tone="soft" maxFontSizeMultiplier={1.2}>
              {letter}
            </T>
          </Box>
        ))}
      </Box>
      {weeks.map((week) => (
        <Box key={week.find((on) => on)} row>
          {week.map((on, i) =>
            on ? (
              <Box key={on} flex h={DAY_HEIGHT}>
                {day(on)}
              </Box>
            ) : (
              // biome-ignore lint/suspicious/noArrayIndexKey: an empty place has no name
              <Box key={i} flex h={DAY_HEIGHT} />
            ),
          )}
        </Box>
      ))}
    </Box>
  );
}

/** The number of a day in its circle. */
export function DayNumber({
  on,
  ground,
  ink,
  isToday = false,
  strong = false,
}: {
  readonly on: string;
  readonly ground?: string | undefined;
  readonly ink: string;
  readonly isToday?: boolean;
  readonly strong?: boolean;
}) {
  const { c } = useLook();
  return (
    <Box
      w={38}
      h={38}
      round={19}
      at="center"
      spread="center"
      {...(ground ? { bg: ground } : {})}
      style={
        ground ? edgeOf(ground, c.card, c.soft) : isToday ? { borderWidth: 1.5, borderColor: c.ink } : {}
      }
    >
      <T k="row" w={strong ? 700 : 400} color={ink} maxFontSizeMultiplier={1.2}>
        {w.dayNumber(on)}
      </T>
    </Box>
  );
}

const monthsBetween = (from: string, until: string): number => {
  const [a = "", b = ""] = [from, until];
  return (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
};

/** To choose one day out of the ones that are possible. */
export function DayPick({
  today,
  value,
  from,
  until,
  onChange,
  what,
}: {
  readonly today: string;
  readonly value: string | null;
  readonly from: string;
  readonly until: string;
  readonly onChange: (on: string) => void;
  /** What the day is for: a screen reader says it with each of them. */
  readonly what: string;
}) {
  const { c } = useLook();
  return (
    <Month
      today={today}
      start={monthsBetween(today, value ?? (until < today ? until : today))}
      least={monthsBetween(today, from)}
      most={monthsBetween(today, until)}
      day={(on) => {
        const off = on < from || on > until;
        const isOn = on === value;
        return (
          <Press
            role="radio"
            on={isOn}
            off={off}
            label={`${what} ${w.longDay(on)}${on === today ? ", today" : ""}`}
            onPress={() => {
              feel.tick();
              onChange(on);
            }}
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              opacity: off ? 0.3 : 1,
            }}
          >
            <DayNumber
              on={on}
              ground={isOn ? c.ink : undefined}
              ink={isOn ? c.page : c.ink}
              isToday={on === today}
              strong={isOn}
            />
          </Press>
        );
      }}
    />
  );
}
