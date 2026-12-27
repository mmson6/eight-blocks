"use client";

import { ApiError, notMyOrder } from "@eightblocks/contracts";
import { Button, ButtonLink, Text } from "@eightblocks/ui";
import { useState } from "react";
import { askApi, wentWrong } from "../browser/api";

export function NotMe({ token }: { readonly token: string }) {
  const [state, setState] = useState<"ask" | "busy" | "done">("ask");
  const [problem, setProblem] = useState("");
  if (state === "done") {
    return (
      <>
        <Text as="p" strong role="status">
          Done. Your address is off this order.
        </Text>
        <ButtonLink to="/" look="second" full>
          Go to the first page
        </ButtonLink>
      </>
    );
  }
  return (
    <>
      <Button
        full
        busy={state === "busy"}
        onClick={async () => {
          setState("busy");
          try {
            await askApi(notMyOrder, { params: { token } });
            setState("done");
          } catch (error) {
            setState("ask");
            setProblem(
              error instanceof ApiError && error.code === "not_found"
                ? "This link was used before, or it is too old. Your address is not on the order any more."
                : wentWrong(error),
            );
          }
        }}
      >
        Take my address off
      </Button>
      {problem ? (
        <Text as="p" tone="error" role="alert">
          {problem}
        </Text>
      ) : null}
    </>
  );
}
