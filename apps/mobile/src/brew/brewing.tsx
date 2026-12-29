import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { useBack } from "@eightblocks/phone/kit/go";
import { Ring } from "@eightblocks/phone/kit/marks";
import { Round } from "@eightblocks/phone/kit/round";
import { say } from "@eightblocks/phone/kit/say";
import { On, T, useField } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { feel } from "@eightblocks/phone/platform/feel";
import { forgetReminder, mayNotify, remind } from "@eightblocks/phone/platform/notices";
import { now, zoneHere } from "@eightblocks/phone/platform/now";
import { useAwake } from "@eightblocks/phone/platform/steady";
import * as w from "@eightblocks/words";
import { useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { AppState, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { paths } from "../paths";
import { useSounds } from "../platform/sound";
import { Gone } from "../screens/gone";
import {
  type Brewing,
  coldUntil,
  isOld,
  type Moment,
  marksOf,
  momentAt,
  paused,
  ringSays,
  secondsAt,
  started,
  whatComes,
} from "./clock";
import { type Guide, guideByKey, readyWords } from "./guides";
import { brewingNow, keepBrewing, useKeptBrew } from "./kept-brew";
import { keepCup } from "./result";
import { type BrewSettings, useBrewSettings } from "./settings";
import { type From, type Source, useBrewSource } from "./source";
import { inUnits } from "./units";

type Asked = From & { readonly guide: string };

/** The timer (App 6.10 to 6.12): what to do now, large enough to read with a kettle in the hand. */
export function BrewingScreen() {
  const { guide: key, ...from } = useLocalSearchParams() as unknown as Asked;
  const source = useBrewSource(from);
  const guide = guideByKey(source.guides, key);
  if (guide) return <Timer guide={guide} from={from} source={source} />;
  // The recipe of the shop comes with the shelf, and the shelf is still on its way.
  if (source.waits) return null;
  return (
    <Gone
      title="This recipe is not here."
      text="The shop changed it, or the bag is finished."
      home={paths.brewGuides}
      go="See the guides"
    />
  );
}

const isSame = (b: Brewing, guide: string, from: From): boolean =>
  b.guide === guide &&
  b.bag === (from.bag ?? null) &&
  b.shop === (from.shop ?? null) &&
  b.coffee === (from.coffee ?? null);

/** Four times a second: the number changes when the second does. */
const TICK_MS = 250;

/** The brew of this page, and the second it is at. Another one that still runs is over when this one starts. */
function useClock(guide: Guide, from: From) {
  const kept = useKeptBrew();
  const [at, setAt] = useState(now);
  const mine = kept && isSame(kept, guide.key, from) && !isOld(kept, at) ? kept : null;
  const runs = mine !== null && (mine.since !== null || mine.until !== null);
  useEffect(() => {
    if (!runs) return;
    setAt(now());
    const timer = setInterval(() => setAt(now()), mine?.until ? 20_000 : TICK_MS);
    return () => clearInterval(timer);
  }, [runs, mine?.until]);
  const fresh: Brewing = {
    guide: guide.key,
    bag: from.bag ?? null,
    shop: from.shop ?? null,
    coffee: from.coffee ?? null,
    since: null,
    ran: 0,
    until: null,
  };
  const set = (next: Brewing | null) => {
    setAt(now());
    keepBrewing(next);
  };
  return {
    brew: mine,
    seconds: mine ? secondsAt(mine, at) : 0,
    at,
    start: () => set(started(mine ?? fresh, now())),
    pause: () => mine && set(paused(mine, now())),
    overnight: (until: Date) => set({ ...fresh, since: now().getTime(), until: until.getTime() }),
    end: () => set(null),
  };
}

const REMINDER = (n: number): string => `brew-${n}`;
const MOST_REMINDERS = 12;
const forgetSteps = () => {
  for (let n = 0; n < MOST_REMINDERS; n++) void forgetReminder(REMINDER(n)).catch(() => undefined);
};

/** Somebody looks at another app, or the phone is dark: then the phone itself says each step. */
function useStepsOutside(guide: Guide, isRunning: boolean, opens: string, settings: BrewSettings) {
  useEffect(() => {
    if (!isRunning) return;
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") return forgetSteps();
      if (state !== "background") return;
      const brew = brewingNow();
      if (!brew || brew.since === null) return;
      const at = now();
      void mayNotify().then((may) => {
        if (may !== "yes") return;
        for (const [n, step] of whatComes(guide, secondsAt(brew, at)).slice(0, MOST_REMINDERS).entries())
          void remind({
            id: REMINDER(n),
            title: inUnits(step.title, settings),
            body: step.help ? inUnits(step.help, settings) : guide.name,
            at: new Date(at.getTime() + step.in * 1000),
            opens,
            kind: "brew",
            sound: settings.sound,
          });
      });
    });
    return () => {
      listener.remove();
      forgetSteps();
    };
  }, [guide, isRunning, opens, settings]);
}

function Timer({
  guide: g,
  from,
  source,
}: {
  readonly guide: Guide;
  readonly from: From;
  readonly source: Source;
}) {
  const router = useRouter();
  const back = useBack(from.bag ? paths.shelfBag(from.bag) : paths.brewGuides);
  const { settings, change } = useBrewSettings();
  const clock = useClock(g, from);
  const sounds = useSounds();
  const { brew, seconds } = clock;
  const isRunning = brew?.since != null;
  const hasBegun = brew !== null && (isRunning || brew.ran > 0);
  const moment = momentAt(g, seconds, hasBegun);
  const opens = from.bag ? `/shelf/${encodeURIComponent(from.bag)}` : "/shelf";
  useAwake(settings.awake && isRunning && !g.overnight);
  useStepsOutside(g, isRunning && !g.overnight, opens, settings);

  // Each step says itself once: a sound, and something for the hand.
  const place = moment.is === "step" ? moment.at : moment.is;
  const before = useRef(place);
  useEffect(() => {
    if (before.current === place) return;
    const isFirst = before.current === "ready";
    before.current = place;
    if (isFirst || place === "ready") return;
    if (settings.vibrate) feel.done();
    if (settings.sound) (place === "end" ? sounds.done : sounds.step)();
  }, [place, settings.vibrate, settings.sound, sounds]);

  const finish = () => {
    keepCup({ guide: g.key, from, seconds: g.overnight ? null : Math.round(seconds) });
    clock.end();
    forgetSteps();
    void forgetReminder("cold-brew").catch(() => undefined);
    router.replace(paths.brewed);
  };
  const startNight = async () => {
    const until = coldUntil(now());
    clock.overnight(until);
    feel.done();
    if ((await mayNotify()) !== "yes") return;
    await remind({
      id: "cold-brew",
      title: "Your cold brew is ready",
      body: "Strain it now. It keeps in the fridge for three days.",
      at: until,
      opens,
      kind: "brew",
    });
    say("We tell you when it is ready");
  };
  return (
    <Face
      field={source.look ? fieldOf(source.look.color) : null}
      title={source.name ? `${source.name}, ${g.name.toLowerCase()}` : g.name}
      sound={settings.sound}
      onSound={() => change({ sound: !settings.sound })}
      onClose={back}
    >
      <Middle guide={g} source={source} clock={clock} moment={moment} settings={settings} />
      <Box gap={14}>
        {g.overnight ? null : <Marks guide={g} moment={moment} settings={settings} />}
        {g.overnight ? (
          brew ? (
            <Button kind="dark" onPress={finish}>
              Done
            </Button>
          ) : (
            <Button kind="dark" onPress={() => void startNight()}>
              Start
            </Button>
          )
        ) : !hasBegun ? (
          <Button kind="dark" onPress={clock.start}>
            Start
          </Button>
        ) : isRunning ? (
          moment.is === "end" || g.isOut || (moment.is === "step" && moment.step.until === null) ? (
            <Button kind="dark" onPress={finish}>
              {g.isOut && moment.is !== "end" ? "Stop" : "Done"}
            </Button>
          ) : (
            <Button kind="dark" onPress={clock.pause}>
              Pause
            </Button>
          )
        ) : (
          <Box row gap={10}>
            <Button kind="plain" flex onPress={clock.end}>
              Start over
            </Button>
            <Button kind="dark" flex onPress={clock.start}>
              Go on
            </Button>
          </Box>
        )}
      </Box>
    </Face>
  );
}

/** The whole screen in the color of the coffee, with a way out and a bell. */
function Face({
  field,
  title,
  sound,
  onSound,
  onClose,
  children,
}: {
  readonly field: ReturnType<typeof fieldOf> | null;
  readonly title: string;
  readonly sound: boolean;
  readonly onSound: () => void;
  readonly onClose: () => void;
  readonly children: React.ReactNode;
}) {
  const { c, dark } = useLook();
  const insets = useSafeAreaInsets();
  const isDark = field ? field.ink === "#FFFFFF" : dark;
  return (
    <On field={field}>
      <View style={{ flex: 1, backgroundColor: field?.field ?? c.page }}>
        <StatusBar style={isDark ? "light" : "dark"} />
        <ScrollView
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "space-between",
            gap: 24,
            width: "100%",
            maxWidth: 520,
            alignSelf: "center",
            paddingTop: insets.top + 6,
            paddingBottom: Math.max(insets.bottom, 14) + 14,
            paddingHorizontal: 24,
          }}
        >
          <Box row spread="between" gap={10} style={{ marginHorizontal: -8 }}>
            <Round icon="close" label="Close" onPress={onClose} />
            <T k="row" w={600} center flex accessibilityRole="header">
              {title}
            </T>
            <Round
              icon={sound ? "bell" : "bellOff"}
              label={sound ? "Sound at each step, on" : "Sound at each step, off"}
              onPress={onSound}
            />
          </Box>
          {children}
        </ScrollView>
      </View>
    </On>
  );
}

function Middle({
  guide: g,
  source,
  clock,
  moment: m,
  settings,
}: {
  readonly guide: Guide;
  readonly source: Source;
  readonly clock: ReturnType<typeof useClock>;
  readonly moment: Moment;
  readonly settings: BrewSettings;
}) {
  const { width, height } = useLook();
  const size = Math.max(220, Math.min(300, width - 80, height * 0.36));
  const { brew, seconds, at } = clock;
  const isNight = g.overnight && brew?.until != null;
  const [number, under, part] = isNight
    ? nightSays(brew?.until ?? 0, brew?.since ?? 0, at)
    : g.overnight
      ? ["14 h", "in all", 0]
      : [
          w.minutesAndSeconds(m.is === "ready" ? (g.seconds ?? 0) : Math.floor(seconds)),
          ringSays(g, m, w.minutesAndSeconds),
          g.seconds === null ? 0 : seconds / g.seconds,
        ];
  const says = isNight
    ? { title: g.end.title.replace(/ now$/, " then"), help: "Until then it stands in the fridge." }
    : m.is === "ready"
      ? readyWords(g, source.last)
      : m.is === "end"
        ? g.end
        : m.step;
  return (
    <Box at="center" gap={26}>
      <Box w={size} h={size} at="center" spread="center">
        <View style={{ position: "absolute", inset: 0 }}>
          <Ring part={part} size={size} width={14} />
        </View>
        <Box at="center" gap={8} accessible accessibilityRole="timer">
          <T k="clock" sums>
            {number}
          </T>
          {under ? (
            <T k="row" tone="soft">
              {under}
            </T>
          ) : null}
        </Box>
      </Box>
      <Box gap={6} style={{ minHeight: 120 }} accessibilityLiveRegion="polite">
        <T k="hero" center>
          {inUnits(says.title, settings)}
        </T>
        {says.help ? (
          <T k="body" tone="soft" center>
            {inUnits(says.help, settings)}
          </T>
        ) : null}
      </Box>
    </Box>
  );
}

/** "9 h", "left, until 10:00 am" */
function nightSays(until: number, since: number, at: Date): readonly [string, string, number] {
  const left = Math.max(0, until - at.getTime());
  if (left === 0) return ["0 h", "It is ready", 1];
  const hours = left / 3_600_000;
  return [
    hours >= 1 ? `${Math.round(hours)} h` : `${Math.ceil(left / 60_000)} min`,
    `left, until ${w.time(new Date(until), zoneHere())}`,
    (at.getTime() - since) / Math.max(1, until - since),
  ];
}

/** What comes when, at the bottom. */
function Marks({
  guide: g,
  moment,
  settings,
}: {
  readonly guide: Guide;
  readonly moment: Moment;
  readonly settings: BrewSettings;
}) {
  const { c } = useLook();
  const field = useField();
  const { names, on } = marksOf(g, moment);
  return (
    <Box
      row
      gap={6}
      at="start"
      accessible
      accessibilityLabel={`Step ${on + 1} of ${names.length}, ${names[on]}`}
    >
      {names.map((name, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: two steps may have the same name
        <Box key={i} flex gap={6}>
          <View
            style={{
              height: 6,
              borderRadius: 3,
              backgroundColor: field?.ink ?? c.ink,
              opacity: i <= on ? 1 : 0.22,
            }}
          />
          <T k="tiny" tone="soft" w={i === on ? 700 : 400} lines={1}>
            {inUnits(name, settings)}
          </T>
        </Box>
      ))}
    </Box>
  );
}
