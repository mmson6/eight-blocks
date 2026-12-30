import { type Href, useLocalSearchParams } from "expo-router";
import { Box } from "../kit/box";
import { TroubleCard } from "../kit/loaded";
import { Page } from "../kit/page";
import { Row, Rows } from "../kit/rows";
import { T } from "../kit/text";

/** Made by apps/mobile/scripts/licenses.mjs, for each app its own. */
export interface Licenses {
  readonly parts: readonly {
    readonly name: string;
    readonly license: string;
    readonly by: string;
    readonly text: number | null;
  }[];
  readonly texts: readonly string[];
}

/** "Open-source parts" (App 8.29): what others have written and the app contains, and the words of each license. */
export function LicensesPage({
  all: { parts, texts },
  here,
  home,
}: {
  readonly all: Licenses;
  /** Its own address, with the number of a text. */
  readonly here: (n?: number) => Href;
  readonly home: Href;
}) {
  const { n } = useLocalSearchParams<{ n?: string }>();
  if (n === undefined)
    return (
      <Page title="Open-source parts" sub="Written by others, and free to use. Thank you." home={home}>
        <Rows>
          {parts.map((p) => (
            <Row
              key={p.name}
              title={p.name}
              sub={[p.by, p.license].filter(Boolean).join(", ")}
              to={p.text === null ? undefined : here(p.text)}
            />
          ))}
        </Rows>
      </Page>
    );
  const text = texts[Number(n)];
  const names = parts.filter((p) => p.text === Number(n)).map((p) => p.name);
  return (
    <Page title="License" sub={names.length > 3 ? `${names.length} parts` : names.join(", ")} home={here()}>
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
