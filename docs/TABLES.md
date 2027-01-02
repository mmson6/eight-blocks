# All tables

Made by `pnpm --filter @eightblocks/adapters schema` from `db/migrations`. Do not edit it by hand.
`?` may be empty, `=` the database fills it in by itself.

**access_request**: **id**= uuid, roastery_id →roastery, claim_id? →listing_claim, person_name text, email citext, says owner/works_there, note? text, created_at= timestamptz, answer_by timestamptz, answer? staff/owner/unknown_person, answered_by? text, answered_at? timestamptz

**account**: **id**= uuid, code text, name text, kind asset/liability/revenue/expense, roastery_id? →roastery, created_at= timestamptz

**account_deletion**: **id**= uuid, user_id? text, because? buys_elsewhere/too_many_messages/too_expensive/no_roaster_near/second_account, asked_at= timestamptz, done_at? timestamptz, email? citext

**account_stop**: **id**= uuid, user_id? text, email? citext, because text, stopped_by text, stopped_at= timestamptz, lifted_at? timestamptz, email_hash? text

**agreement_version**: **version** text, id= uuid, starts_on date, file_key text, changes= _text, told_at? timestamptz, created_at= timestamptz

**announcement**: **id**= uuid, roastery_id →roastery, about new_coffee/just_roasted/closed_days, product_id? →product, body text, written_by text, sent_at timestamptz, sent_to= int4, goes_out_on date, went_out_at? timestamptz

**arrival**: **id**= uuid, roastery_id →roastery, person text, kind counter/not_found/door, rang_at timestamptz, rings_at _timestamptz, seen_at? timestamptz, seen_by? text, opens_at? timestamptz, ended_at? timestamptz, ended_how? done/not_here/closed/over

**arrival_day**: **roastery_id** →roastery, **day** date, rings= int4, answered= int4, seconds= int4, silent= int4

**arrival_order**: **arrival_id** →arrival, **order_id** →orders

**audit_log**: **id**= int8, actor text, action text, target_kind text, target_id text, before? jsonb, after? jsonb, created_at= timestamptz, because? text

**auth_account**: **id** text, account_id text, provider_id text, user_id →auth_user, access_token? text, refresh_token? text, id_token? text, access_token_expires_at? timestamptz, refresh_token_expires_at? timestamptz, scope? text, password? text, created_at= timestamptz, updated_at= timestamptz

**auth_passkey**: **id** text, name? text, public_key text, user_id →auth_user, credential_id text, counter int4, device_type text, backed_up bool, transports? text, aaguid? text, created_at?= timestamptz

**auth_rate_limit**: **id** text, key text, count int4, last_request int8

**auth_session**: **id** text, token text, user_id →auth_user, expires_at timestamptz, user_agent? text, ip_address? text, created_at= timestamptz, updated_at= timestamptz, with_passkey_at? timestamptz, opened_from? →auth_session

**auth_user**: **id** text, name= text, email text, email_verified= bool, image? text, created_at= timestamptz, updated_at= timestamptz

**auth_verification**: **id** text, identifier text, value text, expires_at timestamptz, created_at= timestamptz, updated_at= timestamptz

**bag_cost**: **product_variant_id** →product_variant, roastery_id →roastery, packaging_cents int4, box_cents= int4, updated_at= timestamptz

**bank_balance**: **roastery_id** →roastery, **on_date** date, amount_cents int4, typed_by text

**bank_dispute**: **id**= uuid, checkout_id →checkout, order_id? →orders, postage_payment_id? →postage_payment, stripe_dispute_id text, amount_cents int4, reason text, respond_by? timestamptz, status= open/sent/won/lost/accepted, evidence= jsonb, created_at= timestamptz, moved_cents= int4, answered_at? timestamptz, answered_by? text, closed_at? timestamptz, cost_on? roastery/platform

**bank_line**: **id**= uuid, roastery_id →roastery, connection_id →connection, external_id text, left_on date, amount_cents int4, description text, status= waits/known/a_cost/not_a_cost, expense_id? →expense, created_at timestamptz

**batch_in_work**: **roast_id** →roast, **product_id** →product, **number** int2, roastery_id →roastery, green_lb? numeric, is_checked= bool, weighed_at timestamptz, weighed_by text

**batch_stop**: **id**= uuid, roastery_id →roastery, product_id →product, roasted_on date, batch_numbers= _int2, kind quality/safety, stopped_by roastery/us/rule, actor? text, message text, stopped_at= timestamptz, told_at? timestamptz, choose_by? date, authority_told_at? timestamptz, reopened_at? timestamptz, closed_by? text, closed_at? timestamptz, cause? text

**batch_stop_order**: **batch_stop_id** →batch_stop, **order_id** →orders, bags int4, read_at? timestamptz, choice? new_bag/refund/settled/other_roast, chosen_by? customer/time, chosen_at? timestamptz, left_all_the_same= bool

**batch_stop_step**: **batch_stop_id** →batch_stop, roastery_id →roastery, **step** shelf/cafes/own_website/counter_sign/written_down, note? text, done_by text, done_at= timestamptz

**brew_log**: **id**= uuid, shelf_bag_id →shelf_bag, user_id →auth_user, method pour_over/espresso/french_press/cold_brew/v60/chemex/aeropress/drip, coffee_g numeric, verdict? sour/right/bitter, created_at= timestamptz

**brew_recipe**: **product_id** →product, **method** v60/chemex/french_press/aeropress/espresso/drip/cold_brew, coffee_g numeric, water_g int4, water_c? numeric, grind? fine/medium_fine/medium/coarse, steps= jsonb, updated_at= timestamptz

**browser_page**: **session_id** →auth_session, roastery_id →roastery, seen_at timestamptz, can_ring bool

**business_file**: **id**= uuid, roastery_id →roastery, kind sales/roast_log, place? counter/website/wholesale, source shopify/square/squarespace/wix/woocommerce/csv, name text, sheet? jsonb, covers_from? date, covers_until? date, brought= int4, sent_by text, sent_at= timestamptz, done_at? timestamptz, connection_id? →connection

**cafe_batch**: **roast_id** →roast, **coffee_id** →wholesale_coffee, **number** int2, roastery_id →roastery, green_lb? numeric, roasted_lb? numeric, weighed_at timestamptz, weighed_by text

**calendar_feed**: **id**= uuid, roastery_id →roastery, user_id →auth_user, token_hash text, created_at= timestamptz, revoked_at? timestamptz

**call_count**: **key** text, **since** timestamptz, n= int4

**carrier_claim**: **id**= uuid, shipment_id →shipment, kind lost/damaged, worth_cents int4, can_send_from date, send_until date, sent_at? timestamptz, answer? paid/refused, paid_cents? int4, answered_at? timestamptz, sent_by? text

**carrier_holiday**: **carrier**= text, **on_date** date, name text

**carrier_pickup**: **id**= uuid, roastery_id →roastery, carrier= text, on_date date, boxes int4, confirmation? text, asked_by text, cancelled_at? timestamptz, created_at= timestamptz

**checkout**: **id**= uuid, customer_id? →customer, user_id? →auth_user, status= open/paid/failed/expired, stripe_payment_intent_id? text, card_fingerprint? text, currency= bpchar, total_cents= int4, created_at= timestamptz, paid_at? timestamptz, number= int8, wish? jsonb, card_brand? text, card_last4? text, declines= int4, forgotten_at? timestamptz, points_held= int4, paying_since? timestamptz, bank_asks= bool

**closure**: **id**= uuid, roastery_id →roastery, starts_on date, ends_on date, reason? text, created_at= timestamptz

**coffee_loss**: **product_id** →product, roastery_id →roastery, loss_bps int4, comes_from= usual/typed/weighed, updated_at= timestamptz

**coffee_made_of**: **product_id** →product, **green_lot_id** →green_lot, roastery_id →roastery, share_bps int4

**coffee_not_sold**: **id**= uuid, roastery_id →roastery, product_id? →product, on_date date, pounds numeric, because tasting/gift/burnt/too_old/other, added_by text, created_at= timestamptz

**company**: **id**= uuid, market_id →market, slug text, name text, kind office/cafe/shop/restaurant, drinkers? int4, sells_it_on bool, street text, unit? text, city text, region text, postal_code text, lat? float8, lng? float8, deliver_note? text, email citext, phone? text, grind= text, certificate_key? text, certificate_sent_at? timestamptz, created_at timestamptz

**company_invite**: **id**= uuid, company_id →company, email citext, from_shop? →roastery, invited_by text, made_at timestamptz, accepted_at? timestamptz

**company_member**: **company_id** →company, **user_id** →auth_user, joined_at timestamptz

**concern_report**: **id**= uuid, roastery_id →roastery, kind food_safety/false_date/identity/other, body text, email? citext, came_by= page/phone, handled_at? timestamptz, created_at= timestamptz, handled_by? text, outcome? text, answer? text

**connection**: **id**= uuid, roastery_id →roastery, source shopify/square/bank, external_id text, name text, places= _text, takes_people= bool, starts_on date, pulled_until? timestamptz, reading_from? timestamptz, pulled_at? timestamptz, balance_cents? int4, trouble? silent/signed_out/left, trouble_since? timestamptz, connected_by text, connected_at timestamptz, ended_at? timestamptz

**connection_key**: **connection_id** →connection, sealed text, saved_at timestamptz

**counter_item**: **id**= uuid, roastery_id →roastery, name text, price_cents int4, is_from= bool, photo_key? text, shown= bool, sort_order= int4, created_at= timestamptz

**customer**: **id**= uuid, email citext, user_id? →auth_user, created_at= timestamptz

**customer_profile**: **user_id** →auth_user, display_name? text, created_at= timestamptz, suggest_from_orders= bool, name_for_counter? text

**customer_roastery_link**: **roastery_id** →roastery, **customer_id** →customer, source roastery_qr/roastery_link/roastery_list/platform, first_touch_at= timestamptz, locked_at? timestamptz

**details_check**: **roastery_id** →roastery, **year** int2, asked_at= timestamptz, asked_again_at? timestamptz, answered_at? timestamptz, answered_by? text, changed= _text

**device**: **id**= uuid, user_id →auth_user, platform ios/android, push_token text, last_seen_at= timestamptz, created_at= timestamptz, session_id →auth_session, live_token? text, has_widget= bool, app= customer/roaster, time_zone? text, warned_at? timestamptz, shop_stamp? text, shop_told_at? timestamptz

**device_day**: **device_id** →device, **roastery_id** →roastery, **day** date, is_off= bool

**email_change**: **id**= uuid, user_id →auth_user, old_email citext, new_email citext, token_hash text, changed_at= timestamptz, undo_until timestamptz, undone_at? timestamptz

**email_off**: email_hash text, topic roast_days/new_coffee/openings/one_question/tell_me_when/offers/listing_report/from_roaster/points/everything, roastery_id? →roastery, off_at= timestamptz

**excused_day**: **market_id** →market, **day** date, why storm/outage, added_by text, added_at timestamptz

**expense**: **id**= uuid, roastery_id →roastery, paid_on date, paid_to text, category green/bags_labels/rent/wages/power_gas/repairs/software/phone_internet/cleaning/accountant/insurance/license/postage/equipment/marketing/other/loan_interest/loan_payback/owner_pay/sales_tax/income_tax, amount_cents int4, note? text, lasts_years? int2, regular_cost_id? →regular_cost, receipt_id? →receipt, added_by text, created_at= timestamptz

**feature_interest**: **roastery_id** →roastery, **feature** shopify/square/bank/sell_goods, asked_by text, note? text, created_at= timestamptz

**fee_plan**: **id**= uuid, code text, name text, created_at= timestamptz, family text, starts_at? timestamptz, told_at? timestamptz, added_by? text

**fee_rule**: **id**= uuid, fee_plan_id →fee_plan, acquisition platform/roastery, order_seq first/repeat/any, rate_bps int4

**friend_pickup**: **order_id** →orders, token_hash text, email? text, created_at timestamptz, ended_at? timestamptz

**gift**: **order_id** →orders, from_name text, to_name text, to_email? citext, message? text, give_up_at? timestamptz, answered_at? timestamptz, asked_at? timestamptz, asks= int4, asked_again_at? timestamptz, answered_by? friend/giver, bounced_at? timestamptz

**goal**: **id**= uuid, roastery_id →roastery, amount_cents int4, by_date date, created_at= timestamptz, ended_at? timestamptz

**green_count**: **id**= uuid, roastery_id →roastery, green_lot_id →green_lot, counted_at= timestamptz, pounds numeric, books_pounds? numeric, counted_by text

**green_lot**: **id**= uuid, roastery_id →roastery, supplier_id? →supplier, name text, lot_code? text, harvest? text, bag_lb= numeric, safety_days= int2, is_last= bool, closed_on? date, created_at= timestamptz

**green_purchase**: **id**= uuid, roastery_id →roastery, green_lot_id →green_lot, pounds numeric, cents_per_lb int4, ordered_on? date, expected_on? date, arrived_on? date, receipt_id? →receipt, added_by text, created_at= timestamptz, arrived_said_by? text, needs_price= bool, corrected_at? timestamptz, corrected_by? text

**guest_phone**: **id**= uuid, checkout_id →checkout, platform ios/android, push_token text, live_token? text, last_seen_at timestamptz, created_at timestamptz

**idempotency_key**: **key** text, actor text, request_hash text, response? jsonb, created_at= timestamptz

**import_job**: **id**= uuid, roastery_id →roastery, source shopify_feed/shopify/square/squarespace/wix/woocommerce/csv/label_photo, source_url? text, status= queued/running/done/failed, created_count= int4, skipped_count= int4, error? text, created_by text, created_at= timestamptz, finished_at? timestamptz, kind= catalog/sales/roast_log, file_key? text, unclear= jsonb

**import_memory**: **roastery_id** →roastery, **kind** catalog/sales/roast_log/bank, **source** text, columns= jsonb, names= jsonb, updated_at= timestamptz

**imported_order**: **id**= uuid, roastery_id →roastery, place counter/website/wholesale, external_id text, sold_at timestamptz, amount_cents int4, own_customer_id? →own_customer, created_at= timestamptz, mailed= bool, free_postage= bool, business_file_id? →business_file

**imported_order_line**: **id**= int8, imported_order_id →imported_order, roastery_id →roastery, product_id? →product, name text, what= coffee/drinks_and_food/goods, grams? int4, quantity int4, amount_cents int4

**invite_code**: **code** text, user_id →auth_user, created_at= timestamptz

**invite_use**: **checkout_id** →checkout, code? →invite_code, for_friend int4, for_sender int4, made_at timestamptz, sender_got_at? timestamptz, friend_got_at? timestamptz

**its_me**: **id**= uuid, device_id →shop_device, user_id →auth_user, asked_at timestamptz, until timestamptz, code_hash? text, tries= int2, answer? yes/no, answered_at? timestamptz

**job**: **name** text, due_at= timestamptz, taken_until? timestamptz, last_run_at? timestamptz, last_error? text, failures= int4

**journal_entry**: **id**= uuid, kind text, checkout_id? →checkout, order_id? →orders, memo? text, occurred_at= timestamptz, created_at= timestamptz, ref? text

**license_hint**: **market_id** →market, **place** text, paper text, sort_order= int2

**listing**: **id**= uuid, slug text, name text, status= draft/prepared/public_info/roastery_confirmed/orderable/removed, roastery_id? →roastery, website_url? text, street? text, city? text, region text, postal_code? text, lat? float8, lng? float8, neighborhood_id? →neighborhood, hours? jsonb, sells_online? bool, pickup_offered? bool, free_shipping_threshold_cents? int4, price_low_cents? int4, price_high_cents? int4, roast_note? text, contact_email? citext, verified_on? date, verified_by? auto/desk/roastery, source_note? text, created_at= timestamptz, updated_at= timestamptz, market_id →market, phone? text, instagram? text, removed_at? timestamptz, removed_by? text, removed_because? text, our_note? text

**listing_claim**: **id**= uuid, listing_id →listing, user_id text, status= pending/waiting_owner/approved/rejected/expired, evidence_url? text, created_at= timestamptz, decided_at? timestamptz, method? email_code/phone_code/email_link/in_person/website_word/instagram/license, code_hash? text, code_expires_at? timestamptz, code_tries= int2, disputes_owner= bool, decided_note? text, says= owner/works_there, word? text, call_at? timestamptz, settled_by? text, file_key? text, sent_to? text, person_name? text, proof_held_at? timestamptz, sends= int2, last_sent_at? timestamptz

**listing_contact**: **id**= uuid, listing_id →listing, how email/call/visit/instagram, on_date date, note? text, by_whom text, created_at= timestamptz

**listing_day**: **listing_id** →listing, **day** date, **kind** text, people int4

**listing_event**: **id**= int8, listing_id →listing, market_id →market, kind view/outbound_click/notify_request/claim_started/nearby_roastery_click/directions_click/qr_scan/link_open, occurred_at= timestamptz, visitor_key? text

**listing_photo**: **id**= uuid, listing_id →listing, url text, source own/permission/roastery_upload, license_note? text, sort_order= int4, created_at= timestamptz

**listing_report**: **id**= uuid, listing_id →listing, kind facts/closed_for_good/does_not_roast/old_price/remove_my_page, body? text, email? citext, created_at= timestamptz, handled_at? timestamptz, outcome? text, handled_by? text, answer? text

**listing_suggestion**: **id**= uuid, name text, address text, web? text, person_name text, email citext, created_at= timestamptz, handled_at? timestamptz, listing_id? →listing, answer? text, handled_by? text

**live_order**: **id**= uuid, order_id →orders, day date, platform ios/android, device_id? →device, guest_phone_id? →guest_phone, token? text, said? text, turns_at? timestamptz, created_at timestamptz, ended_at? timestamptz, ended_how? not_today/done/day_over/stopped/gone/unwanted

**market**: **id**= uuid, slug text, name text, status= planned/live/paused, timezone text, country= bpchar, currency= bpchar, center_lat float8, center_lng float8, shipping_regions= _text, created_at= timestamptz, pickup_hold_days= int4, shop_closed_extra_days= int4, report_days= int4, auto_approve_cents= int4, parcel_late_days= int4, nearby_miles= int4, support_answer_hours= int4, ready_sale_days= int4, partner_places= int4, partner_months= int4, notice_from_hour= int4, notice_until_hour= int4, claim_owner_days= int4, claim_protected_days= int4, bank_days= int4, person_from_reports= int4, batch_from_reports= int4, shop_answer_hours= int4, tax_filed_by= roastery/eightblocks, card_rate_bps= int4, card_fixed_cents= int4, center_city? text, center_postal_code? text, center_region? text, added_by? text, announced_at? timestamptz, wholesale_first_bps= int4, wholesale_later_bps= int4, wholesale_first_months= int4, bank_rate_bps= int4, bank_max_cents= int4

**message_preference**: **user_id** →auth_user, **channel** email/push, **topic** orders/lock_screen/roast_days/new_coffee/openings/one_question/runs_out/at_its_best/offers, enabled bool, updated_at= timestamptz

**message_sent**: **id**= int8, dedupe_key text, template text, channel email/push/sms, recipient? text, order_id? →orders, provider_ref? text, opened_at? timestamptz, bounced_at? timestamptz, created_at= timestamptz, trace?= text

**mistake**: **id**= uuid, side api/worker/website/browser/app, place text, said text, times= int4, first_at timestamptz, last_at timestamptz, trace? text, device? text, fixed_at? timestamptz

**month_note**: **roastery_id** →roastery, **month** date, went_well? text, to_change? text, updated_at= timestamptz

**neighborhood**: **id**= uuid, slug text, name text, kind city_area/suburb, created_at= timestamptz, market_id →market, center_lat? float8, center_lng? float8

**notice**: **id**= uuid, user_id →auth_user, key text, kind text, title text, body text, opens text, product_id? →product, created_at timestamptz

**numbers_setting**: **roastery_id** →roastery, started_at= timestamptz, start_done_at? timestamptz, cash_floor_cents= int4, income_tax_bps? int4, sales_tax_every? month/quarter/year, sells_drinks_too= bool, drinks_cost_bps= int4, updated_at= timestamptz, wholesale_lb_cents? int4, wholesale_bag_lb= numeric, wholesale_bag_cents? int4

**on_vacation**: **user_id** →auth_user, until date, set_at timestamptz

**opening_check**: **id**= uuid, roastery_id →roastery, sent_by text, sent_at= timestamptz, opens_at timestamptz, answer? yes/change, what_to_change? text, answered_by? text, answered_at? timestamptz

**order_access_token**: **id**= uuid, checkout_id →checkout, token_hash text, expires_at timestamptz, used_at? timestamptz

**order_choice**: **id**= uuid, order_id →orders, kind moved/cannot_make/returned/shop_closed/not_ready/late, options jsonb, shop_says? text, default_option text, answer_by timestamptz, chosen? text, chosen_at? timestamptz, created_at= timestamptz

**order_event**: **id**= int8, order_id →orders, kind placed/scheduled/changed/moved/roasted/ready/hold_extended/handed_over/label_printed/label_cancelled/second_box/shipped/late/returned/reshipped/delivered/expired/cancelled/refunded/problem_reported/problem_decided/customer_notified/undone/shop_asked/shop_answered/batch_stopped/batch_choice/got_it/new_time/counter, occurred_at= timestamptz, actor_kind system/customer/roastery_member, actor_user_id? text, proof? name/code/qr/count, note? text

**order_item**: **id**= uuid, order_id →orders, product_variant_id →product_variant, name_snapshot text, unit_price_cents int4, quantity int4, roasted_on? date, grind= text, roast_id? →roast, size_snapshot= text, grams? int4, made_of? jsonb, instead_of_id? →order_item, money_back_bags= int4, said_roasted_at? timestamptz, left_out_bags= int4

**order_transfer**: **order_id** →orders, roastery_id →roastery, payout_id? →payout, amount_cents int4, card_fee_cents int4, released_at? timestamptz, created_at= timestamptz

**orders**: **id**= uuid, checkout_id →checkout, roastery_id →roastery, number text, status= draft/placed/scheduled/roasted/ready/shipped/fulfilled/expired/cancelled/refunded, fulfillment pickup/shipping, roast_date? date, pickup_code? text, ship_to? jsonb, shipping_address_hash? text, tracking_number? text, subtotal_cents int4, shipping_cents= int4, tax_cents= int4, discount_cents= int4, total_cents int4, acquisition platform/roastery, order_seq first/repeat, fee_bps int4, fee_cents int4, fee_snapshot jsonb, points_earned= int4, created_at= timestamptz, updated_at= timestamptz, customer_id? →customer, user_id? text, part= int2, roast_id? →roast, pickup_name? text, ready_at? timestamptz, hold_until? date, change_until? timestamptz, fulfilled_at? timestamptz, arrives_from? date, arrives_until? date, points_used= int4, points_cents= int4, is_test= bool, placed_at? timestamptz, waits_for_address= bool, replaces_order_id? uuid, replaces_report_id? →problem_report, replaces_stop_id? →batch_stop, new_bag_on? roastery/platform, tax_filed_by= roastery/eightblocks, tax_rate_bps? int4, postage_is_taxed= bool, label_on? roastery/platform, leaves_on? date, city_rules= jsonb, points_arrived_at? timestamptz, is_gift= bool, ready_by? timestamptz, name_for_counter? text, hides_name= bool, off_shelf_at? timestamptz, off_shelf_by? text, is_sample= bool

**other_day**: **roastery_id** →roastery, **day** date, is_closed= bool, opens? int2, closes? int2, note? text, set_by text, set_at timestamptz

**our_staff**: **email** citext, name text, can everything/answer_customers, passkey_since? timestamptz, passkey_of? text, added_by text, added_at= timestamptz, removed_at? timestamptz

**outbox**: **id**= int8, kind text, payload jsonb, available_at= timestamptz, delivered_at? timestamptz, attempts= int4, last_error? text, created_at= timestamptz, trace?= text

**own_customer**: **id**= uuid, roastery_id →roastery, email citext, name? text, may_write= bool, created_at= timestamptz

**own_problem**: **id**= uuid, roastery_id →roastery, place counter/website/wholesale, happened_on date, kind wrong_grind/wrong_coffee/torn_bag/burnt_or_stale/late/other, product_id? →product, roasted_on? date, solved_with new_bag/money_back/sorry, cost_cents= int4, note? text, added_by text, created_at= timestamptz

**ownership_transfer**: **id**= uuid, roastery_id →roastery, from_user text, to_email citext, token_hash text, expires_at timestamptz, accepted_at? timestamptz, cancelled_at? timestamptz, created_at= timestamptz, confirmed_at? timestamptz

**packed_bag**: **order_item_id** →order_item, **bag**= int2, roastery_id →roastery, packed_at timestamptz, packed_by text

**page_change**: **id**= uuid, listing_id →listing, field name/address/phone, old_value jsonb, new_value jsonb, asked_by text, already_live= bool, status= waiting/approved/refused, decided_at? timestamptz, answer? text, created_at= timestamptz, decided_by? text

**payee_memory**: **roastery_id** →roastery, **paid_to** citext, category text

**payout**: **id**= uuid, roastery_id →roastery, period_start date, period_end date, amount_cents int4, stripe_payout_id? text, status= planned/sent/paid/failed, failure_note? text, arrives_on? date, created_at= timestamptz, kind= sales/sales_tax, stripe_transfer_id? text, stripe_account_id? text, sent_at? timestamptz, tries= int4

**pickup_window**: **id**= uuid, roastery_id →roastery, weekday int2, opens_local time, closes_local time

**place_rate**: **roastery_id** →roastery, **place** counter/website, card_rate_bps int4, card_fixed_cents= int4, box_cents= int4, free_postage_cents= int4, updated_at= timestamptz

**plan_event**: **id**= uuid, roastery_id →roastery, name text, starts_on date, ends_on? date, again= once/every_week/every_month/every_year, extra_bags= int4, product_id? →product, added_by text, created_at= timestamptz

**points_ledger**: **id**= uuid, user_id text, delta int4, reason earn/redeem/expire/adjust/take_back/give_back/invite/invited, order_id? →orders, created_at= timestamptz, note? text

**points_policy**: **id**= uuid, points_per_dollar_spent= int4, points_per_dollar_redeemed= int4, earn_on_zero_fee_orders= bool, earn_on_discounted_orders= bool, expiry_months= int4, effective_from= timestamptz, decided_by? text, decided_at= timestamptz, for_a_friend int4

**postage_correction**: **id** text, shipment_id →shipment, roastery_id →roastery, amount_cents int4, because text, grams? int4, length_in? numeric, width_in? numeric, height_in? numeric, created_at timestamptz

**postage_payment**: **id**= uuid, order_id →orders, because changed/ship_instead/send_again, ship_to jsonb, amount_cents int4, stripe_payment_intent_id? text, status= open/paid/failed, created_at= timestamptz, paid_at? timestamptz

**postal_area**: **country**= bpchar, **postal_code** text, city text, region text, lat float8, lng float8, neighborhood_id? →neighborhood

**posting**: **id**= uuid, journal_entry_id →journal_entry, account_id →account, amount_cents int8, payout_id? →payout

**prepared_shop**: **roastery_id** →roastery, prepared_by text, visited_on date, sent_to? citext, message? text, sent_at? timestamptz, opened_at? timestamptz, checked= jsonb, finished_at? timestamptz, created_at= timestamptz, listing_id →listing, person_name? text, sends= int2

**price_change**: **id**= int8, product_variant_id →product_variant, roastery_id →roastery, old_cents int4, new_cents int4, changed_by? text, changed_at= timestamptz

**problem_report**: **id**= uuid, order_id →orders, reported_by? text, reason late/not_here/damaged_box/came_back_address/came_back_carrier/shop_closed/not_ready/not_found/given_to_someone_else/wrong_coffee/wrong_grind/missing_bag/too_little/torn_bag/old_date/burnt_or_stale/bad_smell_or_mold/foreign_object/not_my_taste/felt_ill/charged_twice/refund_missing/discount_missing, bags= int4, note? text, photo_keys= _text, wants new_bag/refund/ship_again/more_days/answer, amount_cents int4, status= tip_given/waits_for_photo/waits_for_customer/waits_for_shop/calling/open/approved/declined/second_look/closed, decided_by? text, decided_at? timestamptz, answer? text, cost_on? roastery/platform/carrier/customer/nobody, roastery_disagrees_note? text, roastery_disagreed_at? timestamptz, created_at= timestamptz, order_item_id? →order_item, product_id? →product, roasted_on? date, answers= jsonb, call_phone? text, first_answer_at? timestamptz, roastery_agreed_at? timestamptz, roastery_photo_keys= _text, second_look_at? timestamptz, second_note? text, second_photo_keys= _text, closed_because? turned_up/no_answer/nothing_wrong/unfinished, shop_settled_at? timestamptz, shop_was_right? bool, shop_settled_text? text, shop_settled_by? text, shop_settled_cents? int4

**product**: **id**= uuid, roastery_id →roastery, slug text, name text, kind= coffee/set, status= draft/published/archived, description? text, origin? text, process? text, variety? text, tasting_notes= _text, roast_level? light/medium/dark, import_source? shopify_feed/shopify/square/squarespace/wix/woocommerce/csv/label_photo, import_ref? text, created_at= timestamptz, updated_at= timestamptz, flavor_family? fruity_bright/chocolate_nutty/bold_dark, producer? text, grown_at? text, sale_state= on_sale/sold_out/season_over, sort_order= int4, is_decaf= bool, is_organic= bool, organic_paper_id? →roastery_license, is_flavored= bool, ingredients? text, allergens? text, harvest? text, best_from_day? int2, best_until_day? int2, max_bags_per_roast? int4, on_sale_from? date, on_sale_until? date, last_changed_by? text, published_at? timestamptz, color? raspberry/currant/plum/rust/peach/blossom/mango/honey/straw/lemon/lime/sage/caramel/hazelnut/cinnamon/cocoa/chocolate/smoke

**product_photo**: **id**= uuid, product_id →product, file_key text, alt text, sort_order= int4, source= roastery/our_visit/import, status= ready/turned_away, turned_away_reason? text_in_picture/not_yours/too_small/not_coffee, cut_key? text, cut_tried= bool

**product_roast_day**: **product_id** →product, **roast_schedule_id** →roast_schedule

**product_set_item**: **set_id** →product, **product_id** →product, grams int4, sort_order= int4

**product_variant**: **id**= uuid, product_id →product, size_label text, grams? int4, price_cents int4, available= bool, ready_quantity= int4, ready_roasted_on? date, grinds= _text, sort_order= int4

**promo_redemption**: **id**= uuid, promo_rule_id →promo_rule, order_id →orders, roastery_id →roastery, user_id? text, email? citext, card_fingerprint? text, shipping_address_hash? text, amount_cents int4, created_at= timestamptz, given_back_at? timestamptz

**promo_rule**: **id**= uuid, code text, kind first_order_at_roastery, amount_cents? int4, percent_bps? int4, requires_platform_first_order= bool, cap_to_platform_fee= bool, roastery_id? →roastery, active= bool, starts_at= timestamptz, ends_at? timestamptz, market_id? →market, added_by? text

**receipt**: **id**= uuid, roastery_id →roastery, file_key text, came_by photo/email/upload, from_whom? text, was_read= jsonb, status= waiting/used/not_a_cost, keep_until date, created_at= timestamptz

**refund**: **id**= uuid, order_id →orders, problem_report_id? →problem_report, amount_cents int4, reason cancelled/cannot_make/moved/problem/taste/not_arrived/goodwill/batch_stopped/charged_twice/discount/became_pickup/gift_unanswered/dispute, stripe_refund_id? text, status= waiting/sent/arrived/failed/by_their_bank, statement_by date, created_by text, created_at= timestamptz, undoes_sale bool, coffee_cents int4, ours_cents= int4, tax_cents= int4, shipping_cents= int4, postage_on_shop_cents= int4, postage_payment_id? →postage_payment, fee_back_cents= int4, card_fee_back_cents= int4, look= int2, came_back_at? timestamptz, other_way_at? timestamptz, other_way_by? text, other_way_how? text, new_bag_id? →orders

**regular_cost**: **id**= uuid, roastery_id →roastery, name text, category green/bags_labels/rent/wages/power_gas/repairs/software/phone_internet/cleaning/accountant/insurance/license/postage/equipment/marketing/other/loan_interest/loan_payback/owner_pay/sales_tax/income_tax, amount_cents int4, every week/month/quarter/year, next_on date, starts_on? date, ended_on? date, created_at= timestamptz

**regular_message**: **id**= uuid, roastery_id →roastery, own_customer_id? →own_customer, user_id? →auth_user, email_hash text, body text, with_usual_order= bool, sent_by text, sent_at= timestamptz

**review_step**: **id**= uuid, roastery_id →roastery, week_start date, kind order_green/sales_tax/income_tax/tax_rate/license/page_date/cash_tight/renewal/season/batch_loss/problem_pattern/quiet_regulars/raise_price/menu_order/two_pound/coffee_set/bill_jumped/make_it_exact, about= text, due_on? date, detail jsonb, worth_cents? int4, answer? done/not_now/gone, answered_at? timestamptz, show_again_on? date

**roast**: **id**= uuid, roastery_id →roastery, roast_on date, cutoff_at timestamptz, pickup_from timestamptz, max_bags? int4, status= open/closed/roasted/cancelled, moved_from? date, roasted_at? timestamptz, roasted_by? text, created_at= timestamptz, roast_schedule_id? →roast_schedule, boxes_leave_at? timestamptz, is_extra= bool, move_reason? repair/illness/green_late/other, move_note? text, off_because? called_off/moved/not_planned, ask_again_at? timestamptz, pickup_was? timestamptz

**roast_batch**: **id**= uuid, roastery_id →roastery, product_id →product, roast_id? →roast, batch_number= int2, roasted_at timestamptz, green_lb numeric, roasted_lb numeric, comes_from= typed/file, external_id? text, note? text, weighed_by text, created_at= timestamptz, because? darker/scale/got_away, got_away= bool, was_green_lb? numeric, was_roasted_lb? numeric, corrected_at? timestamptz, corrected_by? text

**roast_began**: **roast_id** →roast, **coffee_id** uuid, roastery_id →roastery, grams int4, began_at timestamptz

**roast_extra_line**: **id**= uuid, roast_id →roast, product_id →product, grams int4, note? text, added_by text, created_at= timestamptz, place= website/wholesale/shelf, roasted_on? date, said_roasted_at? timestamptz

**roast_order**: **roastery_id** →roastery, **product_id** →product, place int2

**roast_product**: **roast_id** →roast, **product_id** →product

**roast_schedule**: **id**= uuid, roastery_id →roastery, weekday int2, cutoff_local time, cutoff_days_before= int2, pickup_days_after= int2, pickup_from_local= time, max_bags? int4, every_weeks= int2, first_on? date, boxes_leave_days_after= int2, boxes_leave_local? time

**roast_without**: **roast_id** →roast, **product_id** →product, set_by text, set_at timestamptz

**roasted_count**: **id**= uuid, roastery_id →roastery, product_variant_id →product_variant, counted_on date, bags int4, counted_by text

**roaster_machine**: **roastery_id** →roastery, name? text, largest_batch_lb numeric, smallest_batch_lb numeric, batches_an_hour= numeric, batches_a_day= int2, updated_at= timestamptz

**roastery**: **id**= uuid, slug text, name text, status= page_only/onboarding/active/paused/offboarded, stripe_account_id? text, payouts_enabled= bool, pickup_enabled= bool, ships= bool, free_shipping_threshold_cents? int4, timezone text, created_at= timestamptz, updated_at= timestamptz, market_id →market, pickup_proof= name/code, story? text, pickup_note? text, legal_name? text, legal_address? text, pause_reason? text, paused_at? timestamptz, paused_until? date, accepts_orders= bool, claimed_at? timestamptz, claimed_by? text, tax_account? text, held_because? license_ran_out/agreement_missing/details_unconfirmed/bank_missing/us, takes_orders= bool, link_name? text, pause_reminded_at? timestamptz, bank_last4? text, held_note? text, held_by? text, held_at? timestamptz, left_at? timestamptz, owner_since? timestamptz, rings_here= bool, roasts_late= bool, mail_comes_at? int2, printed_last? stickers/labels, printed_last_at? timestamptz, sticker_with_address? bool, shelf_counted_at? timestamptz, shelf_counted_by? text, sample_day? date, pause_changed_at? timestamptz

**roastery_agreement**: **id**= uuid, roastery_id →roastery, version →agreement_version, signed_by text, signed_name text, signed_title text, signed_at= timestamptz, fee_plan_id →fee_plan, fee_plan_months? int2

**roastery_alert**: **roastery_id** →roastery, **user_id** →auth_user, **topic** new_order_each/new_orders_daily/browser_sound/pickup_waiting/problem/monday_review/order_green/bank_low/batch_loss/tax_date/regular_quiet/green_price/season_dates/here/sold/question/forgotten/next_roast/new_order/happened/week/money/payout, enabled bool, updated_at= timestamptz

**roastery_fee_assignment**: **id**= uuid, roastery_id →roastery, fee_plan_id →fee_plan, starts_at timestamptz, ends_at? timestamptz, told_at? timestamptz, set_by? text

**roastery_follow**: **customer_id** →customer, **roastery_id** →roastery, roast_days= bool, new_coffee= bool, created_at= timestamptz

**roastery_license**: **id**= uuid, roastery_id →roastery, kind retail_food/wholesale_food/renewal_receipt/organic, number text, file_key text, valid_until? date, status= pending/approved/rejected, decided_note? text, decided_at? timestamptz, created_at= timestamptz

**roastery_member**: **roastery_id** →roastery, **user_id** →auth_user, role owner/manager/staff/accountant/device, created_at= timestamptz, sees_review= bool, answers_customers= bool

**roastery_notice**: **roastery_id** →roastery, given_by text, given_at= timestamptz, last_order_on date, remove_listing= bool, feedback? text, withdrawn_at? timestamptz, send_files= bool, by_us= bool, because? text

**sales_tax_rate**: **id**= uuid, region text, town text, kind groceries/general, rate_bps int4, valid_from date, source_url text, checked_on date, note? text

**sales_tax_rule**: **id**= uuid, region text, valid_from date, due_day int2, monthly_above_cents int4, quarterly_above_cents int4, on_time_discount_bps= int4, on_time_cap_cents= int4, marketplace_from_cents int4, source_url text, checked_on date, form_name= text, site_name= text, site_url= text, resale_form= text, form_lines= jsonb

**sales_total**: **id**= uuid, roastery_id →roastery, place counter/website/wholesale/other, what= coffee/drinks_and_food/goods, starts_on date, ends_on date, amount_cents int4, bags? int4, typed_by text, updated_at= timestamptz

**saved_address**: **id**= uuid, user_id →auth_user, label? text, recipient text, street text, unit? text, city text, region text, postal_code text, note? text, checked= ok/unit_missing/overruled/unknown, is_default= bool, created_at= timestamptz

**saved_answer**: **id**= uuid, about text, body text, times_used= int4, updated_at= timestamptz

**setup_quiet**: **roastery_id** →roastery, seen text, since date, letters= int2, last_letter_on? date

**shelf_bag**: **id**= uuid, user_id →auth_user, order_item_id? →order_item, product_id? →product, coffee_name text, roaster_name text, roasted_on date, grams int4, cups_left numeric, state= open/frozen/finished/given_away/taken_off, would_buy_again? bool, note? text, finished_at? timestamptz, created_at= timestamptz, counted_on date, frozen_on? date, frozen_days= int4

**shipment**: **id**= uuid, order_id →orders, carrier= text, service text, label_ref? text, tracking_number? text, grams? int4, postage_cents int4, postage_paid_by customer/roastery/platform, status= buying/label/in_transit/late/delivered/returning/returned/cancelled, expected_on? date, first_scan_at? timestamptz, delivered_at? timestamptz, return_reason? text, created_at= timestamptz, label_url? text, last_news? text, last_news_at? timestamptz, settled_at? timestamptz, length_in? numeric, width_in? numeric, height_in? numeric, heard_at? timestamptz, used_anyway_at? timestamptz

**shipping_estimate**: **roastery_id** →roastery, **up_to_grams** int4, price_cents int4, days_min int2, days_max int2, looked_up_on date

**shop_box**: **roastery_id** →roastery, **up_to_grams** int4, length_in numeric, width_in numeric, height_in numeric, typed_by? →auth_user, typed_at timestamptz

**shop_device**: **id**= uuid, roastery_id? →roastery, user_id? →auth_user, kind tablet/phone, platform ios/android, model text, code? text, code_until? timestamptz, secret_hash text, asked_at timestamptz, added_by? text, added_at? timestamptz, signed_out_at? timestamptz, signed_out_by? text, place? counter/roaster/packing/all, number= int2, when_here? until_tap/once/show/nothing, when_sold= once/show/nothing, prints_sold= bool, stays_on= bool, quiet_until? timestamptz, seen_at? timestamptz, battery? int2, is_charging? bool, version? text, can_ring? bool, sound_goes_to? text, is_behind= bool, told_silent_on? date, ring_asked_at? timestamptz, acts_for? →auth_user, acts_until? timestamptz

**shop_note**: **id**= uuid, roastery_id →roastery, key text, kind text, message text, about= jsonb, audience counter/leads/owner/everybody/one, user_id? →auth_user, title text, body= text, opens text, created_at timestamptz, ended_at? timestamptz

**shop_question**: **id**= uuid, problem_report_id →problem_report, roastery_id →roastery, asked_at= timestamptz, answer_by timestamptz, answer? mixed_up/still_here/was_here/no_answer, note? text, answered_by? text, answered_at? timestamptz

**shop_standing**: **roastery_id** →roastery, standing too_new/good/warned/behind/hidden, since date, stands= with_others/behind/hidden, counted_on date

**staff_invite**: **id**= uuid, roastery_id →roastery, email citext, role owner/manager/staff/accountant, token_hash text, invited_by text, expires_at timestamptz, accepted_at? timestamptz, created_at= timestamptz, taken_back_at? timestamptz

**store_change**: **id**= uuid, roastery_id →roastery, product_id? →product, import_ref text, kind price/sold_out/back/new_coffee/gone, here? jsonb, there jsonb, status= waiting/taken/not_now/outdated, decided_by? text, decided_at? timestamptz, found_at= timestamptz

**store_link**: **roastery_id** →roastery, kind= shopify_feed, url text, looks_every_night= bool, take_price_up_to_cents? int4, last_looked_at? timestamptz, last_error? text, created_at= timestamptz, silent_nights= int4

**stripe_customer**: **user_id** →auth_user, stripe_customer_id text, created_at= timestamptz

**stripe_day**: **day** date, lines int4, fees_cents int4, to_bank_cents int8, differences= jsonb, checked_at timestamptz, settled_at? timestamptz, settled_by? text, note? text

**subscription**: **id**= uuid, user_id →auth_user, roastery_id →roastery, product_variant_id →product_variant, quantity int4, grind= text, every_weeks int4, fulfillment pickup/shipping, address_id? →saved_address, payment_method_ref text, status= active/paused/stopped, paused_until? date, agreed_terms jsonb, agreed_at= timestamptz, stopped_at? timestamptz, name text, card_brand text, card_last4 text, anchor_on date, unit_cents int4, shipping_cents= int4, next_unit_cents? int4, next_shipping_cents? int4, next_after? date, paused_because? customer/card/coffee_gone/way/grind/address, stopped_because? customer/us/shop_left/coffee_gone

**subscription_turn**: **id**= uuid, subscription_id →subscription, roast_on? date, charge_at? timestamptz, status= planned/set_aside/card_failed/charged/skipped, told_at? timestamptz, order_id? →orders, planned_on date, roast_id? →roast, tell_at? timestamptz, checkout_id? →checkout, round= int4, because? customer/card/sold_out/no_roast/roast_full/shop_away/too_late/paused/stopped

**supplier**: **id**= uuid, roastery_id →roastery, name text, contact? text, email? citext, lead_days= int2, pay_when= on_order/on_arrival/net_15/net_30, created_at= timestamptz

**support_access**: **id**= uuid, roastery_id →roastery, granted_by text, granted_at= timestamptz, until_at timestamptz, revoked_at? timestamptz

**support_message**: **id**= int8, thread_id →support_thread, author customer/us/roastery, author_id? text, body text, created_at= timestamptz

**support_thread**: **id**= uuid, user_id? →auth_user, email? citext, order_id? →orders, roastery_id? →roastery, about text, status= open/answered/closed, created_at= timestamptz, problem_report_id? →problem_report, solved_at? timestamptz, was_all_right? bool, last_line_at= timestamptz

**switch**: **key** text, enabled bool, value? text, changed_by= text, changed_at= timestamptz

**taste_answer**: **order_item_id** →order_item, roastery_id →roastery, product_id →product, user_id? text, again bool, because? too_sour/too_bitter/too_dark/too_light/tasted_old, answered_at= timestamptz, note? text

**taste_profile**: **user_id** →auth_user, flavor_family? fruity_bright/chocolate_nutty/bold_dark, brew_method? pour_over/espresso/french_press/cold_brew, bag_lasts_days? int4, updated_at= timestamptz

**tax_aside**: **id**= uuid, roastery_id →roastery, kind put_aside/paid, on_date date, amount_cents int4, for_due_date? date, added_by text, created_at= timestamptz

**tax_filing**: **id**= uuid, roastery_id →roastery, period_start date, period_end date, due_on date, sheet jsonb, filed_on? date, paid_cents? int4, confirmation? text

**tax_form_rule**: **region** text, **from_year** int4, above_cents int4, payments int4, source text, checked_on date

**tax_year**: **roastery_id** →roastery, **year** int2, miles? int4, home_office_sqft? int4, sent_at? timestamptz

**terms_change**: **starts_on** date, id= uuid, changes _text, told_at timestamptz, added_by text

**timeline_note**: **id**= uuid, roastery_id →roastery, on_date date, about weather/price/event/holiday/broken/other, body text, every_year= bool, added_by text, created_at= timestamptz

**told**: **who** text, **about** text, roastery_id? →roastery, told_on date

**trouble**: **id**= int8, what text, at= timestamptz

**upload**: **id**= uuid, key text, kind problem/evidence/coffee/shop/license/receipt/certificate, sent_by text, roastery_id? →roastery, created_at= timestamptz, used_at? timestamptz

**waitlist**: **id**= uuid, kind listing_opens/product_back/roastery_back/area_opens/region_ships/search_match/home_roaster, listing_id? →listing, product_id? →product, roastery_id? →roastery, query? text, email citext, created_at= timestamptz, notified_at? timestamptz, market_id? →market

**wallet_card**: **id**= uuid, order_id →orders, wallet apple/google, said? text, changed_at timestamptz, turns_at? timestamptz, ended_at? timestamptz, created_at timestamptz

**wallet_phone**: **card_id** →wallet_card, **device** text, address text, created_at timestamptz

**web_link**: **token_hash** text, user_id →auth_user, session_id →auth_session, path text, ends_at? timestamptz, until timestamptz, used_at? timestamptz

**weekly_review**: **roastery_id** →roastery, **week_start** date, **edition**= int2, numbers jsonb, missing= _text, prepared_at= timestamptz, opened_at? timestamptz, finished_at? timestamptz

**wholesale_account**: **id**= uuid, roastery_id →roastery, company_id →company, status asked/open/declined/closed, brought_by roastery/eightblocks, pays here/month/delivery, pay_days? int4, first_bps int4, later_bps int4, first_until? date, certificate_from? date, certificate_key? text, note? text, asked_words? text, asked_at timestamptz, opened_at? timestamptz, ended_at? timestamptz, told_end_of? date

**wholesale_bill**: **id**= uuid, number= text, company_id →company, roastery_id? →roastery, month? text, status open/due/on_its_way/paid/void, issued_on? date, due_on date, payment_id? text, payment_try= int4, on_its_way_at? timestamptz, paid_at? timestamptz, paid_with? card/bank/outside, reminded_at? timestamptz, reminders= int4, created_at timestamptz, paying_since? timestamptz

**wholesale_bill_part**: **bill_id** →wholesale_bill, **roastery_id** →roastery, coffee_cents int4, tax_cents int4, our_tax_cents int4, fee_cents int4, card_fee_cents int4

**wholesale_coffee**: **id**= uuid, roastery_id →roastery, product_id? →product, name text, price_cents? int4, only_account_id? →wholesale_account, sort_order= int4, created_at timestamptz, removed_at? timestamptz, roast_place? int2

**wholesale_credit**: **id**= uuid, order_id →wholesale_order, roastery_id →roastery, company_id →company, coffee_cents int4, tax_cents int4, fee_cents= int4, because text, bill_id? →wholesale_bill, given_by text, given_at timestamptz

**wholesale_customer**: **id**= uuid, roastery_id →roastery, name text, email? citext, sells_it_on= bool, resale_certificate= missing/asked/have, certificate_from? date, certificate_key? text, created_at= timestamptz

**wholesale_order**: **id**= uuid, number= text, account_id →wholesale_account, roastery_id →roastery, company_id →company, kind order/regular/event/sample, status asked/placed/out/cancelled/declined, regular_id? →wholesale_regular, planned_on? date, roast_id? →roast, roast_on? date, open_until? timestamptz, gets_there delivery/shipping/pickup, goes_out_on? date, grind text, ship_to jsonb, event_on? date, people? int4, words? text, coffee_cents int4, tax_bps int4, tax_cents int4, tax_filed_by roastery/eightblocks, fee_bps int4, fee_cents= int4, placed_by? text, placed_at? timestamptz, told_at? timestamptz, out_at? timestamptz, tracking? text, ended_at? timestamptz, ended_by? company/roastery/clock, because? text, bill_id? →wholesale_bill, created_at timestamptz, asked_out_at? timestamptz, taken_out= jsonb

**wholesale_order_line**: **id**= int8, order_id →wholesale_order, coffee_id →wholesale_coffee, product_id? →product, name text, bags int4, grams int4, price_cents int4, roasted_on? date, said_roasted_at? timestamptz, made_in? →roast, stop_id? →batch_stop

**wholesale_own_price**: **account_id** →wholesale_account, **coffee_id** →wholesale_coffee, roastery_id →roastery, price_cents int4

**wholesale_regular**: **id**= uuid, account_id →wholesale_account, roastery_id →roastery, company_id →company, every_weeks int2, anchor_on date, status= active/paused/stopped, paused_until? date, created_at timestamptz, stopped_at? timestamptz

**wholesale_regular_line**: **regular_id** →wholesale_regular, **coffee_id** →wholesale_coffee, bags int4

**wholesale_shop**: **roastery_id** →roastery, takes_new bool, delivers_miles? int4, ships bool, pickup bool, samples bool, how_to_pay? text, first_bps int4, later_bps int4, first_months int4, agreed_by text, agreed_at timestamptz, updated_at timestamptz

**wholesale_taxed**: **wholesale_customer_id** →wholesale_customer, roastery_id →roastery, **period_start** date, amount_cents int4, typed_by text
