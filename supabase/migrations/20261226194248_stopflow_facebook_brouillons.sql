-- One conservative cent per opt-in. No text, customer identifier or response is recorded.
create table private.rc_fb_ai_slots (
  request_id uuid primary key,
  actor uuid not null,
  period date not null,
  reserved_at timestamptz not null default clock_timestamp()
);
create index rc_fb_ai_slots_period on private.rc_fb_ai_slots(period);
alter table private.rc_fb_ai_slots enable row level security;
revoke all on private.rc_fb_ai_slots from public, anon, authenticated, service_role;
