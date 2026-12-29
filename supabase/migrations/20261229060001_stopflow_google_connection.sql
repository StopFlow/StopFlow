-- Only the private pilot function can use a confirmed, encrypted association.
-- The interactive OAuth handoff remains in the existing short-lived table.
begin;
create table private.rc_google_connection (
  actor uuid primary key references auth.users(id) on delete cascade,
  attempt text not null unique check (attempt ~ '^[0-9a-f]{64}$'),
  sealed text not null check (length(sealed) between 40 and 32768)
);
alter table private.rc_google_connection enable row level security;
create policy no_client_access on private.rc_google_connection
  as restrictive for all to public using (false) with check (false);
revoke all on private.rc_google_connection from public, anon, authenticated, service_role;
comment on table private.rc_google_connection is 'One encrypted Google authorization per pilot user. No reviews or replies.';
commit;
