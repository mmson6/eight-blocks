import { View } from "react-native";
import { useLook } from "../look/look";
import { Box } from "./box";
import { Card } from "./rows";
import { T } from "./text";

export interface Step {
  readonly name: string;
  readonly detail: string;
  readonly state: "done" | "next" | "later";
}

/** What happened and what comes next, below each other. The next thing has a ring. */
export function Timeline({ steps }: { readonly steps: readonly Step[] }) {
  const { c } = useLook();
  return (
    <Card>
      <View role="list">
        {steps.map((s, i) => {
          const isLast = i === steps.length - 1;
          const size = s.state === "next" ? 18 : 12;
          return (
            <Box
              key={`${s.name}${s.detail}`}
              row
              gap={16}
              at="stretch"
              role="listitem"
              accessible
              accessibilityLabel={`${s.name}${s.detail ? `, ${s.detail}` : ""}${s.state === "done" ? ", done" : ""}`}
            >
              <Box w={18} at="center" aria-hidden>
                <View
                  style={{
                    width: size,
                    height: size,
                    marginTop: s.state === "next" ? 3 : 6,
                    borderRadius: 9,
                    ...(s.state === "next"
                      ? { borderWidth: 5, borderColor: c.blue }
                      : { backgroundColor: s.state === "done" ? c.blue : c.faint }),
                  }}
                />
                {isLast ? null : (
                  <View
                    style={{
                      flex: 1,
                      width: 3,
                      marginTop: 4,
                      borderRadius: 2,
                      backgroundColor: s.state === "done" ? c.blue : c.fill,
                    }}
                  />
                )}
              </Box>
              <Box flex pb={isLast ? 0 : 16}>
                <T k="row" w={s.state === "later" ? 400 : 600} tone={s.state === "later" ? "soft" : "ink"}>
                  {s.name}
                </T>
                {s.detail ? (
                  <T k="rowSub" tone="soft">
                    {s.detail}
                  </T>
                ) : null}
              </Box>
            </Box>
          );
        })}
      </View>
    </Card>
  );
}
