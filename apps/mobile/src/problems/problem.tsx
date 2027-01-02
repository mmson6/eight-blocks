import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Redirect, useLocalSearchParams } from "expo-router";
import { useOrder } from "../orders/use-order";
import { paths } from "../paths";
import { GoneScreen } from "../screens/gone";
import { BagProblem } from "./bag-problem";
import { Beans } from "./beans";
import { Counter } from "./counter";
import { itemOf } from "./kinds";
import { NotHere } from "./not-here";
import { Payment } from "./payment";
import { Safety } from "./safety";
import { Taste } from "./taste";

/** One kind of problem (App 5.25, 5.35, 5.36, 5.39 to 5.41, 5.44). */
export function ProblemScreen() {
  const said = useLocalSearchParams<{
    number: string;
    what: string;
    item?: string;
    after?: string;
    first?: string;
  }>();
  const { number = "", what } = said;
  const page = useOrder(number);
  const o = page.data;
  if (!o)
    return (
      <Page home={paths.order(number)}>
        <Loaded of={page}>{() => null}</Loaded>
      </Page>
    );
  if (o.isTest) return <Redirect href={paths.order(number)} />;
  const item = itemOf(o, said.item);
  /** Most kinds are about one coffee. With several in the order we ask which one first. */
  const which = <Redirect href={paths.problem(number)} />;
  switch (what) {
    case "wrong":
    case "bag":
      return item ? <BagProblem order={o} item={item} what={what} /> : which;
    case "beans":
      return item ? <Beans order={o} item={item} /> : which;
    case "taste":
      return item ? <Taste order={o} item={item} after={said.after} /> : which;
    case "safety":
      return item ? <Safety order={o} item={item} /> : which;
    case "missing":
      return o.get === "shipping" ? <NotHere order={o} /> : which;
    case "counter":
      return o.get === "pickup" ? <Counter order={o} first={said.first} /> : which;
    case "payment":
      return <Payment order={o} />;
    default:
      return <GoneScreen />;
  }
}
