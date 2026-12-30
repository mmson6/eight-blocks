import type { AnswerOf, getShopProblem } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

export type ProblemAnswer = AnswerOf<typeof getShopProblem>;

// The words are the same ones as in the app for roasteries.
export const kindWords = w.problemKind;
export const PLACE_WORDS = w.PROBLEM_PLACES;
export const decidedWords = w.problemDecided;
export const ADVICE = w.PROBLEM_ADVICE;
export const mostOf = w.mostProblems;
export const shareWords = w.shareOf;
