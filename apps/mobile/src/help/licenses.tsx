import { Box } from "@eightblocks/phone/kit/box";
import { TroubleCard } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useLocalSearchParams } from "expo-router";
import { paths } from "../paths";

interface Licenses {
  readonly parts: readonly {
    readonly name: string;
    readonly license: string;
    readonly by: string;
    readonly text: number | null;
  }[];
  readonly texts: readonly string[];
}
/** Made by scripts/licenses.mjs. It is large, so it is read only when somebody opens this page. */
const read = (): Licenses => require("../../assets/licenses.json") as Licenses;

/** "Open-source parts" (App 8.29): what others have written and the app contains, and the words of each license. */
export function LicensesScreen() {
  const { n } = useLocalSearchParams<{ n?: string }>();
  const { parts, texts } = read();
  if (n === undefined)
    return (
      <Page title="Open-source parts" sub="Written by others, and free to use. Thank you." home={paths.legal}>
        <Rows>
          {parts.map((p) => (
            <Row
              key={p.name}
              title={p.name}
              sub={[p.by, p.license].filter(Boolean).join(", ")}
              to={p.text === null ? undefined : paths.licenses(p.text)}
            />
          ))}
        </Rows>
      </Page>
    );
  const text = texts[Number(n)];
  const names = parts.filter((p) => p.text === Number(n)).map((p) => p.name);
  return (
    <Page
      title="License"
      sub={names.length > 3 ? `${names.length} parts` : names.join(", ")}
      home={paths.licenses()}
    >
      {text ? (
        <Box gap={14}>
          {text.split(/\n\s*\n/).map((part, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the text of a license never changes its order
            <T key={i} k="note" tone="soft" selectable>
              {part.replace(/\s*\n\s*/g, " ").trim()}
            </T>
          ))}
        </Box>
      ) : (
        <TroubleCard trouble="gone" again={() => undefined} />
      )}
    </Page>
  );
}
