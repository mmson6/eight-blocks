import { CoffeePage } from "./coffees/coffee";
import { CountPage } from "./coffees/count";
import { DetailsPage } from "./coffees/details";
import { GreenPage } from "./coffees/green";
import { PhotoPage } from "./coffees/photo";
import { PricePage } from "./coffees/price";
import { type PageOf, setPanes } from "./kit/registry";
import { BagsPage } from "./numbers/bags";
import { AheadPage } from "./numbers/cash";
import { CostsPage } from "./numbers/costs";
import { MissingPage } from "./numbers/missing";
import { PayoutPage, PayoutsPage } from "./numbers/payouts";
import { SalesPage } from "./numbers/sales";
import { WeekPage } from "./numbers/week";
import { BusinessPage } from "./orders/business";
import { NotHerePage } from "./orders/code";
import { LookForPage } from "./orders/hand";
import { OrderPage } from "./orders/order";
import { BothPage } from "./orders/several";
import { BoxPage, LabelsPage } from "./orders/ship";
import { WhichOnePage } from "./orders/which";
import { WritePage } from "./orders/write";
import { PatternPage, ProblemPage, ProblemsPage } from "./problems/problems";
import { BatchPage } from "./roast/batch";
import { PackPage } from "./roast/pack";
import { RoastCoffeePage } from "./roast/roast-coffee";
import { RoastDaysPage } from "./roast/roast-days";
import { RoastLogPage } from "./roast/roast-log";
import { RoastedPage } from "./roast/roasted";
import { ShortPage } from "./roast/short";
import { StoppedPage } from "./roast/stopped";
import { WeighPage } from "./roast/weigh";
import { BehindTheLock } from "./settings/numbers-lock";
import { MyPage, ShopPage, ShopSubPage } from "./settings/shop";
import { ClosingPage } from "./today/closing";
import { ShelfReadyPage } from "./today/shelf-ready";

/** Amounts of the shop: on a phone that asks for Face ID they wait for it. */
const locked = (Of: PageOf): PageOf =>
  function Locked(props) {
    return (
      <BehindTheLock>
        <Of {...props} />
      </BehindTheLock>
    );
  };

// Every page that a tablet shows beside a list or in the place of it, by its address (where.ts). On a phone app/ opens the same ones.
setPanes({
  "/order/[number]": OrderPage,
  "/look-for/[number]": LookForPage,
  "/write/[number]": WritePage,
  "/box/[number]": BoxPage,
  "/labels": LabelsPage,
  "/business/[number]": BusinessPage,
  "/both/[numbers]": BothPage,
  "/not-here": NotHerePage,
  "/which-one/[first]": WhichOnePage,
  "/weigh": WeighPage,
  "/roast-coffee/[on]/[coffee]": RoastCoffeePage,
  "/short/[on]/[coffee]": ShortPage,
  "/roasted/[on]": RoastedPage,
  "/pack/[on]": PackPage,
  "/roast-days": RoastDaysPage,
  "/roast-log": RoastLogPage,
  "/batch/[id]": BatchPage,
  "/stopped/[id]": StoppedPage,
  "/shelf-ready": ShelfReadyPage,
  "/closing": ClosingPage,
  "/week": locked(WeekPage),
  "/missing": locked(MissingPage),
  "/sales": locked(SalesPage),
  "/bags": locked(BagsPage),
  "/costs": locked(CostsPage),
  "/payouts": locked(PayoutsPage),
  "/payout/[id]": locked(PayoutPage),
  "/ahead": locked(AheadPage),
  "/coffee/[id]": CoffeePage,
  "/price/[id]": PricePage,
  "/photo/[id]": PhotoPage,
  "/details/[id]": DetailsPage,
  "/green": GreenPage,
  "/count": CountPage,
  "/problems": ProblemsPage,
  "/problem/[id]": ProblemPage,
  "/pattern": PatternPage,
  "/shop": ShopPage,
  "/shop/[page]": ShopSubPage,
  "/me": MyPage,
});
