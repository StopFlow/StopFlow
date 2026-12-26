-- Existing authorizations keep read-only access. No Facebook content or reply text is stored.
alter table private.rc_fb_links add column replies boolean not null default false;
alter table private.rc_fb_pending add column upgrade_from uuid;

-- One disposition for the Page across admins, sessions and token renewals.
create table private.rc_fb_replies (
  target text primary key check (target ~ '^[0-9a-f]{64}$'),
  actor uuid not null,
  state text not null check (state in ('sending','published','unknown','handled','manual','refused')),
  changed_at timestamptz not null default clock_timestamp()
);
alter table private.rc_fb_replies enable row level security;
revoke all on private.rc_fb_replies from public, anon, authenticated, service_role;

-- Replace the previous window on each successful read, and forget it on disconnect.
-- The last window contains at most 30 opaque keys. Null indicates an unavailable collection.
create table private.rc_fb_overview (
  actor uuid primary key references private.rc_fb_links(actor) on delete cascade,
  checked_at timestamptz not null,
  targets text[] not null check (cardinality(targets) <= 30),
  reviews int check (reviews between 0 and 10),
  comments int check (comments between 0 and 20),
  incomplete boolean not null default false,
  check (reviews is not null or comments is not null)
);
alter table private.rc_fb_overview enable row level security;
revoke all on private.rc_fb_overview from public, anon, authenticated, service_role;
