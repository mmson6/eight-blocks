-- 0060_nothing_that_nobody_reads.sql
-- These columns were planned, and no page, message or job ever read them. What nobody reads is not kept, least of all about a person:
-- where a visitor of a page came from, whether somebody takes milk, a ZIP code beside the addresses.
-- `packages/adapters/test/columns.test.ts` finds the next one.
alter table customer_profile drop column default_postal_code;
alter table notify_request drop column marketing_consent;
alter table taste_profile drop column with_milk;
alter table roastery_follow drop column favorite;
alter table listing_event
  drop column utm_source,
  drop column target_roastery_id,
  drop column referrer_host;
alter table listing_claim drop column license_id;
alter table imported_order drop column import_job_id;
alter table product drop column season_ends_on;           -- `on_sale_until` says it
alter table product_variant drop column sku;
alter table orders drop column promo_snapshot;            -- the cents stand in `discount_cents`, the rule in `promo_redemption`
alter table promo_rule
  drop column funded_by,
  drop column display;
alter table tax_year drop column tax_paid_cents;
