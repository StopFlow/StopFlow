-- A claim is a one-way fingerprint of a review revision. No review, reply,
-- account name or Google identifier is stored here. Expired claims are reusable.
create table private.rc_google_reply_guard (
  fingerprint text primary key check (fingerprint ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null
);
alter table private.rc_google_reply_guard enable row level security;
create policy no_client_access on private.rc_google_reply_guard
  as restrictive for all to public using (false) with check (false);
revoke all on private.rc_google_reply_guard from public, anon, authenticated, service_role;
comment on table private.rc_google_reply_guard is 'Short-lived duplicate protection. No Google content.';
