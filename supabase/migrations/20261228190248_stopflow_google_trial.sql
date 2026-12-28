-- Staging area for one short, interactive Google trial per Direction session.
-- No review, reply, customer, refresh token or permanent Google connection.
begin;
create unlogged table private.rc_google_trial (
  session_id uuid primary key,
  actor uuid not null,
  challenge text not null unique check (challenge ~ '^[0-9a-f]{64}$'),
  attempt text not null unique check (attempt ~ '^[0-9a-f]{64}$'),
  stage text not null check (stage in ('waiting','denied','returned','exchanging','choose','confirm','connected')),
  sealed text not null check (length(sealed) <= 32768),
  expires_at timestamptz not null,
  check (expires_at <= now() + interval '1 hour')
);
alter table private.rc_google_trial enable row level security;
revoke all on private.rc_google_trial from public, anon, authenticated, service_role;
comment on table private.rc_google_trial is 'Transient encrypted Google OAuth material only. Private to the pilot functions.';
commit;
