-- Le répertoire est lu en SECURITY INVOKER. Vérifier le compte une fois
-- et limiter la liste aux établissements autorisés pour cette requête.
-- Conserver les rôles, la règle restrictive, le WITH CHECK et les ACL.
set local lock_timeout = '3s';

do $check$
begin
  if not exists (
    select 1 from pg_catalog.pg_policies
    where schemaname='public' and tablename='reservation_clients'
      and policyname='pilot_approved_account' and permissive='RESTRICTIVE'
      and cmd='ALL' and roles = array['authenticated']::name[]
      and qual='private.pilot_account_active(auth.uid())'
      and with_check=qual
  ) or not exists (
    select 1 from pg_catalog.pg_policies
    where schemaname='public' and tablename='reservation_clients'
      and policyname='service_client_read' and permissive='PERMISSIVE'
      and cmd='SELECT' and roles = array['authenticated']::name[]
      and qual='private.bookings_can(establishment_id, ''view''::text)'
  ) then
    raise exception 'Politiques clients différentes, vérifier avant de poursuivre';
  end if;
end;
$check$;

alter policy pilot_approved_account on public.reservation_clients
  using ((select private.pilot_account_active(auth.uid())));

-- La condition de lecture exige toujours bookings_can pour l'établissement.
-- La sous-requête indépendante des contacts utilise les appartenances
-- visibles du compte courant, déjà nécessaires à bookings_can.
alter policy service_client_read on public.reservation_clients
  using (establishment_id = any (array(
    select m.establishment_id
    from public.reservation_memberships as m
    where m.profile_id = (select auth.uid())
      and private.bookings_can(m.establishment_id, 'view')
  )));
