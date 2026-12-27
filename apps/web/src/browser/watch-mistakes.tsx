"use client";

import { tellMistake } from "@eightblocks/contracts";
import { patternOf, saidBy } from "@eightblocks/core/live";
import { useParams, usePathname } from "next/navigation";
import { useEffect } from "react";
import { askApi } from "./api";
import { followTranslations, isTranslated } from "./translated";
import { isOurMistake } from "./whose-mistake";

/** What is broken breaks again and again. So many we tell from one visit, and each only once. */
const MOST = 5;
const told = new Set<string>();

/** Tells us that a script of ours stopped: on which page, and what it said. Nothing about the visitor (Web 10.30). */
function tell(error: unknown, place: string): void {
  // What breaks on a page that somebody else has changed says nothing about ours.
  if (!isOurMistake(error, window.location.origin) || isTranslated()) return;
  const said = saidBy(error);
  if (told.size >= MOST || told.has(said)) return;
  told.add(said);
  // If this fails too, there is nobody to tell.
  askApi(tellMistake, { body: { side: "browser", place, said } }).catch(() => undefined);
}

function usePlace(): string {
  const names = useParams<Record<string, string | string[]>>();
  return patternOf(usePathname(), names);
}

/** For a page that says itself that it broke (app/error.tsx). */
export function useTellMistake(error: unknown): void {
  const place = usePlace();
  useEffect(() => tell(error, place), [error, place]);
}

// Before React touches the page, so nothing of it is lost.
if (typeof window !== "undefined") followTranslations();

/** Hears what stops behind a button, on every page. */
export function WatchMistakes() {
  const place = usePlace();
  useEffect(() => {
    const onError = (event: ErrorEvent) => tell(event.error, place);
    const onRejection = (event: PromiseRejectionEvent) => tell(event.reason, place);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, [place]);
  return null;
}
