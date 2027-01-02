import type { PlainDate } from "@eightblocks/core";
import type { ColumnType, Generated, GeneratedAlways } from "kysely";

/*
 * Made by `pnpm --filter @eightblocks/adapters schema` from db/migrations. Do not edit it by hand:
 * change the database with a new migration and run the command again. A test compares the two.
 */

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json | undefined };
/** Read as a value, written as JSON text or a value. */
export type JsonColumn = ColumnType<Json, unknown, unknown>;

export interface AccessRequestTable {
  id: Generated<string>;
  roastery_id: string;
  claim_id: string | null;
  person_name: string;
  email: string;
  says: "owner" | "works_there";
  note: string | null;
  created_at: Generated<Date>;
  answer_by: Date;
  answer: "staff" | "owner" | "unknown_person" | null;
  answered_by: string | null;
  answered_at: Date | null;
}

export interface AccountTable {
  id: Generated<string>;
  code: string;
  name: string;
  kind: "asset" | "liability" | "revenue" | "expense";
  roastery_id: string | null;
  created_at: Generated<Date>;
}

export interface AccountDeletionTable {
  id: Generated<string>;
  user_id: string | null;
  because:
    | "buys_elsewhere"
    | "too_many_messages"
    | "too_expensive"
    | "no_roaster_near"
    | "second_account"
    | null;
  asked_at: Generated<Date>;
  done_at: Date | null;
  email: string | null;
}

export interface AccountStopTable {
  id: Generated<string>;
  user_id: string | null;
  email: string | null;
  because: string;
  stopped_by: string;
  stopped_at: Generated<Date>;
  lifted_at: Date | null;
  email_hash: string | null;
}

export interface AgreementVersionTable {
  version: string;
  id: Generated<string>;
  starts_on: PlainDate;
  file_key: string;
  changes: Generated<string[]>;
  told_at: Date | null;
  created_at: Generated<Date>;
}

export interface AnnouncementTable {
  id: Generated<string>;
  roastery_id: string;
  about: "new_coffee" | "just_roasted" | "closed_days";
  product_id: string | null;
  body: string;
  written_by: string;
  sent_at: Date;
  sent_to: Generated<number>;
  goes_out_on: PlainDate;
  went_out_at: Date | null;
}

export interface ArrivalTable {
  id: Generated<string>;
  roastery_id: string;
  person: string;
  kind: "counter" | "not_found" | "door";
  rang_at: Date;
  rings_at: Date[];
  seen_at: Date | null;
  seen_by: string | null;
  opens_at: Date | null;
  ended_at: Date | null;
  ended_how: "done" | "not_here" | "closed" | "over" | null;
}

export interface ArrivalDayTable {
  roastery_id: string;
  day: PlainDate;
  rings: Generated<number>;
  answered: Generated<number>;
  seconds: Generated<number>;
  silent: Generated<number>;
}

export interface ArrivalOrderTable {
  arrival_id: string;
  order_id: string;
}

export interface AuditLogTable {
  id: GeneratedAlways<number>;
  actor: string;
  action: string;
  target_kind: string;
  target_id: string;
  before: ColumnType<Json | null, unknown, unknown>;
  after: ColumnType<Json | null, unknown, unknown>;
  created_at: Generated<Date>;
  because: string | null;
}

export interface AuthAccountTable {
  id: string;
  account_id: string;
  provider_id: string;
  user_id: string;
  access_token: string | null;
  refresh_token: string | null;
  id_token: string | null;
  access_token_expires_at: Date | null;
  refresh_token_expires_at: Date | null;
  scope: string | null;
  password: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface AuthPasskeyTable {
  id: string;
  name: string | null;
  public_key: string;
  user_id: string;
  credential_id: string;
  counter: number;
  device_type: string;
  backed_up: boolean;
  transports: string | null;
  aaguid: string | null;
  created_at: Generated<Date | null>;
}

export interface AuthRateLimitTable {
  id: string;
  key: string;
  count: number;
  last_request: number;
}

export interface AuthSessionTable {
  id: string;
  token: string;
  user_id: string;
  expires_at: Date;
  user_agent: string | null;
  ip_address: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  with_passkey_at: Date | null;
  opened_from: string | null;
}

export interface AuthUserTable {
  id: string;
  name: Generated<string>;
  email: string;
  email_verified: Generated<boolean>;
  image: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface AuthVerificationTable {
  id: string;
  identifier: string;
  value: string;
  expires_at: Date;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface BagCostTable {
  product_variant_id: string;
  roastery_id: string;
  packaging_cents: number;
  box_cents: Generated<number>;
  updated_at: Generated<Date>;
}

export interface BankBalanceTable {
  roastery_id: string;
  on_date: PlainDate;
  amount_cents: number;
  typed_by: string;
}

export interface BankDisputeTable {
  id: Generated<string>;
  checkout_id: string;
  order_id: string | null;
  postage_payment_id: string | null;
  stripe_dispute_id: string;
  amount_cents: number;
  reason: string;
  respond_by: Date | null;
  status: Generated<"open" | "sent" | "won" | "lost" | "accepted">;
  evidence: ColumnType<Json, unknown, unknown>;
  created_at: Generated<Date>;
  moved_cents: Generated<number>;
  answered_at: Date | null;
  answered_by: string | null;
  closed_at: Date | null;
  cost_on: "roastery" | "platform" | null;
}

export interface BankLineTable {
  id: Generated<string>;
  roastery_id: string;
  connection_id: string;
  external_id: string;
  left_on: PlainDate;
  amount_cents: number;
  description: string;
  status: Generated<"waits" | "known" | "a_cost" | "not_a_cost">;
  expense_id: string | null;
  created_at: Date;
}

export interface BatchInWorkTable {
  roast_id: string;
  product_id: string;
  number: number;
  roastery_id: string;
  green_lb: number | null;
  is_checked: Generated<boolean>;
  weighed_at: Date;
  weighed_by: string;
}

export interface BatchStopTable {
  id: Generated<string>;
  roastery_id: string;
  product_id: string;
  roasted_on: PlainDate;
  batch_numbers: Generated<number[]>;
  kind: "quality" | "safety";
  stopped_by: "roastery" | "us" | "rule";
  actor: string | null;
  message: string;
  stopped_at: Generated<Date>;
  told_at: Date | null;
  choose_by: PlainDate | null;
  authority_told_at: Date | null;
  reopened_at: Date | null;
  closed_by: string | null;
  closed_at: Date | null;
  cause: string | null;
}

export interface BatchStopOrderTable {
  batch_stop_id: string;
  order_id: string;
  bags: number;
  read_at: Date | null;
  choice: "new_bag" | "refund" | "settled" | "other_roast" | null;
  chosen_by: "customer" | "time" | null;
  chosen_at: Date | null;
  left_all_the_same: Generated<boolean>;
}

export interface BatchStopStepTable {
  batch_stop_id: string;
  roastery_id: string;
  step: "shelf" | "cafes" | "own_website" | "counter_sign" | "written_down";
  note: string | null;
  done_by: string;
  done_at: Generated<Date>;
}

export interface BrewLogTable {
  id: Generated<string>;
  shelf_bag_id: string;
  user_id: string;
  method: "pour_over" | "espresso" | "french_press" | "cold_brew" | "v60" | "chemex" | "aeropress" | "drip";
  coffee_g: number;
  verdict: "sour" | "right" | "bitter" | null;
  created_at: Generated<Date>;
}

export interface BrewRecipeTable {
  product_id: string;
  method: "v60" | "chemex" | "french_press" | "aeropress" | "espresso" | "drip" | "cold_brew";
  coffee_g: number;
  water_g: number;
  water_c: number | null;
  grind: "fine" | "medium_fine" | "medium" | "coarse" | null;
  steps: ColumnType<Json, unknown, unknown>;
  updated_at: Generated<Date>;
}

export interface BrowserPageTable {
  session_id: string;
  roastery_id: string;
  seen_at: Date;
  can_ring: boolean;
}

export interface BusinessFileTable {
  id: Generated<string>;
  roastery_id: string;
  kind: "sales" | "roast_log";
  place: "counter" | "website" | "wholesale" | null;
  source: "shopify" | "square" | "squarespace" | "wix" | "woocommerce" | "csv";
  name: string;
  sheet: ColumnType<Json | null, unknown, unknown>;
  covers_from: PlainDate | null;
  covers_until: PlainDate | null;
  brought: Generated<number>;
  sent_by: string;
  sent_at: Generated<Date>;
  done_at: Date | null;
  connection_id: string | null;
}

export interface CafeBatchTable {
  roast_id: string;
  coffee_id: string;
  number: number;
  roastery_id: string;
  green_lb: number | null;
  roasted_lb: number | null;
  weighed_at: Date;
  weighed_by: string;
}

export interface CalendarFeedTable {
  id: Generated<string>;
  roastery_id: string;
  user_id: string;
  token_hash: string;
  created_at: Generated<Date>;
  revoked_at: Date | null;
}

export interface CallCountTable {
  key: string;
  since: Date;
  n: Generated<number>;
}

export interface CarrierClaimTable {
  id: Generated<string>;
  shipment_id: string;
  kind: "lost" | "damaged";
  worth_cents: number;
  can_send_from: PlainDate;
  send_until: PlainDate;
  sent_at: Date | null;
  answer: "paid" | "refused" | null;
  paid_cents: number | null;
  answered_at: Date | null;
  sent_by: string | null;
}

export interface CarrierHolidayTable {
  carrier: Generated<string>;
  on_date: PlainDate;
  name: string;
}

export interface CarrierPickupTable {
  id: Generated<string>;
  roastery_id: string;
  carrier: Generated<string>;
  on_date: PlainDate;
  boxes: number;
  confirmation: string | null;
  asked_by: string;
  cancelled_at: Date | null;
  created_at: Generated<Date>;
}

export interface CheckoutTable {
  id: Generated<string>;
  customer_id: string | null;
  user_id: string | null;
  status: Generated<"open" | "paid" | "failed" | "expired">;
  stripe_payment_intent_id: string | null;
  card_fingerprint: string | null;
  currency: Generated<string>;
  total_cents: Generated<number>;
  created_at: Generated<Date>;
  paid_at: Date | null;
  number: Generated<number>;
  wish: ColumnType<Json | null, unknown, unknown>;
  card_brand: string | null;
  card_last4: string | null;
  declines: Generated<number>;
  forgotten_at: Date | null;
  points_held: Generated<number>;
  paying_since: Date | null;
  bank_asks: Generated<boolean>;
}

export interface ClosureTable {
  id: Generated<string>;
  roastery_id: string;
  starts_on: PlainDate;
  ends_on: PlainDate;
  reason: string | null;
  created_at: Generated<Date>;
}

export interface CoffeeLossTable {
  product_id: string;
  roastery_id: string;
  loss_bps: number;
  comes_from: Generated<"usual" | "typed" | "weighed">;
  updated_at: Generated<Date>;
}

export interface CoffeeMadeOfTable {
  product_id: string;
  green_lot_id: string;
  roastery_id: string;
  share_bps: number;
}

export interface CoffeeNotSoldTable {
  id: Generated<string>;
  roastery_id: string;
  product_id: string | null;
  on_date: PlainDate;
  pounds: number;
  because: "tasting" | "gift" | "burnt" | "too_old" | "other";
  added_by: string;
  created_at: Generated<Date>;
}

export interface CompanyTable {
  id: Generated<string>;
  market_id: string;
  slug: string;
  name: string;
  kind: "office" | "cafe" | "shop" | "restaurant";
  drinkers: number | null;
  sells_it_on: boolean;
  street: string;
  unit: string | null;
  city: string;
  region: string;
  postal_code: string;
  lat: number | null;
  lng: number | null;
  deliver_note: string | null;
  email: string;
  phone: string | null;
  grind: Generated<string>;
  certificate_key: string | null;
  certificate_sent_at: Date | null;
  created_at: Date;
}

export interface CompanyInviteTable {
  id: Generated<string>;
  company_id: string;
  email: string;
  from_shop: string | null;
  invited_by: string;
  made_at: Date;
  accepted_at: Date | null;
}

export interface CompanyMemberTable {
  company_id: string;
  user_id: string;
  joined_at: Date;
}

export interface ConcernReportTable {
  id: Generated<string>;
  roastery_id: string;
  kind: "food_safety" | "false_date" | "identity" | "other";
  body: string;
  email: string | null;
  came_by: Generated<"page" | "phone">;
  handled_at: Date | null;
  created_at: Generated<Date>;
  handled_by: string | null;
  outcome: string | null;
  answer: string | null;
}

export interface ConnectionTable {
  id: Generated<string>;
  roastery_id: string;
  source: "shopify" | "square" | "bank";
  external_id: string;
  name: string;
  places: Generated<string[]>;
  takes_people: Generated<boolean>;
  starts_on: PlainDate;
  pulled_until: Date | null;
  reading_from: Date | null;
  pulled_at: Date | null;
  balance_cents: number | null;
  trouble: "silent" | "signed_out" | "left" | null;
  trouble_since: Date | null;
  connected_by: string;
  connected_at: Date;
  ended_at: Date | null;
}

export interface ConnectionKeyTable {
  connection_id: string;
  sealed: string;
  saved_at: Date;
}

export interface CounterItemTable {
  id: Generated<string>;
  roastery_id: string;
  name: string;
  price_cents: number;
  is_from: Generated<boolean>;
  photo_key: string | null;
  shown: Generated<boolean>;
  sort_order: Generated<number>;
  created_at: Generated<Date>;
}

export interface CustomerTable {
  id: Generated<string>;
  email: string;
  user_id: string | null;
  created_at: Generated<Date>;
}

export interface CustomerProfileTable {
  user_id: string;
  display_name: string | null;
  created_at: Generated<Date>;
  suggest_from_orders: Generated<boolean>;
  name_for_counter: string | null;
}

export interface CustomerRoasteryLinkTable {
  roastery_id: string;
  customer_id: string;
  source: "roastery_qr" | "roastery_link" | "roastery_list" | "platform";
  first_touch_at: Generated<Date>;
  locked_at: Date | null;
}

export interface DetailsCheckTable {
  roastery_id: string;
  year: number;
  asked_at: Generated<Date>;
  asked_again_at: Date | null;
  answered_at: Date | null;
  answered_by: string | null;
  changed: Generated<string[]>;
}

export interface DeviceTable {
  id: Generated<string>;
  user_id: string;
  platform: "ios" | "android";
  push_token: string;
  last_seen_at: Generated<Date>;
  created_at: Generated<Date>;
  session_id: string;
  live_token: string | null;
  has_widget: Generated<boolean>;
  app: Generated<"customer" | "roaster">;
  time_zone: string | null;
  warned_at: Date | null;
  shop_stamp: string | null;
  shop_told_at: Date | null;
}

export interface DeviceDayTable {
  device_id: string;
  roastery_id: string;
  day: PlainDate;
  is_off: Generated<boolean>;
}

export interface EmailChangeTable {
  id: Generated<string>;
  user_id: string;
  old_email: string;
  new_email: string;
  token_hash: string;
  changed_at: Generated<Date>;
  undo_until: Date;
  undone_at: Date | null;
}

export interface EmailOffTable {
  email_hash: string;
  topic:
    | "roast_days"
    | "new_coffee"
    | "openings"
    | "one_question"
    | "tell_me_when"
    | "offers"
    | "listing_report"
    | "from_roaster"
    | "points"
    | "everything";
  roastery_id: string | null;
  off_at: Generated<Date>;
}

export interface ExcusedDayTable {
  market_id: string;
  day: PlainDate;
  why: "storm" | "outage";
  added_by: string;
  added_at: Date;
}

export interface ExpenseTable {
  id: Generated<string>;
  roastery_id: string;
  paid_on: PlainDate;
  paid_to: string;
  category:
    | "green"
    | "bags_labels"
    | "rent"
    | "wages"
    | "power_gas"
    | "repairs"
    | "software"
    | "phone_internet"
    | "cleaning"
    | "accountant"
    | "insurance"
    | "license"
    | "postage"
    | "equipment"
    | "marketing"
    | "other"
    | "loan_interest"
    | "loan_payback"
    | "owner_pay"
    | "sales_tax"
    | "income_tax";
  amount_cents: number;
  note: string | null;
  lasts_years: number | null;
  regular_cost_id: string | null;
  receipt_id: string | null;
  added_by: string;
  created_at: Generated<Date>;
}

export interface FeatureInterestTable {
  roastery_id: string;
  feature: "shopify" | "square" | "bank" | "sell_goods";
  asked_by: string;
  note: string | null;
  created_at: Generated<Date>;
}

export interface FeePlanTable {
  id: Generated<string>;
  code: string;
  name: string;
  created_at: Generated<Date>;
  family: string;
  starts_at: Date | null;
  told_at: Date | null;
  added_by: string | null;
}

export interface FeeRuleTable {
  id: Generated<string>;
  fee_plan_id: string;
  acquisition: "platform" | "roastery";
  order_seq: "first" | "repeat" | "any";
  rate_bps: number;
}

export interface FriendPickupTable {
  order_id: string;
  token_hash: string;
  email: string | null;
  created_at: Date;
  ended_at: Date | null;
}

export interface GiftTable {
  order_id: string;
  from_name: string;
  to_name: string;
  to_email: string | null;
  message: string | null;
  give_up_at: Date | null;
  answered_at: Date | null;
  asked_at: Date | null;
  asks: Generated<number>;
  asked_again_at: Date | null;
  answered_by: "friend" | "giver" | null;
  bounced_at: Date | null;
}

export interface GoalTable {
  id: Generated<string>;
  roastery_id: string;
  amount_cents: number;
  by_date: PlainDate;
  created_at: Generated<Date>;
  ended_at: Date | null;
}

export interface GreenCountTable {
  id: Generated<string>;
  roastery_id: string;
  green_lot_id: string;
  counted_at: Generated<Date>;
  pounds: number;
  books_pounds: number | null;
  counted_by: string;
}

export interface GreenLotTable {
  id: Generated<string>;
  roastery_id: string;
  supplier_id: string | null;
  name: string;
  lot_code: string | null;
  harvest: string | null;
  bag_lb: Generated<number>;
  safety_days: Generated<number>;
  is_last: Generated<boolean>;
  closed_on: PlainDate | null;
  created_at: Generated<Date>;
}

export interface GreenPurchaseTable {
  id: Generated<string>;
  roastery_id: string;
  green_lot_id: string;
  pounds: number;
  cents_per_lb: number;
  ordered_on: PlainDate | null;
  expected_on: PlainDate | null;
  arrived_on: PlainDate | null;
  receipt_id: string | null;
  added_by: string;
  created_at: Generated<Date>;
  arrived_said_by: string | null;
  needs_price: Generated<boolean>;
  corrected_at: Date | null;
  corrected_by: string | null;
}

export interface GuestPhoneTable {
  id: Generated<string>;
  checkout_id: string;
  platform: "ios" | "android";
  push_token: string;
  live_token: string | null;
  last_seen_at: Date;
  created_at: Date;
}

export interface IdempotencyKeyTable {
  key: string;
  actor: string;
  request_hash: string;
  response: ColumnType<Json | null, unknown, unknown>;
  created_at: Generated<Date>;
}

export interface ImportJobTable {
  id: Generated<string>;
  roastery_id: string;
  source:
    | "shopify_feed"
    | "shopify"
    | "square"
    | "squarespace"
    | "wix"
    | "woocommerce"
    | "csv"
    | "label_photo";
  source_url: string | null;
  status: Generated<"queued" | "running" | "done" | "failed">;
  created_count: Generated<number>;
  skipped_count: Generated<number>;
  error: string | null;
  created_by: string;
  created_at: Generated<Date>;
  finished_at: Date | null;
  kind: Generated<"catalog" | "sales" | "roast_log">;
  file_key: string | null;
  unclear: ColumnType<Json, unknown, unknown>;
}

export interface ImportMemoryTable {
  roastery_id: string;
  kind: "catalog" | "sales" | "roast_log" | "bank";
  source: string;
  columns: ColumnType<Json, unknown, unknown>;
  names: ColumnType<Json, unknown, unknown>;
  updated_at: Generated<Date>;
}

export interface ImportedOrderTable {
  id: Generated<string>;
  roastery_id: string;
  place: "counter" | "website" | "wholesale";
  external_id: string;
  sold_at: Date;
  amount_cents: number;
  own_customer_id: string | null;
  created_at: Generated<Date>;
  mailed: Generated<boolean>;
  free_postage: Generated<boolean>;
  business_file_id: string | null;
}

export interface ImportedOrderLineTable {
  id: GeneratedAlways<number>;
  imported_order_id: string;
  roastery_id: string;
  product_id: string | null;
  name: string;
  what: Generated<"coffee" | "drinks_and_food" | "goods">;
  grams: number | null;
  quantity: number;
  amount_cents: number;
}

export interface InviteCodeTable {
  code: string;
  user_id: string;
  created_at: Generated<Date>;
}

export interface InviteUseTable {
  checkout_id: string;
  code: string | null;
  for_friend: number;
  for_sender: number;
  made_at: Date;
  sender_got_at: Date | null;
  friend_got_at: Date | null;
}

export interface ItsMeTable {
  id: Generated<string>;
  device_id: string;
  user_id: string;
  asked_at: Date;
  until: Date;
  code_hash: string | null;
  tries: Generated<number>;
  answer: "yes" | "no" | null;
  answered_at: Date | null;
}

export interface JobTable {
  name: string;
  due_at: Generated<Date>;
  taken_until: Date | null;
  last_run_at: Date | null;
  last_error: string | null;
  failures: Generated<number>;
}

export interface JournalEntryTable {
  id: Generated<string>;
  kind: string;
  checkout_id: string | null;
  order_id: string | null;
  memo: string | null;
  occurred_at: Generated<Date>;
  created_at: Generated<Date>;
  ref: string | null;
}

export interface LicenseHintTable {
  market_id: string;
  place: string;
  paper: string;
  sort_order: Generated<number>;
}

export interface ListingTable {
  id: Generated<string>;
  slug: string;
  name: string;
  status: Generated<"draft" | "prepared" | "public_info" | "roastery_confirmed" | "orderable" | "removed">;
  roastery_id: string | null;
  website_url: string | null;
  street: string | null;
  city: string | null;
  region: string;
  postal_code: string | null;
  lat: number | null;
  lng: number | null;
  neighborhood_id: string | null;
  hours: ColumnType<Json | null, unknown, unknown>;
  sells_online: boolean | null;
  pickup_offered: boolean | null;
  free_shipping_threshold_cents: number | null;
  price_low_cents: number | null;
  price_high_cents: number | null;
  roast_note: string | null;
  contact_email: string | null;
  verified_on: PlainDate | null;
  verified_by: "auto" | "desk" | "roastery" | null;
  source_note: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  market_id: string;
  phone: string | null;
  instagram: string | null;
  removed_at: Date | null;
  removed_by: string | null;
  removed_because: string | null;
  our_note: string | null;
}

export interface ListingClaimTable {
  id: Generated<string>;
  listing_id: string;
  user_id: string;
  status: Generated<"pending" | "waiting_owner" | "approved" | "rejected" | "expired">;
  evidence_url: string | null;
  created_at: Generated<Date>;
  decided_at: Date | null;
  method:
    | "email_code"
    | "phone_code"
    | "email_link"
    | "in_person"
    | "website_word"
    | "instagram"
    | "license"
    | null;
  code_hash: string | null;
  code_expires_at: Date | null;
  code_tries: Generated<number>;
  disputes_owner: Generated<boolean>;
  decided_note: string | null;
  says: Generated<"owner" | "works_there">;
  word: string | null;
  call_at: Date | null;
  settled_by: string | null;
  file_key: string | null;
  sent_to: string | null;
  person_name: string | null;
  proof_held_at: Date | null;
  sends: Generated<number>;
  last_sent_at: Date | null;
}

export interface ListingContactTable {
  id: Generated<string>;
  listing_id: string;
  how: "email" | "call" | "visit" | "instagram";
  on_date: PlainDate;
  note: string | null;
  by_whom: string;
  created_at: Generated<Date>;
}

export interface ListingDayTable {
  listing_id: string;
  day: PlainDate;
  kind: string;
  people: number;
}

export interface ListingEventTable {
  id: GeneratedAlways<number>;
  listing_id: string;
  market_id: string;
  kind:
    | "view"
    | "outbound_click"
    | "notify_request"
    | "claim_started"
    | "nearby_roastery_click"
    | "directions_click"
    | "qr_scan"
    | "link_open";
  occurred_at: Generated<Date>;
  visitor_key: string | null;
}

export interface ListingPhotoTable {
  id: Generated<string>;
  listing_id: string;
  url: string;
  source: "own" | "permission" | "roastery_upload";
  license_note: string | null;
  sort_order: Generated<number>;
  created_at: Generated<Date>;
}

export interface ListingReportTable {
  id: Generated<string>;
  listing_id: string;
  kind: "facts" | "closed_for_good" | "does_not_roast" | "old_price" | "remove_my_page";
  body: string | null;
  email: string | null;
  created_at: Generated<Date>;
  handled_at: Date | null;
  outcome: string | null;
  handled_by: string | null;
  answer: string | null;
}

export interface ListingSuggestionTable {
  id: Generated<string>;
  name: string;
  address: string;
  web: string | null;
  person_name: string;
  email: string;
  created_at: Generated<Date>;
  handled_at: Date | null;
  listing_id: string | null;
  answer: string | null;
  handled_by: string | null;
}

export interface LiveOrderTable {
  id: Generated<string>;
  order_id: string;
  day: PlainDate;
  platform: "ios" | "android";
  device_id: string | null;
  guest_phone_id: string | null;
  token: string | null;
  said: string | null;
  turns_at: Date | null;
  created_at: Date;
  ended_at: Date | null;
  ended_how: "not_today" | "done" | "day_over" | "stopped" | "gone" | "unwanted" | null;
}

export interface MarketTable {
  id: Generated<string>;
  slug: string;
  name: string;
  status: Generated<"planned" | "live" | "paused">;
  timezone: string;
  country: Generated<string>;
  currency: Generated<string>;
  center_lat: number;
  center_lng: number;
  shipping_regions: Generated<string[]>;
  created_at: Generated<Date>;
  pickup_hold_days: Generated<number>;
  shop_closed_extra_days: Generated<number>;
  report_days: Generated<number>;
  auto_approve_cents: Generated<number>;
  parcel_late_days: Generated<number>;
  nearby_miles: Generated<number>;
  support_answer_hours: Generated<number>;
  ready_sale_days: Generated<number>;
  partner_places: Generated<number>;
  partner_months: Generated<number>;
  notice_from_hour: Generated<number>;
  notice_until_hour: Generated<number>;
  claim_owner_days: Generated<number>;
  claim_protected_days: Generated<number>;
  bank_days: Generated<number>;
  person_from_reports: Generated<number>;
  batch_from_reports: Generated<number>;
  shop_answer_hours: Generated<number>;
  tax_filed_by: Generated<"roastery" | "eightblocks">;
  card_rate_bps: Generated<number>;
  card_fixed_cents: Generated<number>;
  center_city: string | null;
  center_postal_code: string | null;
  center_region: string | null;
  added_by: string | null;
  announced_at: Date | null;
  wholesale_first_bps: Generated<number>;
  wholesale_later_bps: Generated<number>;
  wholesale_first_months: Generated<number>;
  bank_rate_bps: Generated<number>;
  bank_max_cents: Generated<number>;
}

export interface MessagePreferenceTable {
  user_id: string;
  channel: "email" | "push";
  topic:
    | "orders"
    | "lock_screen"
    | "roast_days"
    | "new_coffee"
    | "openings"
    | "one_question"
    | "runs_out"
    | "at_its_best"
    | "offers";
  enabled: boolean;
  updated_at: Generated<Date>;
}

export interface MessageSentTable {
  id: GeneratedAlways<number>;
  dedupe_key: string;
  template: string;
  channel: "email" | "push" | "sms";
  recipient: string | null;
  order_id: string | null;
  provider_ref: string | null;
  opened_at: Date | null;
  bounced_at: Date | null;
  created_at: Generated<Date>;
  trace: Generated<string | null>;
}

export interface MistakeTable {
  id: Generated<string>;
  side: "api" | "worker" | "website" | "browser" | "app";
  place: string;
  said: string;
  times: Generated<number>;
  first_at: Date;
  last_at: Date;
  trace: string | null;
  device: string | null;
  fixed_at: Date | null;
}

export interface MonthNoteTable {
  roastery_id: string;
  month: PlainDate;
  went_well: string | null;
  to_change: string | null;
  updated_at: Generated<Date>;
}

export interface NeighborhoodTable {
  id: Generated<string>;
  slug: string;
  name: string;
  kind: "city_area" | "suburb";
  created_at: Generated<Date>;
  market_id: string;
  center_lat: number | null;
  center_lng: number | null;
}

export interface NoticeTable {
  id: Generated<string>;
  user_id: string;
  key: string;
  kind: string;
  title: string;
  body: string;
  opens: string;
  product_id: string | null;
  created_at: Date;
}

export interface NumbersSettingTable {
  roastery_id: string;
  started_at: Generated<Date>;
  start_done_at: Date | null;
  cash_floor_cents: Generated<number>;
  income_tax_bps: number | null;
  sales_tax_every: "month" | "quarter" | "year" | null;
  sells_drinks_too: Generated<boolean>;
  drinks_cost_bps: Generated<number>;
  updated_at: Generated<Date>;
  wholesale_lb_cents: number | null;
  wholesale_bag_lb: Generated<number>;
  wholesale_bag_cents: number | null;
}

export interface OnVacationTable {
  user_id: string;
  until: PlainDate;
  set_at: Date;
}

export interface OpeningCheckTable {
  id: Generated<string>;
  roastery_id: string;
  sent_by: string;
  sent_at: Generated<Date>;
  opens_at: Date;
  answer: "yes" | "change" | null;
  what_to_change: string | null;
  answered_by: string | null;
  answered_at: Date | null;
}

export interface OrderAccessTokenTable {
  id: Generated<string>;
  checkout_id: string;
  token_hash: string;
  expires_at: Date;
  used_at: Date | null;
}

export interface OrderChoiceTable {
  id: Generated<string>;
  order_id: string;
  kind: "moved" | "cannot_make" | "returned" | "shop_closed" | "not_ready" | "late";
  options: JsonColumn;
  shop_says: string | null;
  default_option: string;
  answer_by: Date;
  chosen: string | null;
  chosen_at: Date | null;
  created_at: Generated<Date>;
}

export interface OrderEventTable {
  id: GeneratedAlways<number>;
  order_id: string;
  kind:
    | "placed"
    | "scheduled"
    | "changed"
    | "moved"
    | "roasted"
    | "ready"
    | "hold_extended"
    | "handed_over"
    | "label_printed"
    | "label_cancelled"
    | "second_box"
    | "shipped"
    | "late"
    | "returned"
    | "reshipped"
    | "delivered"
    | "expired"
    | "cancelled"
    | "refunded"
    | "problem_reported"
    | "problem_decided"
    | "customer_notified"
    | "undone"
    | "shop_asked"
    | "shop_answered"
    | "batch_stopped"
    | "batch_choice"
    | "got_it"
    | "new_time"
    | "counter";
  occurred_at: Generated<Date>;
  actor_kind: "system" | "customer" | "roastery_member";
  actor_user_id: string | null;
  proof: "name" | "code" | "qr" | "count" | null;
  note: string | null;
}

export interface OrderItemTable {
  id: Generated<string>;
  order_id: string;
  product_variant_id: string;
  name_snapshot: string;
  unit_price_cents: number;
  quantity: number;
  roasted_on: PlainDate | null;
  grind: Generated<string>;
  roast_id: string | null;
  size_snapshot: Generated<string>;
  grams: number | null;
  made_of: ColumnType<Json | null, unknown, unknown>;
  instead_of_id: string | null;
  money_back_bags: Generated<number>;
  said_roasted_at: Date | null;
  left_out_bags: Generated<number>;
}

export interface OrderTransferTable {
  order_id: string;
  roastery_id: string;
  payout_id: string | null;
  amount_cents: number;
  card_fee_cents: number;
  released_at: Date | null;
  created_at: Generated<Date>;
}

export interface OrdersTable {
  id: Generated<string>;
  checkout_id: string;
  roastery_id: string;
  number: string;
  status: Generated<
    | "draft"
    | "placed"
    | "scheduled"
    | "roasted"
    | "ready"
    | "shipped"
    | "fulfilled"
    | "expired"
    | "cancelled"
    | "refunded"
  >;
  fulfillment: "pickup" | "shipping";
  roast_date: PlainDate | null;
  pickup_code: string | null;
  ship_to: ColumnType<Json | null, unknown, unknown>;
  shipping_address_hash: string | null;
  tracking_number: string | null;
  subtotal_cents: number;
  shipping_cents: Generated<number>;
  tax_cents: Generated<number>;
  discount_cents: Generated<number>;
  total_cents: number;
  acquisition: "platform" | "roastery";
  order_seq: "first" | "repeat";
  fee_bps: number;
  fee_cents: number;
  fee_snapshot: JsonColumn;
  points_earned: Generated<number>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  customer_id: string | null;
  user_id: string | null;
  part: Generated<number>;
  roast_id: string | null;
  pickup_name: string | null;
  ready_at: Date | null;
  hold_until: PlainDate | null;
  change_until: Date | null;
  fulfilled_at: Date | null;
  arrives_from: PlainDate | null;
  arrives_until: PlainDate | null;
  points_used: Generated<number>;
  points_cents: Generated<number>;
  is_test: Generated<boolean>;
  placed_at: Date | null;
  waits_for_address: Generated<boolean>;
  replaces_order_id: string | null;
  replaces_report_id: string | null;
  replaces_stop_id: string | null;
  new_bag_on: "roastery" | "platform" | null;
  tax_filed_by: Generated<"roastery" | "eightblocks">;
  tax_rate_bps: number | null;
  postage_is_taxed: Generated<boolean>;
  label_on: "roastery" | "platform" | null;
  leaves_on: PlainDate | null;
  city_rules: ColumnType<Json, unknown, unknown>;
  points_arrived_at: Date | null;
  is_gift: Generated<boolean>;
  ready_by: Date | null;
  name_for_counter: string | null;
  hides_name: Generated<boolean>;
  off_shelf_at: Date | null;
  off_shelf_by: string | null;
  is_sample: Generated<boolean>;
}

export interface OtherDayTable {
  roastery_id: string;
  day: PlainDate;
  is_closed: Generated<boolean>;
  opens: number | null;
  closes: number | null;
  note: string | null;
  set_by: string;
  set_at: Date;
}

export interface OurStaffTable {
  email: string;
  name: string;
  can: "everything" | "answer_customers";
  passkey_since: Date | null;
  passkey_of: string | null;
  added_by: string;
  added_at: Generated<Date>;
  removed_at: Date | null;
}

export interface OutboxTable {
  id: GeneratedAlways<number>;
  kind: string;
  payload: JsonColumn;
  available_at: Generated<Date>;
  delivered_at: Date | null;
  attempts: Generated<number>;
  last_error: string | null;
  created_at: Generated<Date>;
  trace: Generated<string | null>;
}

export interface OwnCustomerTable {
  id: Generated<string>;
  roastery_id: string;
  email: string;
  name: string | null;
  may_write: Generated<boolean>;
  created_at: Generated<Date>;
}

export interface OwnProblemTable {
  id: Generated<string>;
  roastery_id: string;
  place: "counter" | "website" | "wholesale";
  happened_on: PlainDate;
  kind: "wrong_grind" | "wrong_coffee" | "torn_bag" | "burnt_or_stale" | "late" | "other";
  product_id: string | null;
  roasted_on: PlainDate | null;
  solved_with: "new_bag" | "money_back" | "sorry";
  cost_cents: Generated<number>;
  note: string | null;
  added_by: string;
  created_at: Generated<Date>;
}

export interface OwnershipTransferTable {
  id: Generated<string>;
  roastery_id: string;
  from_user: string;
  to_email: string;
  token_hash: string;
  expires_at: Date;
  accepted_at: Date | null;
  cancelled_at: Date | null;
  created_at: Generated<Date>;
  confirmed_at: Date | null;
}

export interface PackedBagTable {
  order_item_id: string;
  bag: Generated<number>;
  roastery_id: string;
  packed_at: Date;
  packed_by: string;
}

export interface PageChangeTable {
  id: Generated<string>;
  listing_id: string;
  field: "name" | "address" | "phone";
  old_value: JsonColumn;
  new_value: JsonColumn;
  asked_by: string;
  already_live: Generated<boolean>;
  status: Generated<"waiting" | "approved" | "refused">;
  decided_at: Date | null;
  answer: string | null;
  created_at: Generated<Date>;
  decided_by: string | null;
}

export interface PayeeMemoryTable {
  roastery_id: string;
  paid_to: string;
  category: string;
}

export interface PayoutTable {
  id: Generated<string>;
  roastery_id: string;
  period_start: PlainDate;
  period_end: PlainDate;
  amount_cents: number;
  stripe_payout_id: string | null;
  status: Generated<"planned" | "sent" | "paid" | "failed">;
  failure_note: string | null;
  arrives_on: PlainDate | null;
  created_at: Generated<Date>;
  kind: Generated<"sales" | "sales_tax">;
  stripe_transfer_id: string | null;
  stripe_account_id: string | null;
  sent_at: Date | null;
  tries: Generated<number>;
}

export interface PickupWindowTable {
  id: Generated<string>;
  roastery_id: string;
  weekday: number;
  opens_local: string;
  closes_local: string;
}

export interface PlaceRateTable {
  roastery_id: string;
  place: "counter" | "website";
  card_rate_bps: number;
  card_fixed_cents: Generated<number>;
  box_cents: Generated<number>;
  free_postage_cents: Generated<number>;
  updated_at: Generated<Date>;
}

export interface PlanEventTable {
  id: Generated<string>;
  roastery_id: string;
  name: string;
  starts_on: PlainDate;
  ends_on: PlainDate | null;
  again: Generated<"once" | "every_week" | "every_month" | "every_year">;
  extra_bags: Generated<number>;
  product_id: string | null;
  added_by: string;
  created_at: Generated<Date>;
}

export interface PointsLedgerTable {
  id: Generated<string>;
  user_id: string;
  delta: number;
  reason: "earn" | "redeem" | "expire" | "adjust" | "take_back" | "give_back" | "invite" | "invited";
  order_id: string | null;
  created_at: Generated<Date>;
  note: string | null;
}

export interface PointsPolicyTable {
  id: Generated<string>;
  points_per_dollar_spent: Generated<number>;
  points_per_dollar_redeemed: Generated<number>;
  earn_on_zero_fee_orders: Generated<boolean>;
  earn_on_discounted_orders: Generated<boolean>;
  expiry_months: Generated<number>;
  effective_from: Generated<Date>;
  decided_by: string | null;
  decided_at: Generated<Date>;
  for_a_friend: number;
}

export interface PostageCorrectionTable {
  id: string;
  shipment_id: string;
  roastery_id: string;
  amount_cents: number;
  because: string;
  grams: number | null;
  length_in: number | null;
  width_in: number | null;
  height_in: number | null;
  created_at: Date;
}

export interface PostagePaymentTable {
  id: Generated<string>;
  order_id: string;
  because: "changed" | "ship_instead" | "send_again";
  ship_to: JsonColumn;
  amount_cents: number;
  stripe_payment_intent_id: string | null;
  status: Generated<"open" | "paid" | "failed">;
  created_at: Generated<Date>;
  paid_at: Date | null;
}

export interface PostalAreaTable {
  country: Generated<string>;
  postal_code: string;
  city: string;
  region: string;
  lat: number;
  lng: number;
  neighborhood_id: string | null;
}

export interface PostingTable {
  id: Generated<string>;
  journal_entry_id: string;
  account_id: string;
  amount_cents: number;
  payout_id: string | null;
}

export interface PreparedShopTable {
  roastery_id: string;
  prepared_by: string;
  visited_on: PlainDate;
  sent_to: string | null;
  message: string | null;
  sent_at: Date | null;
  opened_at: Date | null;
  checked: ColumnType<Json, unknown, unknown>;
  finished_at: Date | null;
  created_at: Generated<Date>;
  listing_id: string;
  person_name: string | null;
  sends: Generated<number>;
}

export interface PriceChangeTable {
  id: GeneratedAlways<number>;
  product_variant_id: string;
  roastery_id: string;
  old_cents: number;
  new_cents: number;
  changed_by: string | null;
  changed_at: Generated<Date>;
}

export interface ProblemReportTable {
  id: Generated<string>;
  order_id: string;
  reported_by: string | null;
  reason:
    | "late"
    | "not_here"
    | "damaged_box"
    | "came_back_address"
    | "came_back_carrier"
    | "shop_closed"
    | "not_ready"
    | "not_found"
    | "given_to_someone_else"
    | "wrong_coffee"
    | "wrong_grind"
    | "missing_bag"
    | "too_little"
    | "torn_bag"
    | "old_date"
    | "burnt_or_stale"
    | "bad_smell_or_mold"
    | "foreign_object"
    | "not_my_taste"
    | "felt_ill"
    | "charged_twice"
    | "refund_missing"
    | "discount_missing";
  bags: Generated<number>;
  note: string | null;
  photo_keys: Generated<string[]>;
  wants: "new_bag" | "refund" | "ship_again" | "more_days" | "answer";
  amount_cents: number;
  status: Generated<
    | "tip_given"
    | "waits_for_photo"
    | "waits_for_customer"
    | "waits_for_shop"
    | "calling"
    | "open"
    | "approved"
    | "declined"
    | "second_look"
    | "closed"
  >;
  decided_by: string | null;
  decided_at: Date | null;
  answer: string | null;
  cost_on: "roastery" | "platform" | "carrier" | "customer" | "nobody" | null;
  roastery_disagrees_note: string | null;
  roastery_disagreed_at: Date | null;
  created_at: Generated<Date>;
  order_item_id: string | null;
  product_id: string | null;
  roasted_on: PlainDate | null;
  answers: ColumnType<Json, unknown, unknown>;
  call_phone: string | null;
  first_answer_at: Date | null;
  roastery_agreed_at: Date | null;
  roastery_photo_keys: Generated<string[]>;
  second_look_at: Date | null;
  second_note: string | null;
  second_photo_keys: Generated<string[]>;
  closed_because: "turned_up" | "no_answer" | "nothing_wrong" | "unfinished" | null;
  shop_settled_at: Date | null;
  shop_was_right: boolean | null;
  shop_settled_text: string | null;
  shop_settled_by: string | null;
  shop_settled_cents: number | null;
}

export interface ProductTable {
  id: Generated<string>;
  roastery_id: string;
  slug: string;
  name: string;
  kind: Generated<"coffee" | "set">;
  status: Generated<"draft" | "published" | "archived">;
  description: string | null;
  origin: string | null;
  process: string | null;
  variety: string | null;
  tasting_notes: Generated<string[]>;
  roast_level: "light" | "medium" | "dark" | null;
  import_source:
    | "shopify_feed"
    | "shopify"
    | "square"
    | "squarespace"
    | "wix"
    | "woocommerce"
    | "csv"
    | "label_photo"
    | null;
  import_ref: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  flavor_family: "fruity_bright" | "chocolate_nutty" | "bold_dark" | null;
  producer: string | null;
  grown_at: string | null;
  sale_state: Generated<"on_sale" | "sold_out" | "season_over">;
  sort_order: Generated<number>;
  is_decaf: Generated<boolean>;
  is_organic: Generated<boolean>;
  organic_paper_id: string | null;
  is_flavored: Generated<boolean>;
  ingredients: string | null;
  allergens: string | null;
  harvest: string | null;
  best_from_day: number | null;
  best_until_day: number | null;
  max_bags_per_roast: number | null;
  on_sale_from: PlainDate | null;
  on_sale_until: PlainDate | null;
  last_changed_by: string | null;
  published_at: Date | null;
  color:
    | "raspberry"
    | "currant"
    | "plum"
    | "rust"
    | "peach"
    | "blossom"
    | "mango"
    | "honey"
    | "straw"
    | "lemon"
    | "lime"
    | "sage"
    | "caramel"
    | "hazelnut"
    | "cinnamon"
    | "cocoa"
    | "chocolate"
    | "smoke"
    | null;
}

export interface ProductPhotoTable {
  id: Generated<string>;
  product_id: string;
  file_key: string;
  alt: string;
  sort_order: Generated<number>;
  source: Generated<"roastery" | "our_visit" | "import">;
  status: Generated<"ready" | "turned_away">;
  turned_away_reason: "text_in_picture" | "not_yours" | "too_small" | "not_coffee" | null;
  cut_key: string | null;
  cut_tried: Generated<boolean>;
}

export interface ProductRoastDayTable {
  product_id: string;
  roast_schedule_id: string;
}

export interface ProductSetItemTable {
  set_id: string;
  product_id: string;
  grams: number;
  sort_order: Generated<number>;
}

export interface ProductVariantTable {
  id: Generated<string>;
  product_id: string;
  size_label: string;
  grams: number | null;
  price_cents: number;
  available: Generated<boolean>;
  ready_quantity: Generated<number>;
  ready_roasted_on: PlainDate | null;
  grinds: Generated<string[]>;
  sort_order: Generated<number>;
}

export interface PromoRedemptionTable {
  id: Generated<string>;
  promo_rule_id: string;
  order_id: string;
  roastery_id: string;
  user_id: string | null;
  email: string | null;
  card_fingerprint: string | null;
  shipping_address_hash: string | null;
  amount_cents: number;
  created_at: Generated<Date>;
  given_back_at: Date | null;
}

export interface PromoRuleTable {
  id: Generated<string>;
  code: string;
  kind: "first_order_at_roastery";
  amount_cents: number | null;
  percent_bps: number | null;
  requires_platform_first_order: Generated<boolean>;
  cap_to_platform_fee: Generated<boolean>;
  roastery_id: string | null;
  active: Generated<boolean>;
  starts_at: Generated<Date>;
  ends_at: Date | null;
  market_id: string | null;
  added_by: string | null;
}

export interface ReceiptTable {
  id: Generated<string>;
  roastery_id: string;
  file_key: string;
  came_by: "photo" | "email" | "upload";
  from_whom: string | null;
  was_read: ColumnType<Json, unknown, unknown>;
  status: Generated<"waiting" | "used" | "not_a_cost">;
  keep_until: PlainDate;
  created_at: Generated<Date>;
}

export interface RefundTable {
  id: Generated<string>;
  order_id: string;
  problem_report_id: string | null;
  amount_cents: number;
  reason:
    | "cancelled"
    | "cannot_make"
    | "moved"
    | "problem"
    | "taste"
    | "not_arrived"
    | "goodwill"
    | "batch_stopped"
    | "charged_twice"
    | "discount"
    | "became_pickup"
    | "gift_unanswered"
    | "dispute";
  stripe_refund_id: string | null;
  status: Generated<"waiting" | "sent" | "arrived" | "failed" | "by_their_bank">;
  statement_by: PlainDate;
  created_by: string;
  created_at: Generated<Date>;
  undoes_sale: boolean;
  coffee_cents: number;
  ours_cents: Generated<number>;
  tax_cents: Generated<number>;
  shipping_cents: Generated<number>;
  postage_on_shop_cents: Generated<number>;
  postage_payment_id: string | null;
  fee_back_cents: Generated<number>;
  card_fee_back_cents: Generated<number>;
  look: Generated<number>;
  came_back_at: Date | null;
  other_way_at: Date | null;
  other_way_by: string | null;
  other_way_how: string | null;
  new_bag_id: string | null;
}

export interface RegularCostTable {
  id: Generated<string>;
  roastery_id: string;
  name: string;
  category:
    | "green"
    | "bags_labels"
    | "rent"
    | "wages"
    | "power_gas"
    | "repairs"
    | "software"
    | "phone_internet"
    | "cleaning"
    | "accountant"
    | "insurance"
    | "license"
    | "postage"
    | "equipment"
    | "marketing"
    | "other"
    | "loan_interest"
    | "loan_payback"
    | "owner_pay"
    | "sales_tax"
    | "income_tax";
  amount_cents: number;
  every: "week" | "month" | "quarter" | "year";
  next_on: PlainDate;
  starts_on: PlainDate | null;
  ended_on: PlainDate | null;
  created_at: Generated<Date>;
}

export interface RegularMessageTable {
  id: Generated<string>;
  roastery_id: string;
  own_customer_id: string | null;
  user_id: string | null;
  email_hash: string;
  body: string;
  with_usual_order: Generated<boolean>;
  sent_by: string;
  sent_at: Generated<Date>;
}

export interface ReviewStepTable {
  id: Generated<string>;
  roastery_id: string;
  week_start: PlainDate;
  kind:
    | "order_green"
    | "sales_tax"
    | "income_tax"
    | "tax_rate"
    | "license"
    | "page_date"
    | "cash_tight"
    | "renewal"
    | "season"
    | "batch_loss"
    | "problem_pattern"
    | "quiet_regulars"
    | "raise_price"
    | "menu_order"
    | "two_pound"
    | "coffee_set"
    | "bill_jumped"
    | "make_it_exact";
  about: Generated<string>;
  due_on: PlainDate | null;
  detail: JsonColumn;
  worth_cents: number | null;
  answer: "done" | "not_now" | "gone" | null;
  answered_at: Date | null;
  show_again_on: PlainDate | null;
}

export interface RoastTable {
  id: Generated<string>;
  roastery_id: string;
  roast_on: PlainDate;
  cutoff_at: Date;
  pickup_from: Date;
  max_bags: number | null;
  status: Generated<"open" | "closed" | "roasted" | "cancelled">;
  moved_from: PlainDate | null;
  roasted_at: Date | null;
  roasted_by: string | null;
  created_at: Generated<Date>;
  roast_schedule_id: string | null;
  boxes_leave_at: Date | null;
  is_extra: Generated<boolean>;
  move_reason: "repair" | "illness" | "green_late" | "other" | null;
  move_note: string | null;
  off_because: "called_off" | "moved" | "not_planned" | null;
  ask_again_at: Date | null;
  pickup_was: Date | null;
}

export interface RoastBatchTable {
  id: Generated<string>;
  roastery_id: string;
  product_id: string;
  roast_id: string | null;
  batch_number: Generated<number>;
  roasted_at: Date;
  green_lb: number;
  roasted_lb: number;
  comes_from: Generated<"typed" | "file">;
  external_id: string | null;
  note: string | null;
  weighed_by: string;
  created_at: Generated<Date>;
  because: "darker" | "scale" | "got_away" | null;
  got_away: Generated<boolean>;
  was_green_lb: number | null;
  was_roasted_lb: number | null;
  corrected_at: Date | null;
  corrected_by: string | null;
}

export interface RoastBeganTable {
  roast_id: string;
  coffee_id: string;
  roastery_id: string;
  grams: number;
  began_at: Date;
}

export interface RoastExtraLineTable {
  id: Generated<string>;
  roast_id: string;
  product_id: string;
  grams: number;
  note: string | null;
  added_by: string;
  created_at: Generated<Date>;
  place: Generated<"website" | "wholesale" | "shelf">;
  roasted_on: PlainDate | null;
  said_roasted_at: Date | null;
}

export interface RoastOrderTable {
  roastery_id: string;
  product_id: string;
  place: number;
}

export interface RoastProductTable {
  roast_id: string;
  product_id: string;
}

export interface RoastScheduleTable {
  id: Generated<string>;
  roastery_id: string;
  weekday: number;
  cutoff_local: string;
  cutoff_days_before: Generated<number>;
  pickup_days_after: Generated<number>;
  pickup_from_local: Generated<string>;
  max_bags: number | null;
  every_weeks: Generated<number>;
  first_on: PlainDate | null;
  boxes_leave_days_after: Generated<number>;
  boxes_leave_local: string | null;
}

export interface RoastWithoutTable {
  roast_id: string;
  product_id: string;
  set_by: string;
  set_at: Date;
}

export interface RoastedCountTable {
  id: Generated<string>;
  roastery_id: string;
  product_variant_id: string;
  counted_on: PlainDate;
  bags: number;
  counted_by: string;
}

export interface RoasterMachineTable {
  roastery_id: string;
  name: string | null;
  largest_batch_lb: number;
  smallest_batch_lb: number;
  batches_an_hour: Generated<number>;
  batches_a_day: Generated<number>;
  updated_at: Generated<Date>;
}

export interface RoasteryTable {
  id: Generated<string>;
  slug: string;
  name: string;
  status: Generated<"page_only" | "onboarding" | "active" | "paused" | "offboarded">;
  stripe_account_id: string | null;
  payouts_enabled: Generated<boolean>;
  pickup_enabled: Generated<boolean>;
  ships: Generated<boolean>;
  free_shipping_threshold_cents: number | null;
  timezone: string;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  market_id: string;
  pickup_proof: Generated<"name" | "code">;
  story: string | null;
  pickup_note: string | null;
  legal_name: string | null;
  legal_address: string | null;
  pause_reason: string | null;
  paused_at: Date | null;
  paused_until: PlainDate | null;
  accepts_orders: Generated<boolean>;
  claimed_at: Date | null;
  claimed_by: string | null;
  tax_account: string | null;
  held_because:
    | "license_ran_out"
    | "agreement_missing"
    | "details_unconfirmed"
    | "bank_missing"
    | "us"
    | null;
  takes_orders: GeneratedAlways<boolean>;
  link_name: string | null;
  pause_reminded_at: Date | null;
  bank_last4: string | null;
  held_note: string | null;
  held_by: string | null;
  held_at: Date | null;
  left_at: Date | null;
  owner_since: Date | null;
  rings_here: Generated<boolean>;
  roasts_late: Generated<boolean>;
  mail_comes_at: number | null;
  printed_last: "stickers" | "labels" | null;
  printed_last_at: Date | null;
  sticker_with_address: boolean | null;
  shelf_counted_at: Date | null;
  shelf_counted_by: string | null;
  sample_day: PlainDate | null;
  pause_changed_at: Date | null;
}

export interface RoasteryAgreementTable {
  id: Generated<string>;
  roastery_id: string;
  version: string;
  signed_by: string;
  signed_name: string;
  signed_title: string;
  signed_at: Generated<Date>;
  fee_plan_id: string;
  fee_plan_months: number | null;
}

export interface RoasteryAlertTable {
  roastery_id: string;
  user_id: string;
  topic:
    | "new_order_each"
    | "new_orders_daily"
    | "browser_sound"
    | "pickup_waiting"
    | "problem"
    | "monday_review"
    | "order_green"
    | "bank_low"
    | "batch_loss"
    | "tax_date"
    | "regular_quiet"
    | "green_price"
    | "season_dates"
    | "here"
    | "sold"
    | "question"
    | "forgotten"
    | "next_roast"
    | "new_order"
    | "happened"
    | "week"
    | "money"
    | "payout";
  enabled: boolean;
  updated_at: Generated<Date>;
}

export interface RoasteryFeeAssignmentTable {
  id: Generated<string>;
  roastery_id: string;
  fee_plan_id: string;
  starts_at: Date;
  ends_at: Date | null;
  told_at: Date | null;
  set_by: string | null;
}

export interface RoasteryFollowTable {
  customer_id: string;
  roastery_id: string;
  roast_days: Generated<boolean>;
  new_coffee: Generated<boolean>;
  created_at: Generated<Date>;
}

export interface RoasteryLicenseTable {
  id: Generated<string>;
  roastery_id: string;
  kind: "retail_food" | "wholesale_food" | "renewal_receipt" | "organic";
  number: string;
  file_key: string;
  valid_until: PlainDate | null;
  status: Generated<"pending" | "approved" | "rejected">;
  decided_note: string | null;
  decided_at: Date | null;
  created_at: Generated<Date>;
}

export interface RoasteryMemberTable {
  roastery_id: string;
  user_id: string;
  role: "owner" | "manager" | "staff" | "accountant" | "device";
  created_at: Generated<Date>;
  sees_review: Generated<boolean>;
  answers_customers: Generated<boolean>;
}

export interface RoasteryNoticeTable {
  roastery_id: string;
  given_by: string;
  given_at: Generated<Date>;
  last_order_on: PlainDate;
  remove_listing: Generated<boolean>;
  feedback: string | null;
  withdrawn_at: Date | null;
  send_files: Generated<boolean>;
  by_us: Generated<boolean>;
  because: string | null;
}

export interface SalesTaxRateTable {
  id: Generated<string>;
  region: string;
  town: string;
  kind: "groceries" | "general";
  rate_bps: number;
  valid_from: PlainDate;
  source_url: string;
  checked_on: PlainDate;
  note: string | null;
}

export interface SalesTaxRuleTable {
  id: Generated<string>;
  region: string;
  valid_from: PlainDate;
  due_day: number;
  monthly_above_cents: number;
  quarterly_above_cents: number;
  on_time_discount_bps: Generated<number>;
  on_time_cap_cents: Generated<number>;
  marketplace_from_cents: number;
  source_url: string;
  checked_on: PlainDate;
  form_name: Generated<string>;
  site_name: Generated<string>;
  site_url: Generated<string>;
  resale_form: Generated<string>;
  form_lines: ColumnType<Json, unknown, unknown>;
}

export interface SalesTotalTable {
  id: Generated<string>;
  roastery_id: string;
  place: "counter" | "website" | "wholesale" | "other";
  what: Generated<"coffee" | "drinks_and_food" | "goods">;
  starts_on: PlainDate;
  ends_on: PlainDate;
  amount_cents: number;
  bags: number | null;
  typed_by: string;
  updated_at: Generated<Date>;
}

export interface SavedAddressTable {
  id: Generated<string>;
  user_id: string;
  label: string | null;
  recipient: string;
  street: string;
  unit: string | null;
  city: string;
  region: string;
  postal_code: string;
  note: string | null;
  checked: Generated<"ok" | "unit_missing" | "overruled" | "unknown">;
  is_default: Generated<boolean>;
  created_at: Generated<Date>;
}

export interface SavedAnswerTable {
  id: Generated<string>;
  about: string;
  body: string;
  times_used: Generated<number>;
  updated_at: Generated<Date>;
}

export interface SetupQuietTable {
  roastery_id: string;
  seen: string;
  since: PlainDate;
  letters: Generated<number>;
  last_letter_on: PlainDate | null;
}

export interface ShelfBagTable {
  id: Generated<string>;
  user_id: string;
  order_item_id: string | null;
  product_id: string | null;
  coffee_name: string;
  roaster_name: string;
  roasted_on: PlainDate;
  grams: number;
  cups_left: number;
  state: Generated<"open" | "frozen" | "finished" | "given_away" | "taken_off">;
  would_buy_again: boolean | null;
  note: string | null;
  finished_at: Date | null;
  created_at: Generated<Date>;
  counted_on: PlainDate;
  frozen_on: PlainDate | null;
  frozen_days: Generated<number>;
}

export interface ShipmentTable {
  id: Generated<string>;
  order_id: string;
  carrier: Generated<string>;
  service: string;
  label_ref: string | null;
  tracking_number: string | null;
  grams: number | null;
  postage_cents: number;
  postage_paid_by: "customer" | "roastery" | "platform";
  status: Generated<
    "buying" | "label" | "in_transit" | "late" | "delivered" | "returning" | "returned" | "cancelled"
  >;
  expected_on: PlainDate | null;
  first_scan_at: Date | null;
  delivered_at: Date | null;
  return_reason: string | null;
  created_at: Generated<Date>;
  label_url: string | null;
  last_news: string | null;
  last_news_at: Date | null;
  settled_at: Date | null;
  length_in: number | null;
  width_in: number | null;
  height_in: number | null;
  heard_at: Date | null;
  used_anyway_at: Date | null;
}

export interface ShippingEstimateTable {
  roastery_id: string;
  up_to_grams: number;
  price_cents: number;
  days_min: number;
  days_max: number;
  looked_up_on: PlainDate;
}

export interface ShopBoxTable {
  roastery_id: string;
  up_to_grams: number;
  length_in: number;
  width_in: number;
  height_in: number;
  typed_by: string | null;
  typed_at: Date;
}

export interface ShopDeviceTable {
  id: Generated<string>;
  roastery_id: string | null;
  user_id: string | null;
  kind: "tablet" | "phone";
  platform: "ios" | "android";
  model: string;
  code: string | null;
  code_until: Date | null;
  secret_hash: string;
  asked_at: Date;
  added_by: string | null;
  added_at: Date | null;
  signed_out_at: Date | null;
  signed_out_by: string | null;
  place: "counter" | "roaster" | "packing" | "all" | null;
  number: Generated<number>;
  when_here: "until_tap" | "once" | "show" | "nothing" | null;
  when_sold: Generated<"once" | "show" | "nothing">;
  prints_sold: Generated<boolean>;
  stays_on: Generated<boolean>;
  quiet_until: Date | null;
  seen_at: Date | null;
  battery: number | null;
  is_charging: boolean | null;
  version: string | null;
  can_ring: boolean | null;
  sound_goes_to: string | null;
  is_behind: Generated<boolean>;
  told_silent_on: PlainDate | null;
  ring_asked_at: Date | null;
  acts_for: string | null;
  acts_until: Date | null;
}

export interface ShopNoteTable {
  id: Generated<string>;
  roastery_id: string;
  key: string;
  kind: string;
  message: string;
  about: ColumnType<Json, unknown, unknown>;
  audience: "counter" | "leads" | "owner" | "everybody" | "one";
  user_id: string | null;
  title: string;
  body: Generated<string>;
  opens: string;
  created_at: Date;
  ended_at: Date | null;
}

export interface ShopQuestionTable {
  id: Generated<string>;
  problem_report_id: string;
  roastery_id: string;
  asked_at: Generated<Date>;
  answer_by: Date;
  answer: "mixed_up" | "still_here" | "was_here" | "no_answer" | null;
  note: string | null;
  answered_by: string | null;
  answered_at: Date | null;
}

export interface ShopStandingTable {
  roastery_id: string;
  standing: "too_new" | "good" | "warned" | "behind" | "hidden";
  since: PlainDate;
  stands: Generated<"with_others" | "behind" | "hidden">;
  counted_on: PlainDate;
}

export interface StaffInviteTable {
  id: Generated<string>;
  roastery_id: string;
  email: string;
  role: "owner" | "manager" | "staff" | "accountant";
  token_hash: string;
  invited_by: string;
  expires_at: Date;
  accepted_at: Date | null;
  created_at: Generated<Date>;
  taken_back_at: Date | null;
}

export interface StoreChangeTable {
  id: Generated<string>;
  roastery_id: string;
  product_id: string | null;
  import_ref: string;
  kind: "price" | "sold_out" | "back" | "new_coffee" | "gone";
  here: ColumnType<Json | null, unknown, unknown>;
  there: JsonColumn;
  status: Generated<"waiting" | "taken" | "not_now" | "outdated">;
  decided_by: string | null;
  decided_at: Date | null;
  found_at: Generated<Date>;
}

export interface StoreLinkTable {
  roastery_id: string;
  kind: Generated<"shopify_feed">;
  url: string;
  looks_every_night: Generated<boolean>;
  take_price_up_to_cents: number | null;
  last_looked_at: Date | null;
  last_error: string | null;
  created_at: Generated<Date>;
  silent_nights: Generated<number>;
}

export interface StripeCustomerTable {
  user_id: string;
  stripe_customer_id: string;
  created_at: Generated<Date>;
}

export interface StripeDayTable {
  day: PlainDate;
  lines: number;
  fees_cents: number;
  to_bank_cents: number;
  differences: ColumnType<Json, unknown, unknown>;
  checked_at: Date;
  settled_at: Date | null;
  settled_by: string | null;
  note: string | null;
}

export interface SubscriptionTable {
  id: Generated<string>;
  user_id: string;
  roastery_id: string;
  product_variant_id: string;
  quantity: number;
  grind: Generated<string>;
  every_weeks: number;
  fulfillment: "pickup" | "shipping";
  address_id: string | null;
  payment_method_ref: string;
  status: Generated<"active" | "paused" | "stopped">;
  paused_until: PlainDate | null;
  agreed_terms: JsonColumn;
  agreed_at: Generated<Date>;
  stopped_at: Date | null;
  name: string;
  card_brand: string;
  card_last4: string;
  anchor_on: PlainDate;
  unit_cents: number;
  shipping_cents: Generated<number>;
  next_unit_cents: number | null;
  next_shipping_cents: number | null;
  next_after: PlainDate | null;
  paused_because: "customer" | "card" | "coffee_gone" | "way" | "grind" | "address" | null;
  stopped_because: "customer" | "us" | "shop_left" | "coffee_gone" | null;
}

export interface SubscriptionTurnTable {
  id: Generated<string>;
  subscription_id: string;
  roast_on: PlainDate | null;
  charge_at: Date | null;
  status: Generated<"planned" | "set_aside" | "card_failed" | "charged" | "skipped">;
  told_at: Date | null;
  order_id: string | null;
  planned_on: PlainDate;
  roast_id: string | null;
  tell_at: Date | null;
  checkout_id: string | null;
  round: Generated<number>;
  because:
    | "customer"
    | "card"
    | "sold_out"
    | "no_roast"
    | "roast_full"
    | "shop_away"
    | "too_late"
    | "paused"
    | "stopped"
    | null;
}

export interface SupplierTable {
  id: Generated<string>;
  roastery_id: string;
  name: string;
  contact: string | null;
  email: string | null;
  lead_days: Generated<number>;
  pay_when: Generated<"on_order" | "on_arrival" | "net_15" | "net_30">;
  created_at: Generated<Date>;
}

export interface SupportAccessTable {
  id: Generated<string>;
  roastery_id: string;
  granted_by: string;
  granted_at: Generated<Date>;
  until_at: Date;
  revoked_at: Date | null;
}

export interface SupportMessageTable {
  id: GeneratedAlways<number>;
  thread_id: string;
  author: "customer" | "us" | "roastery";
  author_id: string | null;
  body: string;
  created_at: Generated<Date>;
}

export interface SupportThreadTable {
  id: Generated<string>;
  user_id: string | null;
  email: string | null;
  order_id: string | null;
  roastery_id: string | null;
  about: string;
  status: Generated<"open" | "answered" | "closed">;
  created_at: Generated<Date>;
  problem_report_id: string | null;
  solved_at: Date | null;
  was_all_right: boolean | null;
  last_line_at: Generated<Date>;
}

export interface SwitchTable {
  key: string;
  enabled: boolean;
  value: string | null;
  changed_by: Generated<string>;
  changed_at: Generated<Date>;
}

export interface TasteAnswerTable {
  order_item_id: string;
  roastery_id: string;
  product_id: string;
  user_id: string | null;
  again: boolean;
  because: "too_sour" | "too_bitter" | "too_dark" | "too_light" | "tasted_old" | null;
  answered_at: Generated<Date>;
  note: string | null;
}

export interface TasteProfileTable {
  user_id: string;
  flavor_family: "fruity_bright" | "chocolate_nutty" | "bold_dark" | null;
  brew_method: "pour_over" | "espresso" | "french_press" | "cold_brew" | null;
  bag_lasts_days: number | null;
  updated_at: Generated<Date>;
}

export interface TaxAsideTable {
  id: Generated<string>;
  roastery_id: string;
  kind: "put_aside" | "paid";
  on_date: PlainDate;
  amount_cents: number;
  for_due_date: PlainDate | null;
  added_by: string;
  created_at: Generated<Date>;
}

export interface TaxFilingTable {
  id: Generated<string>;
  roastery_id: string;
  period_start: PlainDate;
  period_end: PlainDate;
  due_on: PlainDate;
  sheet: JsonColumn;
  filed_on: PlainDate | null;
  paid_cents: number | null;
  confirmation: string | null;
}

export interface TaxFormRuleTable {
  region: string;
  from_year: number;
  above_cents: number;
  payments: number;
  source: string;
  checked_on: PlainDate;
}

export interface TaxYearTable {
  roastery_id: string;
  year: number;
  miles: number | null;
  home_office_sqft: number | null;
  sent_at: Date | null;
}

export interface TermsChangeTable {
  starts_on: PlainDate;
  id: Generated<string>;
  changes: string[];
  told_at: Date;
  added_by: string;
}

export interface TimelineNoteTable {
  id: Generated<string>;
  roastery_id: string;
  on_date: PlainDate;
  about: "weather" | "price" | "event" | "holiday" | "broken" | "other";
  body: string;
  every_year: Generated<boolean>;
  added_by: string;
  created_at: Generated<Date>;
}

export interface ToldTable {
  who: string;
  about: string;
  roastery_id: string | null;
  told_on: PlainDate;
}

export interface TroubleTable {
  id: GeneratedAlways<number>;
  what: string;
  at: Generated<Date>;
}

export interface UploadTable {
  id: Generated<string>;
  key: string;
  kind: "problem" | "evidence" | "coffee" | "shop" | "license" | "receipt" | "certificate";
  sent_by: string;
  roastery_id: string | null;
  created_at: Generated<Date>;
  used_at: Date | null;
}

export interface WaitlistTable {
  id: Generated<string>;
  kind:
    | "listing_opens"
    | "product_back"
    | "roastery_back"
    | "area_opens"
    | "region_ships"
    | "search_match"
    | "home_roaster";
  listing_id: string | null;
  product_id: string | null;
  roastery_id: string | null;
  query: string | null;
  email: string;
  created_at: Generated<Date>;
  notified_at: Date | null;
  market_id: string | null;
}

export interface WalletCardTable {
  id: Generated<string>;
  order_id: string;
  wallet: "apple" | "google";
  said: string | null;
  changed_at: Date;
  turns_at: Date | null;
  ended_at: Date | null;
  created_at: Date;
}

export interface WalletPhoneTable {
  card_id: string;
  device: string;
  address: string;
  created_at: Date;
}

export interface WebLinkTable {
  token_hash: string;
  user_id: string;
  session_id: string;
  path: string;
  ends_at: Date | null;
  until: Date;
  used_at: Date | null;
}

export interface WeeklyReviewTable {
  roastery_id: string;
  week_start: PlainDate;
  edition: Generated<number>;
  numbers: JsonColumn;
  missing: Generated<string[]>;
  prepared_at: Generated<Date>;
  opened_at: Date | null;
  finished_at: Date | null;
}

export interface WholesaleAccountTable {
  id: Generated<string>;
  roastery_id: string;
  company_id: string;
  status: "asked" | "open" | "declined" | "closed";
  brought_by: "roastery" | "eightblocks";
  pays: "here" | "month" | "delivery";
  pay_days: number | null;
  first_bps: number;
  later_bps: number;
  first_until: PlainDate | null;
  certificate_from: PlainDate | null;
  certificate_key: string | null;
  note: string | null;
  asked_words: string | null;
  asked_at: Date;
  opened_at: Date | null;
  ended_at: Date | null;
  told_end_of: PlainDate | null;
}

export interface WholesaleBillTable {
  id: Generated<string>;
  number: Generated<string>;
  company_id: string;
  roastery_id: string | null;
  month: string | null;
  status: "open" | "due" | "on_its_way" | "paid" | "void";
  issued_on: PlainDate | null;
  due_on: PlainDate;
  payment_id: string | null;
  payment_try: Generated<number>;
  on_its_way_at: Date | null;
  paid_at: Date | null;
  paid_with: "card" | "bank" | "outside" | null;
  reminded_at: Date | null;
  reminders: Generated<number>;
  created_at: Date;
  paying_since: Date | null;
}

export interface WholesaleBillPartTable {
  bill_id: string;
  roastery_id: string;
  coffee_cents: number;
  tax_cents: number;
  our_tax_cents: number;
  fee_cents: number;
  card_fee_cents: number;
}

export interface WholesaleCoffeeTable {
  id: Generated<string>;
  roastery_id: string;
  product_id: string | null;
  name: string;
  price_cents: number | null;
  only_account_id: string | null;
  sort_order: Generated<number>;
  created_at: Date;
  removed_at: Date | null;
  roast_place: number | null;
}

export interface WholesaleCreditTable {
  id: Generated<string>;
  order_id: string;
  roastery_id: string;
  company_id: string;
  coffee_cents: number;
  tax_cents: number;
  fee_cents: Generated<number>;
  because: string;
  bill_id: string | null;
  given_by: string;
  given_at: Date;
}

export interface WholesaleCustomerTable {
  id: Generated<string>;
  roastery_id: string;
  name: string;
  email: string | null;
  sells_it_on: Generated<boolean>;
  resale_certificate: Generated<"missing" | "asked" | "have">;
  certificate_from: PlainDate | null;
  certificate_key: string | null;
  created_at: Generated<Date>;
}

export interface WholesaleOrderTable {
  id: Generated<string>;
  number: Generated<string>;
  account_id: string;
  roastery_id: string;
  company_id: string;
  kind: "order" | "regular" | "event" | "sample";
  status: "asked" | "placed" | "out" | "cancelled" | "declined";
  regular_id: string | null;
  planned_on: PlainDate | null;
  roast_id: string | null;
  roast_on: PlainDate | null;
  open_until: Date | null;
  gets_there: "delivery" | "shipping" | "pickup";
  goes_out_on: PlainDate | null;
  grind: string;
  ship_to: JsonColumn;
  event_on: PlainDate | null;
  people: number | null;
  words: string | null;
  coffee_cents: number;
  tax_bps: number;
  tax_cents: number;
  tax_filed_by: "roastery" | "eightblocks";
  fee_bps: number;
  fee_cents: Generated<number>;
  placed_by: string | null;
  placed_at: Date | null;
  told_at: Date | null;
  out_at: Date | null;
  tracking: string | null;
  ended_at: Date | null;
  ended_by: "company" | "roastery" | "clock" | null;
  because: string | null;
  bill_id: string | null;
  created_at: Date;
  asked_out_at: Date | null;
  taken_out: ColumnType<Json, unknown, unknown>;
}

export interface WholesaleOrderLineTable {
  id: GeneratedAlways<number>;
  order_id: string;
  coffee_id: string;
  product_id: string | null;
  name: string;
  bags: number;
  grams: number;
  price_cents: number;
  roasted_on: PlainDate | null;
  said_roasted_at: Date | null;
  made_in: string | null;
  stop_id: string | null;
}

export interface WholesaleOwnPriceTable {
  account_id: string;
  coffee_id: string;
  roastery_id: string;
  price_cents: number;
}

export interface WholesaleRegularTable {
  id: Generated<string>;
  account_id: string;
  roastery_id: string;
  company_id: string;
  every_weeks: number;
  anchor_on: PlainDate;
  status: Generated<"active" | "paused" | "stopped">;
  paused_until: PlainDate | null;
  created_at: Date;
  stopped_at: Date | null;
}

export interface WholesaleRegularLineTable {
  regular_id: string;
  coffee_id: string;
  bags: number;
}

export interface WholesaleShopTable {
  roastery_id: string;
  takes_new: boolean;
  delivers_miles: number | null;
  ships: boolean;
  pickup: boolean;
  samples: boolean;
  how_to_pay: string | null;
  first_bps: number;
  later_bps: number;
  first_months: number;
  agreed_by: string;
  agreed_at: Date;
  updated_at: Date;
}

export interface WholesaleTaxedTable {
  wholesale_customer_id: string;
  roastery_id: string;
  period_start: PlainDate;
  amount_cents: number;
  typed_by: string;
}

export interface DB {
  access_request: AccessRequestTable;
  account: AccountTable;
  account_deletion: AccountDeletionTable;
  account_stop: AccountStopTable;
  agreement_version: AgreementVersionTable;
  announcement: AnnouncementTable;
  arrival: ArrivalTable;
  arrival_day: ArrivalDayTable;
  arrival_order: ArrivalOrderTable;
  audit_log: AuditLogTable;
  auth_account: AuthAccountTable;
  auth_passkey: AuthPasskeyTable;
  auth_rate_limit: AuthRateLimitTable;
  auth_session: AuthSessionTable;
  auth_user: AuthUserTable;
  auth_verification: AuthVerificationTable;
  bag_cost: BagCostTable;
  bank_balance: BankBalanceTable;
  bank_dispute: BankDisputeTable;
  bank_line: BankLineTable;
  batch_in_work: BatchInWorkTable;
  batch_stop: BatchStopTable;
  batch_stop_order: BatchStopOrderTable;
  batch_stop_step: BatchStopStepTable;
  brew_log: BrewLogTable;
  brew_recipe: BrewRecipeTable;
  browser_page: BrowserPageTable;
  business_file: BusinessFileTable;
  cafe_batch: CafeBatchTable;
  calendar_feed: CalendarFeedTable;
  call_count: CallCountTable;
  carrier_claim: CarrierClaimTable;
  carrier_holiday: CarrierHolidayTable;
  carrier_pickup: CarrierPickupTable;
  checkout: CheckoutTable;
  closure: ClosureTable;
  coffee_loss: CoffeeLossTable;
  coffee_made_of: CoffeeMadeOfTable;
  coffee_not_sold: CoffeeNotSoldTable;
  company: CompanyTable;
  company_invite: CompanyInviteTable;
  company_member: CompanyMemberTable;
  concern_report: ConcernReportTable;
  connection: ConnectionTable;
  connection_key: ConnectionKeyTable;
  counter_item: CounterItemTable;
  customer: CustomerTable;
  customer_profile: CustomerProfileTable;
  customer_roastery_link: CustomerRoasteryLinkTable;
  details_check: DetailsCheckTable;
  device: DeviceTable;
  device_day: DeviceDayTable;
  email_change: EmailChangeTable;
  email_off: EmailOffTable;
  excused_day: ExcusedDayTable;
  expense: ExpenseTable;
  feature_interest: FeatureInterestTable;
  fee_plan: FeePlanTable;
  fee_rule: FeeRuleTable;
  friend_pickup: FriendPickupTable;
  gift: GiftTable;
  goal: GoalTable;
  green_count: GreenCountTable;
  green_lot: GreenLotTable;
  green_purchase: GreenPurchaseTable;
  guest_phone: GuestPhoneTable;
  idempotency_key: IdempotencyKeyTable;
  import_job: ImportJobTable;
  import_memory: ImportMemoryTable;
  imported_order: ImportedOrderTable;
  imported_order_line: ImportedOrderLineTable;
  invite_code: InviteCodeTable;
  invite_use: InviteUseTable;
  its_me: ItsMeTable;
  job: JobTable;
  journal_entry: JournalEntryTable;
  license_hint: LicenseHintTable;
  listing: ListingTable;
  listing_claim: ListingClaimTable;
  listing_contact: ListingContactTable;
  listing_day: ListingDayTable;
  listing_event: ListingEventTable;
  listing_photo: ListingPhotoTable;
  listing_report: ListingReportTable;
  listing_suggestion: ListingSuggestionTable;
  live_order: LiveOrderTable;
  market: MarketTable;
  message_preference: MessagePreferenceTable;
  message_sent: MessageSentTable;
  mistake: MistakeTable;
  month_note: MonthNoteTable;
  neighborhood: NeighborhoodTable;
  notice: NoticeTable;
  numbers_setting: NumbersSettingTable;
  on_vacation: OnVacationTable;
  opening_check: OpeningCheckTable;
  order_access_token: OrderAccessTokenTable;
  order_choice: OrderChoiceTable;
  order_event: OrderEventTable;
  order_item: OrderItemTable;
  order_transfer: OrderTransferTable;
  orders: OrdersTable;
  other_day: OtherDayTable;
  our_staff: OurStaffTable;
  outbox: OutboxTable;
  own_customer: OwnCustomerTable;
  own_problem: OwnProblemTable;
  ownership_transfer: OwnershipTransferTable;
  packed_bag: PackedBagTable;
  page_change: PageChangeTable;
  payee_memory: PayeeMemoryTable;
  payout: PayoutTable;
  pickup_window: PickupWindowTable;
  place_rate: PlaceRateTable;
  plan_event: PlanEventTable;
  points_ledger: PointsLedgerTable;
  points_policy: PointsPolicyTable;
  postage_correction: PostageCorrectionTable;
  postage_payment: PostagePaymentTable;
  postal_area: PostalAreaTable;
  posting: PostingTable;
  prepared_shop: PreparedShopTable;
  price_change: PriceChangeTable;
  problem_report: ProblemReportTable;
  product: ProductTable;
  product_photo: ProductPhotoTable;
  product_roast_day: ProductRoastDayTable;
  product_set_item: ProductSetItemTable;
  product_variant: ProductVariantTable;
  promo_redemption: PromoRedemptionTable;
  promo_rule: PromoRuleTable;
  receipt: ReceiptTable;
  refund: RefundTable;
  regular_cost: RegularCostTable;
  regular_message: RegularMessageTable;
  review_step: ReviewStepTable;
  roast: RoastTable;
  roast_batch: RoastBatchTable;
  roast_began: RoastBeganTable;
  roast_extra_line: RoastExtraLineTable;
  roast_order: RoastOrderTable;
  roast_product: RoastProductTable;
  roast_schedule: RoastScheduleTable;
  roast_without: RoastWithoutTable;
  roasted_count: RoastedCountTable;
  roaster_machine: RoasterMachineTable;
  roastery: RoasteryTable;
  roastery_agreement: RoasteryAgreementTable;
  roastery_alert: RoasteryAlertTable;
  roastery_fee_assignment: RoasteryFeeAssignmentTable;
  roastery_follow: RoasteryFollowTable;
  roastery_license: RoasteryLicenseTable;
  roastery_member: RoasteryMemberTable;
  roastery_notice: RoasteryNoticeTable;
  sales_tax_rate: SalesTaxRateTable;
  sales_tax_rule: SalesTaxRuleTable;
  sales_total: SalesTotalTable;
  saved_address: SavedAddressTable;
  saved_answer: SavedAnswerTable;
  setup_quiet: SetupQuietTable;
  shelf_bag: ShelfBagTable;
  shipment: ShipmentTable;
  shipping_estimate: ShippingEstimateTable;
  shop_box: ShopBoxTable;
  shop_device: ShopDeviceTable;
  shop_note: ShopNoteTable;
  shop_question: ShopQuestionTable;
  shop_standing: ShopStandingTable;
  staff_invite: StaffInviteTable;
  store_change: StoreChangeTable;
  store_link: StoreLinkTable;
  stripe_customer: StripeCustomerTable;
  stripe_day: StripeDayTable;
  subscription: SubscriptionTable;
  subscription_turn: SubscriptionTurnTable;
  supplier: SupplierTable;
  support_access: SupportAccessTable;
  support_message: SupportMessageTable;
  support_thread: SupportThreadTable;
  switch: SwitchTable;
  taste_answer: TasteAnswerTable;
  taste_profile: TasteProfileTable;
  tax_aside: TaxAsideTable;
  tax_filing: TaxFilingTable;
  tax_form_rule: TaxFormRuleTable;
  tax_year: TaxYearTable;
  terms_change: TermsChangeTable;
  timeline_note: TimelineNoteTable;
  told: ToldTable;
  trouble: TroubleTable;
  upload: UploadTable;
  waitlist: WaitlistTable;
  wallet_card: WalletCardTable;
  wallet_phone: WalletPhoneTable;
  web_link: WebLinkTable;
  weekly_review: WeeklyReviewTable;
  wholesale_account: WholesaleAccountTable;
  wholesale_bill: WholesaleBillTable;
  wholesale_bill_part: WholesaleBillPartTable;
  wholesale_coffee: WholesaleCoffeeTable;
  wholesale_credit: WholesaleCreditTable;
  wholesale_customer: WholesaleCustomerTable;
  wholesale_order: WholesaleOrderTable;
  wholesale_order_line: WholesaleOrderLineTable;
  wholesale_own_price: WholesaleOwnPriceTable;
  wholesale_regular: WholesaleRegularTable;
  wholesale_regular_line: WholesaleRegularLineTable;
  wholesale_shop: WholesaleShopTable;
  wholesale_taxed: WholesaleTaxedTable;
}
