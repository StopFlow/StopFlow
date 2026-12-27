-- One ephemeral check per existing opaque key, in the same order. No content.
-- The old reader can keep writing while the pilot rolls out.
alter table private.rc_fb_overview
  add column reply_checks text[] check (
    cardinality(reply_checks) <= 30
    and reply_checks <@ array['page','clear','unverified']::text[]
  );
