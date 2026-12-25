-- Test data for timings, never for a real database. 3 markets, 2,000 roasteries, 120,000 sizes, 400,000 checkouts, 600,000 orders,
-- and two years of an owner's numbers for every roastery.
set session_replication_role = replica;  -- no triggers while loading
insert into market (slug, name, timezone, center_lat, center_lng) values ('m2','M2','America/Chicago',43,-87.9),('m3','M3','America/Denver',39.7,-105);
create temp table m as select id, row_number() over (order by slug) n from market;
create table t_roastery as select gen_random_uuid() id, g n from generate_series(1,2000) g;
insert into roastery (id, market_id, timezone, slug, name, status) select r.id, m.id, 'America/Chicago', 'r'||r.n, 'Roastery '||r.n, 'active' from t_roastery r join m on m.n = 1 + r.n % 3;
insert into roastery_member (roastery_id, user_id, role) select id, 'owner'||n, 'owner' from t_roastery union all select id, 'staff'||n, 'staff' from t_roastery union all select id, 'acc'||n, 'accountant' from t_roastery;
create table t_product as select gen_random_uuid() id, r.id roastery_id, r.n rn, g n from t_roastery r, generate_series(1,20) g;
insert into product (id, roastery_id, slug, name, status, flavor_family) select id, roastery_id, 'p'||n, 'Coffee '||n, 'published', 'bold_dark' from t_product;
create table t_variant as select gen_random_uuid() id, p.id product_id, p.rn, (p.n-1)*3+g n from t_product p, generate_series(1,3) g;
insert into product_variant (id, product_id, size_label, grams, price_cents) select id, product_id, 'S'||n, 340, 1800 from t_variant;
create table t_checkout as select gen_random_uuid() id, g n, 'user'||(1+(g::bigint*7919)%100000) uid, timestamptz '2025-04-15' + (g * interval '157 seconds') at_ from generate_series(1,400000) g;
insert into checkout (id, user_id, status, total_cents, created_at, paid_at) select id, uid, case when n%50=0 then 'expired' else 'paid' end, 4000, at_, case when n%50=0 then null else at_ end from t_checkout;
create table t_order as select gen_random_uuid() id, c.id checkout_id, c.n, c.uid, c.at_, 1+((c.n*31+k*977)%2000) rn, k from t_checkout c, generate_series(1,2) k where k=1 or c.n%2=0;
insert into orders (id, checkout_id, roastery_id, user_id, number, fulfillment, subtotal_cents, tax_cents, tax_rate_bps, total_cents, acquisition, order_seq, fee_bps, fee_cents, fee_snapshot, status, placed_at, fulfilled_at, created_at)
 select o.id, o.checkout_id, r.id, o.uid, 'M-'||o.n||'-'||o.k, 'pickup', 2200, 33, 150, 2233, 'platform','repeat',1000,220,'{}', case when o.n%50=0 then 'draft' else 'fulfilled' end, case when o.n%50=0 then null else o.at_ end, case when o.n%50=0 then null else o.at_ + interval '3 days' end, o.at_
 from t_order o join t_roastery r on r.n=o.rn;
insert into order_item (order_id, product_variant_id, name_snapshot, unit_price_cents, quantity) select o.id, v.id, 'Coffee', 2200, 1 from t_order o join t_variant v on v.rn=o.rn and v.n=1+(o.n%60);
insert into order_transfer (order_id, roastery_id, amount_cents, card_fee_cents, released_at) select o.id, r.id, 1900, 85, o.at_ + interval '3 days' from t_order o join t_roastery r on r.n=o.rn where o.n%50<>0;
insert into refund (order_id, amount_cents, undoes_sale, coffee_cents, tax_cents, reason, statement_by, created_by, created_at) select id, 2233, n%200=1, 2200, 33, 'problem', at_::date+20, 'rule', at_ + interval '6 days' from t_order where n%100=1;
insert into sales_total (roastery_id, place, starts_on, ends_on, amount_cents, typed_by) select r.id, p, date '2025-04-14'+7*w, date '2025-04-14'+7*w+6, 90000, 'owner' from t_roastery r, unnest(array['counter','website','wholesale']) p, generate_series(0,103) w;
insert into expense (roastery_id, paid_on, paid_to, category, amount_cents, added_by) select r.id, date '2025-04-15'+2*g, 'Somebody', (array['rent','green','repairs','power_gas'])[1+g%4], 12000, 'owner' from t_roastery r, generate_series(1,365) g;
insert into weekly_review (roastery_id, week_start, numbers) select r.id, date '2025-04-14'+7*w, '{"kept":100700}' from t_roastery r, generate_series(0,103) w;
create table t_imp as select gen_random_uuid() id, r.id roastery_id, g n from t_roastery r, generate_series(1,600) g;
insert into imported_order (id, roastery_id, place, external_id, sold_at, amount_cents) select id, roastery_id, 'website', 'X'||n, timestamptz '2025-04-15' + n*interval '29 hours', 4400 from t_imp;
set session_replication_role = default;
drop table t_product, t_checkout, t_imp;
analyze;
