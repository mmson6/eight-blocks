"use client";

import { follow, unfollow } from "@eightblocks/contracts";
import { Button, ButtonLink, Text } from "@eightblocks/ui";
import { useState } from "react";
import { askApi, wentWrong } from "../browser/api";
import { paths } from "../paths";

/** Follow a roastery. Who is not signed in signs in first and comes back here. */
export function FollowButton({
  shop,
  name,
  following,
  here,
  small = false,
}: {
  readonly shop: string;
  readonly name: string;
  readonly following: boolean | null;
  readonly here: string;
  readonly small?: boolean;
}) {
  const [on, setOn] = useState(following ?? false);
  const [problem, setProblem] = useState("");
  if (following === null) {
    return (
      <ButtonLink to={paths.signIn(here)} look="second" small={small} label={`Follow ${name}`}>
        Follow
      </ButtonLink>
    );
  }
  const press = async () => {
    setOn(!on);
    setProblem("");
    try {
      await askApi(on ? unfollow : follow, { params: { shop } });
    } catch (error) {
      setOn(on);
      setProblem(wentWrong(error));
    }
  };
  return (
    <>
      <Button look={on ? "chosen" : "second"} small={small} aria-pressed={on} onClick={press}>
        {on ? "Following" : "Follow"}
        <span className="sr-only"> {name}</span>
      </Button>
      {problem ? (
        <Text tone="error" size={15}>
          {problem}
        </Text>
      ) : null}
    </>
  );
}
