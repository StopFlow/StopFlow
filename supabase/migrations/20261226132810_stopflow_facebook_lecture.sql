-- Pilot only. No Graph content, user profile or plaintext credentials.
-- Access through the two dedicated server handlers, never via PostgREST.
create table private.rc_fb_config (
  singleton boolean primary key default true check (singleton),
  app_id text not null check (app_id ~ '^[0-9]{6,24}$'),
  config_id text not null check (config_id ~ '^[0-9]{6,24}$'),
  expected_name text not null check (length(expected_name) between 2 and 180),
  pinned_page text check (pinned_page ~ '^[0-9]{4,24}$')
);
create table private.rc_fb_pending (
  actor uuid primary key references public.profiles(id) on delete cascade,
  session_id uuid not null,
  challenge text not null unique check (challenge ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  stage text not null check (stage in ('waiting','denied','returned','checking','confirm')),
  sealed text check (length(sealed) between 38 and 18000),
  page_id text check (page_id ~ '^[0-9]{4,24}$'),
  check ((stage in ('returned','confirm')) = (sealed is not null)),
  check ((stage = 'confirm') = (page_id is not null))
);
create table private.rc_fb_links (
  actor uuid primary key references public.profiles(id) on delete cascade,
  link_id uuid not null default gen_random_uuid(),
  page_id text not null check (page_id ~ '^[0-9]{4,24}$'),
  sealed text not null check (length(sealed) between 38 and 18000),
  linked_at timestamptz not null default now(),
  last_attempt timestamptz
);
alter table private.rc_fb_config enable row level security;
alter table private.rc_fb_pending enable row level security;
alter table private.rc_fb_links enable row level security;
revoke all on private.rc_fb_config, private.rc_fb_pending, private.rc_fb_links
  from public, anon, authenticated, service_role;
