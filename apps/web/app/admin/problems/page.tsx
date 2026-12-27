import { listDisputes, listOurProblems } from "@eightblocks/contracts";
import { ButtonLink, Muted, Stack, Title } from "@eightblocks/ui";
import type { Metadata } from "next";
import { OursPage } from "../../../src/frames/ours";
import { DisputeCard, NoDisputes } from "../../../src/ours/disputes";
import {
  type ProblemList,
  ProblemTable,
  ProblemTabs,
  StoppedRoasts,
  TheRule,
} from "../../../src/ours/problems";
import { paths } from "../../../src/paths";
import { type Words, word } from "../../../src/server/order";
import { askOurs } from "../../../src/server/ours";

export const metadata: Metadata = { title: "Problems" };

/** Web 10.5 */
export default async function Page({ searchParams }: { readonly searchParams: Words }) {
  const [wish, start] = await Promise.all([word(searchParams, "show"), word(searchParams, "from")]);
  const show: ProblemList = wish === "disputes" || wish === "closed" ? wish : "open";
  const from = Math.max(0, Number.parseInt(start ?? "0", 10) || 0);
  const here = paths.admin("problems", { show: wish, from: start });
  const page = await askOurs(
    listOurProblems,
    { query: { show: show === "closed" ? "closed" : "open", from } },
    here,
  );
  const banks = page.disputes > 0 || show === "disputes" ? await askOurs(listDisputes, {}, here) : null;
  const disputes = (banks?.disputes ?? []).filter(
    (d) => show === "disputes" || (d.status === "open" && d.answered === null),
  );
  return (
    <OursPage
      on="Problems"
      title="Problems"
      actions={
        <>
          <ButtonLink look="second" small to={paths.admin("problems/quality")}>
            The whole picture
          </ButtonLink>
          <ButtonLink look="second" small to={paths.admin("problems/boxes")}>
            Lost boxes{page.boxes > 0 ? ` · ${page.boxes}` : ""}
          </ButtonLink>
        </>
      }
    >
      <Stack gap={24}>
        <ProblemTabs on={show} page={page} />
        {show === "open" ? <StoppedRoasts page={page} /> : null}
        {show === "disputes" ? null : page.problems.length > 0 ? (
          <ProblemTable page={page} />
        ) : (
          <Muted as="p" size={16}>
            {show === "open" ? "Nothing is open. The rule solved everything by itself." : "Nothing yet."}
          </Muted>
        )}
        {page.more && show !== "disputes" ? (
          <div>
            <ButtonLink
              look="second"
              small
              to={paths.admin("problems", {
                show: show === "open" ? undefined : show,
                from: String(from + page.problems.length),
              })}
            >
              Older ones
            </ButtonLink>
          </div>
        ) : null}
        {banks && disputes.length > 0 ? (
          <Stack gap={24} as="section">
            {show === "open" ? <Title>Bank disputes</Title> : null}
            {disputes.map((d) => (
              <DisputeCard key={d.id} dispute={d} today={banks.today} timeZone={banks.timeZone} />
            ))}
          </Stack>
        ) : show === "disputes" ? (
          <NoDisputes />
        ) : null}
        <TheRule page={page} />
      </Stack>
    </OursPage>
  );
}
