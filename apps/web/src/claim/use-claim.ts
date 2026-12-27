"use client";

import {
  type ApiError,
  type ClaimSeen,
  callForClaim,
  sendClaimCode,
  startClaim,
} from "@eightblocks/contracts";
import { useRouter } from "next/navigation";
import { askApi } from "../browser/api";
import { useCall } from "../browser/use-call";
import { paths } from "../paths";

const SENT_ALREADY = "a_minute";
const why = (error: ApiError) => error.details.why;

/** What the server says when a claim cannot go on this way. */
export function claimWords(error: ApiError): string | null {
  switch (why(error)) {
    case SENT_ALREADY:
      return "One is on its way already. Wait a minute, then try again.";
    case "many":
      return "We have sent as many codes as we may for this page. Please prove it another way.";
    case "no_email":
      return "We know no public email of this roastery. Please choose another way.";
    case "no_phone":
      return "We cannot call at the moment. Please choose another way.";
    default:
      return error.code === "too_often"
        ? "That is enough for today. Try again tomorrow, or write to us."
        : null;
  }
}

/** The steps of a claim, each with the page that comes after it. */
export function useClaim(slug: string) {
  const router = useRouter();
  const call = useCall();
  const go = (page: string) => {
    router.push(paths.claim(slug, page));
    router.refresh();
  };
  /** Where a claim leads after a proof. */
  const follow = (seen: ClaimSeen) =>
    go(seen.step === "yours" || seen.step === "on_the_team" ? "done" : "wait");
  const start = (name: string, says: "owner" | "works_there") =>
    askApi(startClaim, { body: { listing: slug, name: name.trim(), says } });

  /** A second press within a minute: the first code is on its way, so the page for typing it is the right one. */
  const unlessSent = async (work: () => Promise<unknown>) => {
    try {
      await work();
    } catch (error) {
      if ((error as ApiError).details?.why !== SENT_ALREADY) throw error;
    }
  };
  const byEmail = async (id: string) => {
    await unlessSent(() => askApi(sendClaimCode, { params: { id } }));
    go("code");
  };
  const byPhone = async (id: string, at?: string) => {
    await unlessSent(() => askApi(callForClaim, { params: { id }, body: { at: at ?? null } }));
    go("call");
  };
  return { ...call, go, follow, start, byEmail, byPhone };
}
