import { getOurLog, getOurStaff } from "@eightblocks/contracts";
import { ButtonLink, Muted, Row, Stack, Text, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { OursPage } from "../../../src/frames/ours";
import { LogTable } from "../../../src/ours/house/log";
import { StaffTable } from "../../../src/ours/house/staff";
import { paths } from "../../../src/paths";
import { askOurs, ourMenu } from "../../../src/server/ours";

export const metadata: Metadata = { title: "Staff and log" };

interface Asked {
  readonly searchParams: Promise<{ readonly before?: string; readonly by?: string }>;
}

/** Web 10.17 */
export default async function Page({ searchParams }: Asked) {
  const { before, by } = await searchParams;
  const here = paths.admin("staff");
  const query = {
    ...(before && /^\d+$/.test(before) ? { before } : {}),
    ...(by ? { by } : {}),
  };
  const [people, log, { can }] = await Promise.all([
    askOurs(getOurStaff, {}, here),
    askOurs(getOurLog, { query }, here),
    ourMenu(),
  ]);
  const only = by ? (people.staff.find((p) => p.email === by)?.name ?? by) : null;
  return (
    <OursPage on="Staff and log" title="Staff and log">
      <Stack gap={[28, 36]}>
        {before ? null : <StaffTable page={people} mayAll={can === "everything"} />}
        <Stack gap={14} as="section">
          <Title>{only ? `What ${w.firstName(only)} changed` : "Who changed what"}</Title>
          {log.lines.length === 0 ? <Text>Nothing so far.</Text> : <LogTable page={log} />}
          <Row gap={10} wrap>
            {before ? (
              <ButtonLink look="second" small to={paths.admin("staff", by ? { by } : {})}>
                Newest
              </ButtonLink>
            ) : null}
            {log.next ? (
              <ButtonLink
                look="second"
                small
                to={paths.admin("staff", { before: log.next, ...(by ? { by } : {}) })}
              >
                Older
              </ButtonLink>
            ) : null}
            {only ? (
              <ButtonLink look="second" small to={here}>
                Everybody
              </ButtonLink>
            ) : null}
          </Row>
          <Muted size={14}>Nobody can edit or delete this log.</Muted>
        </Stack>
      </Stack>
    </OursPage>
  );
}
