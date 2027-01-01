/** One text for each situation, for one reader. A situation that is forgotten does not compile. */
export type Says<Now extends { readonly is: string }, More extends readonly unknown[], Text> = {
  readonly [Is in Now["is"]]: (now: Extract<Now, { readonly is: Is }>, ...more: More) => Text;
};

/** For a place where an order that is over never stands. Between two answers one of them still can, so it has a text all the same. */
export const whenOver = <Text>(text: Text) =>
  ({
    given_up: text,
    with_them: text,
    never_had_it: text,
    left_all_the_same: text,
    still_there: text,
    given_away: text,
    cancelled: text,
    refunded: text,
  }) as const;

/** The text for this situation: `say(HEADLINE, order.state, order)`. */
export const say = <Now extends { readonly is: string }, More extends readonly unknown[], Text>(
  texts: Says<Now, More, Text>,
  now: Now,
  ...more: More
): Text => (texts[now.is as Now["is"]] as (now: Now, ...more: More) => Text)(now, ...more);
