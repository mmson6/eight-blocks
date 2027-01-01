-- Every link between two tables has an index from now on. When a row goes, PostgreSQL looks for it in each table that points to it, and a
-- question that follows a link the other way does the same. Without an index both read that table from the first row to the last. Of 324
-- links 90 had none, and 35 had one that knew only some of the rows. The others here are for questions that the app asks often. They were
-- found with every table full and all questions that the tests ask. `packages/adapters/test/schema.test.ts` finds the next link without one.

-- Coffees and their pages
create index product_photo_product_idx on product_photo (product_id, sort_order);
create index product_set_item_product_idx on product_set_item (product_id);
create index product_organic_paper_idx on product (organic_paper_id) where organic_paper_id is not null;
create index product_variant_ready_idx on product_variant (ready_roasted_on) where ready_roasted_on is not null;
create index price_change_variant_idx on price_change (product_variant_id);
create index store_change_product_idx on store_change (product_id) where product_id is not null;
create index store_change_roastery_idx on store_change (roastery_id);
create index announcement_product_idx on announcement (product_id) where product_id is not null;

-- Roasts
create index closure_roastery_idx on closure (roastery_id, ends_on);
create index roast_schedule_idx on roast (roast_schedule_id) where roast_schedule_id is not null;
create index roast_product_product_idx on roast_product (product_id);
create index roast_without_product_idx on roast_without (product_id);
create index roast_extra_line_product_idx on roast_extra_line (product_id);
create index roast_order_product_idx on roast_order (product_id);
create index roast_batch_roast_idx on roast_batch (roast_id) where roast_id is not null;
create index roast_batch_coffee_idx on roast_batch (product_id);
create index batch_in_work_roastery_idx on batch_in_work (roastery_id);
create index batch_in_work_product_idx on batch_in_work (product_id) where product_id is not null;

-- Orders
create index orders_placed_idx on orders (placed_at) where status <> 'draft';
create index orders_test_idx on orders (created_at) where is_test;
create index orders_new_bag_idx on orders (replaces_report_id) where replaces_report_id is not null;
create index order_choice_order_idx on order_choice (order_id, created_at);
create index checkout_paid_idx on checkout (paid_at desc) where paid_at is not null;
create index checkout_open_idx on checkout (created_at) where status = 'open';
create index arrival_roastery_idx on arrival (roastery_id);
create index live_order_phone_idx on live_order (device_id) where device_id is not null;
create index live_order_guest_phone_idx on live_order (guest_phone_id) where guest_phone_id is not null;
create index shipment_tracking_idx on shipment (tracking_number) where tracking_number is not null;
create index carrier_pickup_roastery_idx on carrier_pickup (roastery_id);

-- What goes wrong
create index problem_report_item_idx on problem_report (order_item_id) where order_item_id is not null;
create index refund_report_idx on refund (problem_report_id) where problem_report_id is not null;
create index refund_postage_idx on refund (postage_payment_id) where postage_payment_id is not null;
create index batch_stop_day_idx on batch_stop (roasted_on);
create index batch_stop_product_idx on batch_stop (product_id, roasted_on);
create index batch_stop_roastery_idx on batch_stop (roastery_id, stopped_at);
create index batch_stop_order_order_idx on batch_stop_order (order_id);
create index batch_stop_step_roastery_idx on batch_stop_step (roastery_id);
create index bank_dispute_checkout_idx on bank_dispute (checkout_id);
create index bank_dispute_order_idx on bank_dispute (order_id) where order_id is not null;
create index own_problem_product_idx on own_problem (product_id) where product_id is not null;
create index concern_report_roastery_idx on concern_report (roastery_id);

-- Money
create index journal_entry_when_idx on journal_entry (occurred_at, id);
create index order_transfer_roastery_idx on order_transfer (roastery_id);
create index promo_redemption_rule_idx on promo_redemption (promo_rule_id);
create index promo_redemption_roastery_idx on promo_redemption (roastery_id);
create index promo_rule_market_idx on promo_rule (market_id) where market_id is not null;
create index promo_rule_roastery_idx on promo_rule (roastery_id) where roastery_id is not null;
create index roastery_fee_assignment_plan_idx on roastery_fee_assignment (fee_plan_id);
create index roastery_agreement_plan_idx on roastery_agreement (fee_plan_id);
create index roastery_agreement_version_idx on roastery_agreement (version);

-- People, and what we tell them
create index auth_user_lower_email_idx on auth_user (lower(email));
create index customer_roastery_link_roastery_idx on customer_roastery_link (roastery_id, first_touch_at);
create index roastery_follow_roastery_idx on roastery_follow (roastery_id);
create index email_follow_email_idx on email_follow (email);
create index email_off_roastery_idx on email_off (roastery_id) where roastery_id is not null;
create index told_roastery_idx on told (roastery_id) where roastery_id is not null;
create index message_sent_ref_idx on message_sent (provider_ref) where provider_ref is not null;
create index message_sent_recipient_idx on message_sent (lower(recipient));
create index support_thread_roastery_idx on support_thread (roastery_id) where roastery_id is not null;
create index waitlist_market_idx on waitlist (market_id);
create index waitlist_product_idx on waitlist (product_id) where product_id is not null;
create index waitlist_roastery_idx on waitlist (roastery_id) where roastery_id is not null;
create index shelf_bag_product_idx on shelf_bag (product_id);
create index brew_log_bag_idx on brew_log (shelf_bag_id);
create index taste_answer_coffee_idx on taste_answer (product_id);
create index web_link_user_idx on web_link (user_id);
create index web_link_session_idx on web_link (session_id);
create index subscription_address_idx on subscription (address_id) where address_id is not null;
create index subscription_variant_idx on subscription (product_variant_id);

-- A shop and its team
create index staff_invite_roastery_idx on staff_invite (roastery_id);
create index ownership_transfer_roastery_idx on ownership_transfer (roastery_id);
create index opening_check_roastery_idx on opening_check (roastery_id);
create index roastery_license_roastery_idx on roastery_license (roastery_id, created_at);
create index roastery_alert_user_idx on roastery_alert (user_id);
create index phone_alert_user_idx on phone_alert (user_id);
create index shop_note_user_idx on shop_note (user_id);
create index shop_box_user_idx on shop_box (typed_by) where typed_by is not null;
create index shop_device_person_idx on shop_device (acts_for) where acts_for is not null;
create index calendar_feed_user_idx on calendar_feed (user_id);
create index calendar_feed_roastery_idx on calendar_feed (roastery_id);
create index upload_roastery_idx on upload (roastery_id) where roastery_id is not null;
create index connection_roastery_idx on connection (roastery_id);
create index listing_report_listing_idx on listing_report (listing_id);
create index listing_suggestion_listing_idx on listing_suggestion (listing_id) where listing_id is not null;
create index page_change_listing_idx on page_change (listing_id);
create index prepared_shop_listing_idx on prepared_shop (listing_id);

-- The numbers of an owner
create index sales_total_roastery_idx on sales_total (roastery_id, ends_on);
create index bag_cost_roastery_idx on bag_cost (roastery_id);
create index bank_line_roastery_idx on bank_line (roastery_id);
create index business_file_connection_idx on business_file (connection_id) where connection_id is not null;
create index coffee_loss_roastery_idx on coffee_loss (roastery_id);
create index coffee_made_of_roastery_idx on coffee_made_of (roastery_id);
create index coffee_not_sold_product_idx on coffee_not_sold (product_id) where product_id is not null;
create index expense_regular_cost_idx on expense (regular_cost_id) where regular_cost_id is not null;
create index goal_roastery_idx on goal (roastery_id);
create index green_count_roastery_idx on green_count (roastery_id);
create index green_lot_supplier_idx on green_lot (supplier_id) where supplier_id is not null;
create index green_purchase_receipt_idx on green_purchase (receipt_id) where receipt_id is not null;
create index imported_order_file_idx on imported_order (business_file_id) where business_file_id is not null;
create index imported_order_line_product_idx on imported_order_line (product_id) where product_id is not null;
create index imported_order_line_roastery_idx on imported_order_line (roastery_id);
create index plan_event_product_idx on plan_event (product_id) where product_id is not null;
create index receipt_roastery_idx on receipt (roastery_id, created_at);
create index regular_message_customer_idx on regular_message (own_customer_id) where own_customer_id is not null;
create index regular_message_user_idx on regular_message (user_id) where user_id is not null;
create index roasted_count_roastery_idx on roasted_count (roastery_id);

-- Cafés and offices
create index wholesale_order_roastery_idx on wholesale_order (roastery_id, created_at);
create index wholesale_order_account_idx on wholesale_order (account_id);
create index wholesale_order_line_product_idx on wholesale_order_line (product_id) where product_id is not null;
create index wholesale_order_line_stop_idx on wholesale_order_line (stop_id) where stop_id is not null;
create index wholesale_bill_roastery_idx on wholesale_bill (roastery_id) where roastery_id is not null;
create index wholesale_credit_bill_idx on wholesale_credit (bill_id) where bill_id is not null;
create index wholesale_credit_roastery_idx on wholesale_credit (roastery_id);
create index wholesale_regular_account_idx on wholesale_regular (account_id);
create index wholesale_regular_line_coffee_idx on wholesale_regular_line (coffee_id);
create index wholesale_own_price_coffee_idx on wholesale_own_price (coffee_id);
create index wholesale_own_price_roastery_idx on wholesale_own_price (roastery_id);
create index wholesale_coffee_product_idx on wholesale_coffee (product_id) where product_id is not null;
create index wholesale_coffee_account_idx on wholesale_coffee (only_account_id) where only_account_id is not null;
create index wholesale_taxed_roastery_idx on wholesale_taxed (roastery_id);
create index cafe_batch_coffee_idx on cafe_batch (coffee_id);
create index company_invite_company_idx on company_invite (company_id);
create index company_invite_shop_idx on company_invite (from_shop) where from_shop is not null;

-- These knew only the open ones. There are few rows for each shop, person or order, so one index for all of them does both.
drop index access_request_open_idx;
create index access_request_roastery_idx on access_request (roastery_id);
drop index checkout_guest_email_idx;
create index checkout_guest_email_idx on checkout (guest_email) where guest_email is not null;
drop index green_lot_roastery_idx;
create index green_lot_roastery_idx on green_lot (roastery_id);
drop index green_purchase_waiting_idx;
create index green_purchase_roastery_idx on green_purchase (roastery_id);
drop index its_me_open_idx;
create index its_me_user_idx on its_me (user_id);
drop index listing_neighborhood_idx;
create index listing_neighborhood_idx on listing (neighborhood_id) where neighborhood_id is not null;
drop index live_order_open_idx;
create index live_order_order_idx on live_order (order_id);
drop index wholesale_regular_shop_idx;
create index wholesale_regular_roastery_idx on wholesale_regular (roastery_id);
drop index regular_cost_running_idx;
create index regular_cost_roastery_idx on regular_cost (roastery_id);
drop index shop_device_shop_idx;
create index shop_device_roastery_idx on shop_device (roastery_id);
drop index shop_question_roastery_idx;
create index shop_question_roastery_idx on shop_question (roastery_id, asked_at);
drop index subscription_roastery_idx;
create index subscription_roastery_idx on subscription (roastery_id);
drop index subscription_turn_roast_idx;
create index subscription_turn_roast_idx on subscription_turn (roast_id) where roast_id is not null;
drop index support_access_live_idx;
create index support_access_roastery_idx on support_access (roastery_id, until_at);
drop index wholesale_credit_waits_idx;
create index wholesale_credit_company_idx on wholesale_credit (company_id, roastery_id);
drop index wholesale_regular_company_idx;
create index wholesale_regular_company_idx on wholesale_regular (company_id);

-- What the lock screens ask each minute has two reasons, and the index knew only one of them.
drop index live_order_turns_idx;
create index live_order_turns_idx on live_order (turns_at) where ended_at is null or said is not null;

-- Two that only repeat another one.
drop index audit_log_newest_idx;
drop index neighborhood_market_idx;
