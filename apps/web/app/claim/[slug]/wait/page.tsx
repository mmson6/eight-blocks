import { ButtonLink, P, Stack, type Step, Timeline, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { SitePage } from "../../../../src/frames/site";
import { paths } from "../../../../src/paths";
import { type ClaimPage, type ClaimParams, claimOf, pageOfClaim } from "../../../../src/server/claim";

export const metadata: Metadata = { title: "Your claim", robots: { index: false } };

type Mine = NonNullable<ClaimPage["mine"]>;

/** What we do now, until when, and what happens then (Web 6.10, 6.11). */
export default async function Page({ params }: ClaimParams) {
  const { slug } = await params;
  const c = await claimOf(slug);
  const to = pageOfClaim(c);
  if (to !== "wait" || !c.mine) redirect(paths.claim(slug, to === "wait" ? "" : to));
  return (
    <SitePage max={640}>
      <Stack gap={[28, 44]}>
        <Now claim={c} mine={c.mine} />
      </Stack>
    </SitePage>
  );
}

const Head = ({ title, children }: { readonly title: string; readonly children: ReactNode }) => (
  <Stack gap={14}>
    <ToolTitle>{title}</ToolTitle>
    <P size={[17, 18]}>{children}</P>
  </Stack>
);

function Now({ claim: c, mine }: { readonly claim: ClaimPage; readonly mine: Mine }) {
  const { listing, timeZone } = c;
  const today = w.dayAt(c.now, timeZone);
  const at = (moment: string) => {
    const on = w.dayAt(moment, timeZone);
    return `${w.sentence(w.when(on, today))}, ${w.time(moment, timeZone)}`;
  };
  const by = (moment: string | null) => (moment ? `By ${w.dayAndTime(moment, timeZone, today)}` : "");
  const other = paths.claim(listing.slug, "other");
  const page = paths.roaster(listing.market, listing.slug);

  if (mine.step === "refused") {
    return (
      <>
        <Head title={mine.note ? "We could not confirm it" : "Not this time"}>
          {mine.note ??
            (mine.says === "works_there"
              ? `We asked ${listing.name}, and nobody said yes. If you work there, ask the owner to invite you: they find it under “Team”.`
              : `We could not confirm that ${listing.name} is yours, so nothing has changed there.`)}
        </Head>
        <div className="row row--wrap" style={{ gap: 12 }}>
          <ButtonLink full="phone" to={paths.claim(listing.slug, "", { again: "yes" })}>
            Try again
          </ButtonLink>
          <ButtonLink look="second" full="phone" to={paths.help}>
            Write to us instead
          </ButtonLink>
        </div>
      </>
    );
  }

  const started: Step = { name: "You said that it is yours", detail: at(mine.startedAt), state: "done" };
  if (mine.step === "wait_for_owner") {
    const staff = mine.says === "works_there";
    return (
      <>
        <Head title="We asked the owner">
          {staff
            ? `Somebody has the page of ${listing.name} and decides who comes in. You get an email the moment they answer.`
            : `Somebody has the page of ${listing.name} already, so they hear about it first. Nothing changes until then.`}
        </Head>
        <Timeline
          across
          steps={[
            { ...started, name: staff ? "You said that you work there" : started.name },
            {
              name: "They answer",
              detail: mine.answerBy ? `Until ${w.dayAndTime(mine.answerBy, timeZone, today)}` : "",
              state: "next",
            },
            staff
              ? { name: "You come in", detail: "Or not. Without an answer nothing changes", state: "later" }
              : {
                  name: "One of us looks",
                  detail: "If they say no, or nothing, the license settles it",
                  state: "later",
                },
          ]}
        />
        <div>
          <ButtonLink look="second" to={page}>
            Look at the page
          </ButtonLink>
        </div>
      </>
    );
  }
  if (mine.needsLicense) {
    return (
      <>
        <Head title="Now we need your license">
          Whoever has the page of {listing.name} did not say yes. The name and the address on the food license
          settle whose page it is, and one of us compares them.
        </Head>
        <div>
          <ButtonLink to={other}>Send the license</ButtonLink>
        </div>
      </>
    );
  }

  const looks: Step = { name: "We check it", detail: by(mine.checkedBy), state: "next" };
  const yours: Step = { name: "The page is yours", detail: "You get an email", state: "later" };
  if (mine.method === "in_person") {
    return (
      <>
        <Head title="We come by">
          {mine.callAt
            ? `One of us is at the shop ${w.deadline(mine.callAt, timeZone, today)}. It takes ten minutes.`
            : "One of us writes to you to find a time. It takes ten minutes."}
        </Head>
        <Timeline
          across
          steps={[
            started,
            {
              name: "We meet",
              detail: mine.callAt ? w.dayAndTime(mine.callAt, timeZone, today) : "",
              state: "next",
            },
            yours,
          ]}
        />
        <div>
          <ButtonLink look="second" to={other}>
            Another way instead
          </ButtonLink>
        </div>
      </>
    );
  }
  const license = mine.method === "license";
  return (
    <>
      <Head title={license ? "We are checking your license" : "We are looking for your message"}>
        {license
          ? "This takes one working day at most. You can close this page. We write to you."
          : `Send “${mine.word.replace(/\D/g, "")}” from the account of ${listing.name}, if you have not yet. A person checks it the same working day.`}
      </Head>
      <Timeline
        across
        steps={[started, { name: license ? "License sent" : "Message sent", state: "done" }, looks, yours]}
      />
      <div className="row row--wrap" style={{ gap: 12 }}>
        <ButtonLink look="second" full="phone" to={other}>
          {license ? "Send another photo" : "Another way instead"}
        </ButtonLink>
      </div>
    </>
  );
}
