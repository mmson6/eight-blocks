"use client";

import { Button, ButtonLink, Note, Row } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useEffect, useState } from "react";

const PLACE = "eb_app_for_shops";

/** The way to the stores. Nothing stands here until our app for roasteries is in one of them (name.json). */
export const AppForShops = () => {
  const links = w.storeLinks("roasters");
  return links.length === 0 ? null : (
    <Row gap={10} wrap>
      {links.map((l) => (
        <ButtonLink key={l.to} look="second" small outside to={l.to}>
          {l.name}
        </ButtonLink>
      ))}
    </Row>
  );
};

/** Once on Today, until somebody has read it in this browser. */
export function HearOfTheApp() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    try {
      setShow(w.storeLinks("roasters").length > 0 && window.localStorage.getItem(PLACE) === null);
    } catch {
      // A browser that keeps nothing would show it every day.
    }
  }, []);
  if (!show) return null;
  const close = () => {
    setShow(false);
    try {
      window.localStorage.setItem(PLACE, "read");
    } catch {
      // The same.
    }
  };
  return (
    <Note title="There is an app for your shop" live={false}>
      <span>
        On a tablet at the counter it rings when a customer says “I am here”. An old iPad is enough.
      </span>
      <div className="note__act">
        <Row gap={10} wrap>
          <AppForShops />
          <Button look="quiet" small onClick={close}>
            Got it
          </Button>
        </Row>
      </div>
    </Note>
  );
}
