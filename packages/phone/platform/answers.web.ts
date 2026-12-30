import type { Tapped } from "./notices.types";

export interface Answers {
  readonly isOne: (t: Tapped) => boolean;
  readonly give: (t: Tapped) => Promise<void>;
}
let answers: Answers | null = null;
export const isAnswer = (t: Tapped): boolean => answers?.isOne(t) ?? false;

/** A browser has no buttons under a notice. A test presses one: `await window.answerNotice({ opens, kind, button, data })`. */
export function hearAnswers(how: Answers): void {
  answers = how;
  (globalThis as unknown as { answerNotice?: Answers["give"] }).answerNotice = how.give;
}
