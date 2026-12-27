"use client";

import { saveBlend } from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Field,
  Grid,
  Icon,
  IconButton,
  Muted,
  Row,
  Select,
  Stack,
  Text,
} from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { wholeOf } from "./typed";

const NEW = "new";
interface Part {
  readonly key: number;
  readonly lotId: string;
  readonly name: string;
  readonly percent: string;
}

/** What a coffee is made of. The parts are one hundred percent (Web 18.2). */
export function BlendForm({
  shop,
  coffee,
  parts,
  lots,
  back,
}: {
  readonly shop: string;
  readonly coffee: { readonly id: string; readonly name: string };
  readonly parts: readonly { readonly lotId: string; readonly percent: number }[];
  readonly lots: readonly { readonly id: string; readonly name: string }[];
  readonly back: string;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<readonly Part[]>(() => {
    const known = parts.map((p, i) => ({ key: i, lotId: p.lotId, name: "", percent: String(p.percent) }));
    if (known.length > 1) return known;
    // Whoever opens this has a blend in mind, so a second line stands there already.
    return [
      { ...(known[0] ?? { key: 0, lotId: lots[0]?.id ?? NEW, name: "" }), percent: "60" },
      { key: 1, lotId: NEW, name: "", percent: "40" },
    ];
  });
  const [tried, setTried] = useState(false);
  const { busy, wrong, run } = useCall();
  const set = (key: number, part: Partial<Part>) =>
    setRows(rows.map((r) => (r.key === key ? { ...r, ...part } : r)));
  const all = rows.reduce((n, r) => n + (wholeOf(r.percent) ?? 0), 0);
  const nameWrong = (r: Part) => (r.lotId === NEW && r.name.trim() === "" ? "What is it called?" : null);
  const percentWrong = (r: Part) => ((wholeOf(r.percent) ?? 0) < 1 ? "A whole number" : null);
  const twice =
    new Set(rows.map((r) => (r.lotId === NEW ? r.name.trim().toLowerCase() : r.lotId))).size < rows.length;
  const sumWrong =
    all !== 100
      ? `Together they are ${all}%. They have to be 100%.`
      : twice
        ? "One coffee stands here twice."
        : null;
  return (
    <form
      style={{ maxWidth: 640 }}
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (sumWrong || rows.some((r) => nameWrong(r) || percentWrong(r))) return;
        void run(async () => {
          await askApi(saveBlend, {
            params: { shop, id: coffee.id },
            body: {
              parts: rows.map((r) => ({
                lotId: r.lotId === NEW ? null : r.lotId,
                name: r.lotId === NEW ? r.name.trim() : (lots.find((l) => l.id === r.lotId)?.name ?? ""),
                percent: wholeOf(r.percent) ?? 0,
              })),
            },
          });
          router.push(back);
          router.refresh();
        });
      }}
    >
      <Stack gap={20}>
        {rows.map((r, i) => (
          <Stack key={r.key} gap={10} as="fieldset" className="plain-fieldset">
            <legend className="sr-only">Part {i + 1}</legend>
            <div className="blend-part">
              <Select
                label="Green coffee"
                value={r.lotId}
                onChange={(e) => set(r.key, { lotId: e.target.value })}
                options={[
                  ...lots.map((l) => ({ value: l.id, label: l.name })),
                  { value: NEW, label: "Another one" },
                ]}
              />
              <Field
                label="Part"
                inputMode="numeric"
                beside="%"
                value={r.percent}
                onChange={(e) => set(r.key, { percent: e.target.value })}
                wrong={tried ? percentWrong(r) : null}
              />
              {rows.length > 1 ? (
                <IconButton
                  icon="x"
                  label={`Take part ${i + 1} out`}
                  onClick={() => setRows(rows.filter((x) => x.key !== r.key))}
                />
              ) : (
                <span />
              )}
            </div>
            {r.lotId === NEW ? (
              <Grid cols={[1, 1]} gap={14}>
                <Field
                  label="What it is called"
                  maxLength={120}
                  placeholder="Sumatra Mandheling"
                  value={r.name}
                  onChange={(e) => set(r.key, { name: e.target.value })}
                  wrong={tried ? nameWrong(r) : null}
                />
              </Grid>
            ) : null}
          </Stack>
        ))}
        <Row between gap={12} wrap>
          <Button
            look="second"
            small
            disabled={rows.length >= 8}
            onClick={() =>
              setRows([
                ...rows,
                {
                  key: Math.max(...rows.map((r) => r.key)) + 1,
                  lotId: NEW,
                  name: "",
                  percent: String(Math.max(0, 100 - all) || ""),
                },
              ])
            }
          >
            <Icon name="plus" size={18} />
            Another part
          </Button>
          <Text strong className="num" aria-live="polite">
            Together {all}%
          </Text>
        </Row>
        <Muted>By weight, before roasting. If you blend after roasting, the difference is small.</Muted>
        <Wrong>{wrong || (tried ? sumWrong : null)}</Wrong>
        <Row gap={10} wrap>
          <Button type="submit" busy={busy}>
            Save
          </Button>
          <ButtonLink look="second" to={back}>
            Cancel
          </ButtonLink>
        </Row>
      </Stack>
    </form>
  );
}
