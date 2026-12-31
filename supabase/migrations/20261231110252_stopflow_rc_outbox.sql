-- Per-message approvals. No raw customer content or access tokens.
create table private.rc_outbox (
 id uuid primary key default gen_random_uuid(),
 actor uuid not null references auth.users(id) on delete cascade,
 channel text not null check(channel in ('google','facebook')),
 target text check(target ~ '^[0-9a-f]{64}$'), payload text,
 state text not null check(state in ('waiting','sending','published','pending','rejected','changed','uncertain','denied','quota','cancelled','expired')),
 approved_at timestamptz not null default clock_timestamp(),
 due timestamptz, finished timestamptz, expires timestamptz,
 spacing int check(spacing in (5,10,15,30,60)),
 check ((state in ('waiting','sending')) = (payload is not null)),
 check (payload is null or (target is not null and spacing is not null and due is not null and expires is not null))
);
create unique index rc_outbox_unique on private.rc_outbox(target) where payload is not null;
create index rc_outbox_due on private.rc_outbox(due) where payload is not null;
create index rc_outbox_actor on private.rc_outbox(actor,approved_at desc);
create table private.rc_outbox_gate(
 singleton boolean primary key default true check(singleton),
 paused boolean not null default false,
 next_at timestamptz not null default now(), pulse bytea, pulse_until timestamptz, seen timestamptz
);
insert into private.rc_outbox_gate(singleton) values(true);
alter table private.rc_outbox enable row level security;
alter table private.rc_outbox_gate enable row level security;
create policy no_direct_access on private.rc_outbox as restrictive for all to public using(false) with check(false);
create policy no_direct_access on private.rc_outbox_gate as restrictive for all to public using(false) with check(false);
revoke all on private.rc_outbox,private.rc_outbox_gate from public,anon,authenticated,service_role;

