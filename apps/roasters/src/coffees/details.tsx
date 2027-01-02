import { type CoffeeSheet, changeCoffee, changeMany, type SizeOfCoffee } from "@eightblocks/contracts";
import { isOnPage } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Chip, Segments, Switch } from "@eightblocks/phone/kit/pick";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { Unfold } from "@eightblocks/phone/kit/unfold";
import { feel } from "@eightblocks/phone/platform/feel";
import { useTyped } from "@eightblocks/phone/platform/typed";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { useLeave } from "../kit/beside";
import { Pane } from "../kit/pane";
import { Choice, Tile } from "../kit/parts";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { changesOf, onlyNew, type Typed, typedOf } from "./changes";
import { renewCoffees, useCoffee } from "./coffees";

/** Everything about a coffee that somebody changes on the way (5.9). The rest is on the website. */
export function DetailsPage({ id = "" }: { readonly id?: string }) {
  const of = useCoffee(id);
  if (!of.data)
    return (
      <Pane title="Everything about it" home={paths.coffees}>
        <Loaded of={of} needs="This coffee">
          {() => null}
        </Loaded>
      </Pane>
    );
  return <Form key={id} coffee={of.data} />;
}

type Grind = SizeOfCoffee["grinds"][number];
const GRINDS: readonly Grind[] = ["whole_bean", "drip", "espresso", "french_press"];
const LEVELS = [
  { key: "light", name: "Light" },
  { key: "medium", name: "Medium" },
  { key: "dark", name: "Dark" },
] as const;
const TASTES = Object.keys(w.TASTES) as readonly NonNullable<CoffeeSheet["taste"]>[];
const NOTHING_YET: Partial<Typed> = {};

function Form({ coffee: c }: { readonly coffee: CoffeeSheet }) {
  const { shop } = useShop();
  const leave = useLeave(paths.coffee(c.id));
  const { busy, wrong, run } = usePress();
  const [before] = useState(() => typedOf(c));
  // Only what somebody has typed is kept while they are away. The rest may be another one when they come back.
  const [typed, setTyped, wasSent] = useTyped<Partial<Typed>>(`details/${c.id}`, NOTHING_YET);
  const now: Typed = { ...before, ...typed };
  const all: readonly Grind[] = [...new Set(c.sizes.flatMap((s) => s.grinds))];
  const [grinds, setGrinds] = useState(all);
  const [isOpen, setIsOpen] = useState(false);
  const put = (some: Partial<Typed>) => setTyped(onlyNew(before, { ...typed, ...some }) ?? NOTHING_YET);
  const changes = changesOf(before, now);
  const grindsChange = c.sizes.length > 0 && [...grinds].sort().join() !== [...all].sort().join();
  const isNew = Object.keys(changes).length > 0 || grindsChange;
  const save = () =>
    run(
      async () => {
        const params = { shop, id: c.id };
        const state =
          Object.keys(changes).length > 0 ? await ask(changeCoffee, { params, body: changes }) : null;
        if (grindsChange)
          await ask(changeMany, {
            params: { shop },
            body: { ids: [c.id], change: { what: "grinds", grinds: [...grinds] }, look: false },
          });
        wasSent();
        await renewCoffees();
        feel.done();
        const [missing] = state?.missing ?? [];
        say(missing && isOnPage(c.state) ? `It is a draft now. ${w.COFFEE_NEEDS[missing]}` : "Saved.");
        leave();
      },
      (error) => (now.name.trim() === "" ? w.COFFEE_NEEDS.name : w.numberWrong(error.details)),
    );
  const flip = (id: string) =>
    put({ days: now.days.includes(id) ? now.days.filter((d) => d !== id) : [...now.days, id] });
  return (
    <Pane
      title={w.shortCoffee(c.name)}
      home={paths.coffee(c.id)}
      gap={18}
      long
      right={
        <Button small narrow busy={busy} off={!isNew || now.name.trim() === ""} onPress={() => void save()}>
          Save
        </Button>
      }
      aside={
        <>
          <Card gap={12}>
            <T k="row" w={600}>
              Roast days
            </T>
            {c.allDays.length === 0 ? (
              <T k="small" tone="soft">
                You have no roast days yet.
              </T>
            ) : (
              <Box row wrap gap={8}>
                {c.allDays.map((d) => (
                  <Chip key={d.id} on={now.days.includes(d.id)} onPress={() => flip(d.id)}>
                    {d.everyWeeks === 2
                      ? `Every other ${w.weekdayLong(d.weekday)}`
                      : w.weekdayLong(d.weekday)}
                  </Chip>
                ))}
              </Box>
            )}
          </Card>
          <Fields note="Without a number people can order as many as they like.">
            <Field
              name="Most bags per roast"
              value={now.maxBags}
              onChange={(maxBags) => put({ maxBags: maxBags.replace(/\D/g, "") })}
              keyboardType="number-pad"
              maxLength={4}
            />
          </Fields>
          {c.sizes.length > 0 ? (
            <Card gap={12}>
              <T k="row" w={600}>
                Grinds
              </T>
              <Box row wrap gap={8}>
                {GRINDS.map((g) => (
                  <Chip
                    key={g}
                    on={grinds.includes(g)}
                    onPress={() => {
                      const next = grinds.includes(g) ? grinds.filter((x) => x !== g) : [...grinds, g];
                      // Whole bean counts, but nothing at all does not.
                      if (next.length > 0) setGrinds(next);
                    }}
                  >
                    {w.sentence(w.grind(g))}
                  </Chip>
                ))}
              </Box>
            </Card>
          ) : null}
          <Rows title="Sizes">
            {c.sizes.map((s) => (
              <Row
                key={s.id}
                title={s.label}
                {...(s.available ? {} : { sub: "Not on sale" })}
                end={w.usd(s.cents)}
                to={paths.price(c.id, s.id)}
              />
            ))}
            <Row title="Another size" to={paths.web(`/coffees/${c.id}`)} />
          </Rows>
          <Rows inset={62}>
            <Row
              title="Farm, words, recipe, sets"
              sub="First and last day, a copy, take it off. On the website"
              picture={<Tile icon="globe" />}
              to={paths.web(`/coffees/${c.id}`)}
            />
          </Rows>
        </>
      }
    >
      <Fields>
        <Field name="Name" value={now.name} onChange={(name) => put({ name })} maxLength={80} />
        <Field
          name="Notes"
          value={now.notes}
          onChange={(notes) => put({ notes })}
          placeholder="Jasmine, peach, black tea"
          maxLength={240}
        />
        <Field name="Origin" value={now.origin} onChange={(origin) => put({ origin })} maxLength={120} />
        <Field name="Process" value={now.process} onChange={(process) => put({ process })} maxLength={80} />
      </Fields>
      <Rows>
        <Unfold
          title="How does it taste?"
          end={now.taste ? w.taste(now.taste) : "Choose one"}
          isOpen={isOpen}
          onPress={() => setIsOpen(!isOpen)}
          flush
        >
          {TASTES.map((taste) => (
            <Row
              key={taste}
              title={w.taste(taste)}
              on={now.taste === taste}
              unmarked
              picture={<Choice on={now.taste === taste} />}
              onPress={() => {
                feel.tick();
                put({ taste });
                setIsOpen(false);
              }}
            />
          ))}
        </Unfold>
      </Rows>
      <Card gap={12}>
        <T k="row" w={600}>
          Roast
        </T>
        <Segments
          label="Roast"
          options={LEVELS}
          value={now.roastLevel}
          onChange={(roastLevel) => put({ roastLevel })}
        />
      </Card>
      <Fields note="So many days after its roast. Your page and the app of your customers say it.">
        <Field
          name="Best from day"
          value={now.bestFrom}
          onChange={(bestFrom) => put({ bestFrom: bestFrom.replace(/\D/g, "") })}
          keyboardType="number-pad"
          maxLength={2}
        />
        <Field
          name="Best until day"
          value={now.bestUntil}
          onChange={(bestUntil) => put({ bestUntil: bestUntil.replace(/\D/g, "") })}
          keyboardType="number-pad"
          maxLength={3}
        />
      </Fields>
      <Rows>
        <Row
          title="Decaf"
          control={<Switch label="Decaf" on={now.decaf} onChange={(decaf) => put({ decaf })} />}
        />
        <Row
          title="Organic"
          sub={c.organicPaper ? "We have your certificate" : "Only with a certificate. Add it on the website"}
          control={<Switch label="Organic" on={now.organic} onChange={(organic) => put({ organic })} />}
        />
        <Row
          title="Flavored"
          sub="A syrup or an aroma was added"
          control={<Switch label="Flavored" on={now.flavored} onChange={(flavored) => put({ flavored })} />}
        />
      </Rows>
      {now.flavored ? (
        <Fields note={w.COFFEE_NEEDS.ingredients}>
          <Field
            name="Ingredients"
            value={now.ingredients}
            onChange={(ingredients) => put({ ingredients })}
            named
            tall
            maxLength={500}
          />
          <Field
            name="Allergens"
            value={now.allergens}
            onChange={(allergens) => put({ allergens })}
            maxLength={200}
          />
        </Fields>
      ) : null}
      <Wrong>{wrong}</Wrong>
    </Pane>
  );
}
