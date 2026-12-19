-- Modèle minimal de la V1 pour le test local PGlite. Ne pas exécuter sur un serveur.
create role anon;
create role authenticated;
create schema auth;
create schema private;
create function auth.uid() returns uuid language sql stable as $uid$
  select nullif(current_setting('fixture.uid',true),'')::uuid;
$uid$;
create table public.profiles(id uuid primary key, actif boolean);
create table public.pilot_registration_requests(profile_id uuid, status text);
create table private.pilot_owner_config(owner_id uuid, activation_complete boolean);
create table public.reservation_establishments(id uuid primary key, active boolean);
create table public.reservation_memberships(
  establishment_id uuid, profile_id uuid, active boolean, can_view boolean,
  can_manage_rooms boolean,can_manage_tables boolean,can_manage_layouts boolean,
  can_view_bookings boolean, can_manage_bookings boolean,primary key (establishment_id,profile_id)
);
create table public.reservation_clients(
 id uuid primary key,establishment_id uuid not null, name text, phone text, email text,unique(establishment_id,phone));
CREATE OR REPLACE FUNCTION private.pilot_account_active(p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT EXISTS(SELECT FROM public.profiles p WHERE p.id=p_user AND p.actif
 AND NOT EXISTS(SELECT FROM public.pilot_registration_requests r WHERE r.profile_id=p.id AND r.status<>'approved')
 AND NOT EXISTS(SELECT FROM private.pilot_owner_config c WHERE c.owner_id=p.id AND NOT c.activation_complete));
$function$;
CREATE OR REPLACE FUNCTION private.reservations_can(p_establishment_id uuid, p_action text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT EXISTS(SELECT FROM public.reservation_memberships m
 JOIN public.reservation_establishments e ON e.id=m.establishment_id AND e.active
 JOIN public.profiles p ON p.id=m.profile_id AND private.pilot_account_active(p.id)
 WHERE m.establishment_id=p_establishment_id AND m.profile_id=auth.uid() AND m.active
 AND CASE p_action WHEN 'view' THEN m.can_view WHEN 'rooms.manage' THEN m.can_manage_rooms
 WHEN 'tables.manage' THEN m.can_manage_tables WHEN 'layouts.manage' THEN m.can_manage_layouts ELSE false END);
$function$;
CREATE OR REPLACE FUNCTION private.bookings_can(p_est uuid, p_action text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT private.reservations_can(p_est,'view') AND EXISTS(SELECT FROM public.reservation_memberships m
 WHERE m.establishment_id=p_est AND m.profile_id=auth.uid() AND m.active AND m.can_view_bookings
 AND CASE p_action WHEN 'view' THEN true WHEN 'manage' THEN m.can_manage_bookings ELSE false END);
$function$;
alter table public.reservation_memberships enable row level security;
alter table public.reservation_clients enable row level security;
create policy pilot_approved_account on public.reservation_clients as restrictive for all to authenticated
 using (private.pilot_account_active(auth.uid())) with check (private.pilot_account_active(auth.uid()));
create policy service_client_read on public.reservation_clients for select to authenticated
 using (private.bookings_can(establishment_id,'view'));
create policy pilot_approved_account on public.reservation_memberships as restrictive for all to authenticated
 using (private.pilot_account_active(auth.uid())) with check (private.pilot_account_active(auth.uid()));
create policy reservation_memberships_read on public.reservation_memberships for select to authenticated
 using (profile_id=auth.uid() and private.reservations_can(establishment_id,'view'));
grant usage on schema private,auth to authenticated;
grant select on public.reservation_clients,public.reservation_memberships to authenticated;

insert into public.reservation_establishments select md5('est'||i)::uuid,i<>3 from generate_series(1,3) i;
insert into public.profiles select md5('user'||i)::uuid,i<>3 from generate_series(1,9) i;
insert into public.pilot_registration_requests values(md5('user4')::uuid,'pending');
insert into private.pilot_owner_config values(md5('user5')::uuid,false);
insert into public.reservation_memberships
 select md5('est'||e)::uuid,md5('user'||i)::uuid,i<>6,i<>7,false,false,false,i<>8,i=1
 from (values (1,1),(2,2),(3,1),(4,1),(5,1),(6,1),(7,1),(8,1),(1,3),(9,1),(9,2)) d(i,e);
insert into public.reservation_clients select md5('client'||i)::uuid,md5('est'||i)::uuid,
 'Exemple '||i,'+3247000000'||i,null from generate_series(1,3) i;
