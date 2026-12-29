import { Page } from "@eightblocks/phone/kit/page";
import { Switch } from "@eightblocks/phone/kit/pick";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import type { LookChoice } from "@eightblocks/phone/look/look";
import { feel, useVibration } from "@eightblocks/phone/platform/feel";
import { useKept } from "@eightblocks/phone/platform/kept-value";
import { paths } from "../paths";

export const LOOKS: Readonly<Record<LookChoice, { readonly name: string; readonly sub?: string }>> = {
  phone: { name: "Automatic", sub: "Follows the phone" },
  light: { name: "Light" },
  dark: { name: "Dark" },
};

/** App 8.19. Larger text and less motion follow the settings of the phone by themselves. */
export function LookScreen() {
  const [look, setLook] = useKept<LookChoice>("look", "phone");
  const [vibrates, setVibrates] = useVibration();
  return (
    <Page title="Look" home={paths.settings}>
      <Rows>
        {(Object.keys(LOOKS) as LookChoice[]).map((key) => (
          <Row
            key={key}
            title={LOOKS[key].name}
            sub={LOOKS[key].sub}
            on={look === key}
            onPress={() => {
              feel.tick();
              setLook(key);
            }}
          />
        ))}
      </Rows>
      <Rows note="The size of the text and less motion follow the settings of your phone.">
        <Row
          title="Vibration"
          control={
            <Switch
              label="Vibration"
              on={vibrates}
              onChange={(on) => {
                setVibrates(on);
                feel.tick();
              }}
            />
          }
        />
      </Rows>
    </Page>
  );
}
