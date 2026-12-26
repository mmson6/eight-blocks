-- 0036_second_city.sql
-- "Choose your city" (Web 12.11). A planned city is ours alone until we say that it is coming.

alter table market add column announced_at timestamptz;
