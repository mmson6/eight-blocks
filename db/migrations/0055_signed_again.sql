-- 0055_signed_again.sql
-- A roastery is sold, or a shop that had left comes back, and its owner signs the agreement. The one before had signed the same version, and
-- the database allowed each version once for a shop: the new owner could not sign, so the shop could not sell. Every signature stays, because
-- it is a proof, and one of them counts.
alter table roastery_agreement drop constraint roastery_agreement_roastery_id_version_key;
create index roastery_agreement_shop_idx on roastery_agreement (roastery_id, signed_at desc);

-- The signature of the present owner, for the present time here. No row: they still have to sign.
create function signature_that_counts(p_roastery uuid) returns setof roastery_agreement
  language sql stable
  set search_path = public, pg_temp
  as $$
    select g.* from roastery_agreement g join roastery r on r.id = g.roastery_id
    where g.roastery_id = p_roastery
      and g.signed_at >= coalesce(r.left_at, '-infinity')
      and g.signed_at >= coalesce(
        (select max(t.accepted_at) from ownership_transfer t where t.roastery_id = r.id), '-infinity')
    order by g.signed_at desc limit 1
  $$;
