import { Box } from "../kit/box";
import { Thumb } from "../kit/coffee";
import { Ring } from "../kit/marks";
import { Press } from "../kit/press";
import { On, T } from "../kit/text";
import { fieldOf } from "../look/colors";
import { useLook } from "../look/look";
import { isIphone } from "../look/os";
import { paths } from "../paths";
import { Glass } from "../platform/glass";
import type { Live } from "./live";
import { liveWords } from "./live-words";

/** "Guji roasts Tuesday": the order that is on its way, always in sight above the tabs. */
export function LiveOrder({ live, plain = false }: { readonly live: Live; readonly plain?: boolean }) {
  const { c } = useLook();
  const { title, sub, part } = liveWords(live);
  const inside = (
    <>
      <Thumb look={live.look} size={isIphone ? 40 : 44} circle={isIphone} />
      <Box flex>
        <T k="small" w={600} lines={1} maxFontSizeMultiplier={1.4}>
          {title}
        </T>
        <T k="tiny" tone="soft" lines={1} maxFontSizeMultiplier={1.4}>
          {sub}
        </T>
      </Box>
      <Ring part={part} size={24} />
    </>
  );
  const row = { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 } as const;
  if (isIphone)
    return (
      <Press to={paths.order(live.number)} label={`${title}. ${sub}`} style={{ flex: plain ? 1 : undefined }}>
        {plain ? (
          <Box style={{ ...row, paddingLeft: 6, paddingRight: 14 }}>{inside}</Box>
        ) : (
          <Glass style={{ ...row, height: 52, borderRadius: 26, paddingLeft: 6, paddingRight: 14 }}>
            {inside}
          </Glass>
        )}
      </Press>
    );
  const field = fieldOf(live.look.color);
  return (
    <On field={field}>
      <Press
        feel="card"
        to={paths.order(live.number)}
        label={`${title}. ${sub}`}
        round={18}
        style={{
          ...row,
          flex: undefined,
          height: 60,
          paddingLeft: 8,
          paddingRight: 16,
          backgroundColor: field.field,
          borderColor: c.line,
        }}
      >
        {inside}
      </Press>
    </On>
  );
}
