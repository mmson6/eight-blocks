import { Box } from "@eightblocks/phone/kit/box";
import { Page } from "@eightblocks/phone/kit/page";
import { Segments, Switch } from "@eightblocks/phone/kit/pick";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import { useBrewSettings } from "../brew/settings";
import { paths } from "../paths";

/** How somebody likes the timer (App 8.20). It stays on this phone. */
export function BrewSettingsScreen() {
  const { settings: s, change } = useBrewSettings();
  const set = (next: Parameters<typeof change>[0]) => {
    feel.tick();
    change(next);
  };
  return (
    <Page title="Brewing" home={paths.settings}>
      <Choice
        name="Weight"
        options={["Grams", "Ounces"]}
        isSecond={s.ounces}
        onChange={(ounces) => change({ ounces })}
      />
      <Choice
        name="Temperature"
        options={["°F", "°C"]}
        isSecond={s.celsius}
        onChange={(celsius) => change({ celsius })}
      />
      <Rows title="While the timer runs">
        <Row
          title="Keep the screen on"
          control={<Switch label="Keep the screen on" on={s.awake} onChange={(awake) => set({ awake })} />}
        />
        <Row
          title="Sound at each step"
          control={<Switch label="Sound at each step" on={s.sound} onChange={(sound) => set({ sound })} />}
        />
        <Row
          title="Vibrate at each step"
          control={
            <Switch label="Vibrate at each step" on={s.vibrate} onChange={(vibrate) => set({ vibrate })} />
          }
        />
      </Rows>
    </Page>
  );
}

function Choice({
  name,
  options: [first, second],
  isSecond,
  onChange,
}: {
  readonly name: string;
  readonly options: readonly [string, string];
  readonly isSecond: boolean;
  readonly onChange: (isSecond: boolean) => void;
}) {
  return (
    <Box gap={8}>
      <T k="small" tone="soft">
        {name}
      </T>
      <Segments
        label={name}
        options={[
          { key: "first", name: first },
          { key: "second", name: second },
        ]}
        value={isSecond ? "second" : "first"}
        onChange={(key) => onChange(key === "second")}
      />
    </Box>
  );
}
