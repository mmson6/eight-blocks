import type { Work } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import Link from "next/link";
import { paths } from "../paths";

/** One of us, on a page of an owner: to look while they allow it (Web 18.6), or to type the shop in for them (10.23). */
export function OursBand({ work }: { readonly work: Work }) {
  if (work.weType) {
    return (
      <p className="looking">
        <span>
          You type this for {work.name}. Nothing of it is public, and they look through all of it before it
          counts.
        </span>
        <Link href={paths.admin(`roasteries/${work.slug}/prepare`)}>Back to the list</Link>
      </p>
    );
  }
  return work.lookingUntil ? (
    <p className="looking">
      <span>
        You look at this as Eight Blocks, until {w.dayAndTime(work.lookingUntil, work.timeZone, work.today)}.
        Nothing here can be changed, and every page you open is written down.
      </span>
      <Link href={paths.admin(`roasteries/${work.slug}`)}>Back to our pages</Link>
    </p>
  ) : null;
}
