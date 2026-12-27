import { Facts, Muted, Note, P, Split, Stack, Title, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import Link from "next/link";
import type { ReactNode } from "react";
import { SitePage } from "../frames/site";
import { visitor } from "../server/visitor";

/** One of the four policies, with the way to the others beside it (Web 11.3, 11.9 to 11.11). */
export async function PolicyPage({
  id,
  children,
}: {
  readonly id: w.PolicyId;
  readonly children: ReactNode;
}) {
  const { terms } = await visitor();
  const title = { privacy: "Privacy policy" }[id as "privacy"] ?? w.POLICIES.find((p) => p.id === id)?.title;
  return (
    <SitePage>
      <Stack gap={[20, 28]}>
        <Stack gap={6}>
          <ToolTitle>{title}</ToolTitle>
          <Muted as="p">Applies from {w.monthDayYear(terms.since ?? w.POLICIES_FROM)}</Muted>
        </Stack>
        {terms.coming ? (
          <Note live={false} title={`Something changes on ${w.monthDayYear(terms.coming.on)}`}>
            <Stack gap={4}>
              {terms.coming.changes.map((c) => (
                <span key={c}>{c}</span>
              ))}
            </Stack>
          </Note>
        ) : null}
        <Split
          width={260}
          gap={[28, 64]}
          side={
            <nav aria-label="Policies" className="policies">
              {w.POLICIES.map((p) => (
                <Link
                  key={p.id}
                  href={`/${p.id}`}
                  aria-current={p.id === id ? "page" : undefined}
                  className="policies__one"
                >
                  {p.title}
                </Link>
              ))}
            </nav>
          }
        >
          {children}
        </Split>
      </Stack>
    </SitePage>
  );
}

export const PolicyParts = ({ parts }: { readonly parts: readonly w.PolicyPart[] }) => (
  <Stack gap={[28, 38]}>
    {parts.map((part) => (
      <Stack key={part.title} gap={8} className="policy-part">
        <Title>{part.title}</Title>
        {part.text.map((t) => (
          <P key={t} size={17}>
            {t}
          </P>
        ))}
        {part.rows ? <Facts sentences rows={part.rows} /> : null}
      </Stack>
    ))}
  </Stack>
);
