-- Only for the StopFlow pilot. Keep the existing phone intake, reservations and customer records untouched.
create table sf_voice.followups (
  call_id uuid primary key,
  state text not null check (state in ('done','todo')),
  memo text not null default '' check (char_length(memo)<=600),
  revision integer not null check(revision>0),
  changed_by uuid not null,
  changed_at timestamptz not null default now()
);
alter table sf_voice.followups enable row level security;
revoke all on sf_voice.followups from public, anon, authenticated;

create function public.pilot_teo(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $teo$
declare
  actor uuid:=auth.uid();
  entry sf_voice.followups;
  venue constant uuid:='a42003e4-355c-5106-aff1-a61653a79beb';
  outdata jsonb;
  rev integer;
begin
  if actor is null or not private.is_admin() or not exists (
    select from public.reservation_memberships m where m.profile_id=actor and m.active
      and m.establishment_id=venue and m.can_view_bookings and m.can_manage_bookings
  ) then raise insufficient_privilege; end if;
  if p_action='access' then return jsonb_build_object('allowed',true); end if;
  if p_action='read' and jsonb_typeof(p_data)='array' and jsonb_array_length(p_data)<=64 then
    -- A receipt is internal. Do not return the fingerprint, contact details or booking id.
    select coalesce(jsonb_object_agg(c.id::text, jsonb_strip_nulls(jsonb_build_object(
      'state',f.state,'revision',f.revision,'memo',f.memo,'changedAt',f.changed_at,
      'booking',b.status,'covers',b.covers,'start',b.starts_at,'customer',left(b.contact_name,74)
    ))),'{}'::jsonb) into outdata
    from jsonb_to_recordset(p_data) as c(id uuid,receipt text)
    left join sf_voice.followups f on f.call_id=c.id
    left join sf_voice.requests q on q.call_key=c.receipt and length(c.receipt)=64
    left join public.reservation_bookings b on b.id=q.booking_id and b.establishment_id=venue
    where c.id is not null and (f.call_id is not null or b.id is not null);
    return outdata;
  end if;
  if p_action='save' and jsonb_typeof(p_data)='object' and p_data->>'state' in ('done','todo')
    and p_data->>'revision' ~ '^[0-9]{1,9}$' and char_length(coalesce(p_data->>'memo',''))<=600 then
    rev:=(p_data->>'revision')::integer;
    if rev=0 then
      insert into sf_voice.followups(call_id,state,memo,changed_by,revision)
        values((p_data->>'id')::uuid,p_data->>'state',trim(coalesce(p_data->>'memo','')),actor,1)
        on conflict (call_id) do nothing returning * into entry;
    else
      update sf_voice.followups set state=p_data->>'state',memo=trim(coalesce(p_data->>'memo','')),
        changed_by=actor,changed_at=clock_timestamp(),revision=revision+1
        where call_id=(p_data->>'id')::uuid and revision=rev returning * into entry;
    end if;
    if entry.call_id is null then return '{"conflict":true}'::jsonb; end if;
    return jsonb_build_object('state',entry.state,'memo',entry.memo,'revision',entry.revision,'changedAt',entry.changed_at);
  end if;
  raise invalid_parameter_value;
end;
$teo$;
revoke all on function public.pilot_teo(text,jsonb) from public, anon, authenticated;
grant execute on function public.pilot_teo(text,jsonb) to authenticated;
