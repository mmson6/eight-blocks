"use client";

import {
  type ApiError,
  bringInListingFile,
  type ListingFileRow,
  lookAtListingFile,
  pathOf,
} from "@eightblocks/contracts";
import { Button, ButtonLink, Icon, Muted, Note, Row, Stack, State, Table, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { sendFile } from "../../browser/files";
import { useCall, Wrong } from "../../browser/use-call";
import { paths } from "../../paths";
import { fileWords } from "../../shelf/import-forms";

/** A list that we collected ourselves, as a file (Web 10.9). First we show what it would bring. */
export function ListingFile() {
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<readonly ListingFileRow[]>([]);
  const [added, setAdded] = useState<number | null>(null);
  const { busy, wrong, run } = useCall();
  const says = (error: ApiError) =>
    error.details.why === "no_names"
      ? "There is no column with names. The first line needs one that is called “name”."
      : fileWords(error);
  const look = (chosen: File | undefined) => {
    if (!chosen) return;
    void run(async () => {
      const page = await sendFile<{ rows: ListingFileRow[] }>(pathOf(lookAtListingFile, {}), chosen);
      setFile(chosen);
      setRows(page.rows);
      setAdded(null);
    }, says);
  };
  const bringIn = () => {
    if (!file) return;
    void run(async () => {
      setAdded((await sendFile<{ added: number }>(pathOf(bringInListingFile, {}), file)).added);
      setRows([]);
    }, says);
  };
  const fresh = rows.filter((r) => r.is === "new").length;
  return (
    <Stack gap={24}>
      {added === null ? null : (
        <Note kind="calm" title={`${w.count(added, "listing")} brought in`}>
          <span>
            Nobody sees them yet. Compare each one with its website, and it is public. The points on the map
            come by themselves in a few minutes.
          </span>
          <div className="note__act">
            <ButtonLink small to={paths.admin("listings", { show: "check" })}>
              Start with the first one
            </ButtonLink>
          </div>
        </Note>
      )}
      <label className="file-drop" aria-busy={busy || undefined}>
        <span className="btn">
          <Icon name="up" size={18} />
          {busy ? "Reading the file…" : rows.length > 0 ? "Choose another file" : "Choose the file"}
        </span>
        <Muted>
          CSV or Excel, one line for each roastery. The first line holds the names of the columns.
        </Muted>
        <input
          type="file"
          accept=".csv,.tsv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          onChange={(e) => {
            look(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      <Muted size={14}>
        We read name, website, street, city, zip, phone, email, hours, roast_note and notes. Only facts, no
        words and no photos of theirs.
      </Muted>
      <Wrong>{wrong}</Wrong>
      {rows.length > 0 ? (
        <Stack gap={16}>
          <Text>
            {w.count(rows.length, "line")}: {fresh} new
            {rows.length - fresh > 0 ? `, ${rows.length - fresh} that we leave out` : ""}.
          </Text>
          <Row gap={10} wrap>
            <Button onClick={bringIn} busy={busy} disabled={fresh === 0}>
              Bring in {w.count(fresh, "listing")}
            </Button>
          </Row>
          <Table
            caption="What is in the file"
            columns={[
              { name: "Name", width: "28%" },
              { name: "Town", width: "16%" },
              { name: "What happens", width: "20%" },
              { name: "What to look at first" },
            ]}
            rows={rows.map((r, i) => {
              const missing = [r.hasAddress ? null : "no address", r.hasHours ? null : "no hours", r.note]
                .filter(Boolean)
                .join(", ");
              const is = (
                <State key="s" {...(r.is === "new" ? { tone: "good" as const } : {})}>
                  {w.FILE_ROW[r.is]}
                </State>
              );
              return {
                key: `${i}-${r.name}`,
                cells: [r.name, r.town ?? "", is, w.sentence(missing)],
                phone: { title: r.name, sub: [r.town, missing].filter(Boolean).join(", "), action: is },
              };
            })}
          />
        </Stack>
      ) : null}
    </Stack>
  );
}
