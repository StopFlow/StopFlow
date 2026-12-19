-- Fiches clients. Laisser inconnue la date d'inscription des fiches antérieures.
-- Appliquer en transaction, avant le code client. Aucune reprise de données.
set local lock_timeout = '3s';
alter table public.reservation_clients add column created_at timestamptz;
alter table public.reservation_clients alter column created_at set default now();

-- Recherche sur les fiches visibles via les politiques RLS existantes.
-- Limiter les données de la liste à ce qui est affiché. Détails par l'appel V1.
create function public.reservations_client_directory(p_est uuid,p_query text,p_sort text,p_offset integer)
returns jsonb language plpgsql stable security invoker set search_path = ''
as $directory$
declare
  q text := btrim(coalesce(p_query,''));
  letters constant text := 'àáâäãåçéèêëíìîïñóòôöõúùûüýÿ';
  plain constant text := 'aaaaaaceeeeiiiinooooouuuuyy';
  digits text;
  tokens text[];
  answer jsonb;
begin
  if auth.uid() is null or private.bookings_can(p_est,'view') is not true then
    raise exception 'ACCESS_DENIED' using errcode='42501';
  end if;
  if p_offset is null or p_offset<0 or p_offset>10000000 or length(q)>120 or p_sort is null
     or p_sort not in ('asc','desc','newest','oldest') then
    raise exception 'INVALID_SEARCH' using errcode='22023';
  end if;
  if q ~ '^[0-9+ ()./-]+$' then
    digits:=regexp_replace(q,'[^0-9]','','g');
  end if;
  tokens:=regexp_split_to_array(translate(lower(q),letters,plain),'[[:space:]]+');
  with people as (
    select id,name,phone,created_at,translate(lower(btrim(name)),letters,plain) as folded
    from public.reservation_clients where establishment_id=p_est
  ), matches as (
    select * from people
    where q='' or case when digits is not null then
      digits<>'' and (
        (q not like '+%' and (
          strpos(substr(phone,2),digits)>0 or
          (phone like '+32%' and strpos('0'||substr(phone,4),digits)>0)
        )) or
        ((q like '+%' or digits like '00%') and length(regexp_replace(digits,'^00',''))>0
         and starts_with(substr(phone,2),regexp_replace(regexp_replace(digits,'^00',''),'^320','32')))
      )
    else not exists(select 1 from unnest(tokens) as word(term) where strpos(folded,word.term)=0) end
  ), ranked as (
    select id,name,phone,created_at,row_number() over(order by
      case when p_sort='newest' then created_at end desc nulls last,
      case when p_sort='oldest' then created_at end asc nulls last,
      case when p_sort='desc' then folded end desc,folded,id) as pos
    from matches
  ), page as (
    select * from ranked order by pos limit 50 offset p_offset
  )
  select jsonb_build_object('total',(select count(*) from matches),
      'items',coalesce(jsonb_agg(to_jsonb(page)-'pos' order by pos),'[]'::jsonb)) into answer
  from page;
  return answer;
end;
$directory$;
revoke all on function public.reservations_client_directory(uuid,text,text,integer) from public,anon,authenticated;
grant execute on function public.reservations_client_directory(uuid,text,text,integer) to authenticated;

-- L'équipe ne reçoit pas de droit UPDATE sur la table. Seule la correction
-- des deux champs est déléguée à ce point d'entrée privé protégé.
create function private.stopflow_correct_client(p_est uuid,p_id uuid,p_expected jsonb,p_name text,p_email text)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $correct$
declare
  original public.reservation_clients%rowtype;
  display_name text:=btrim(p_name);
  mail text:=nullif(btrim(p_email),'');
begin
  if auth.uid() is null or private.bookings_can(p_est,'manage') is not true then
    raise exception 'ACCESS_DENIED' using errcode='42501';
  end if;
  if display_name is null or length(display_name) not between 1 and 120
     or display_name ~ '[[:cntrl:]]' or length(mail)>254
     or mail !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'INVALID_CONTACT' using errcode='22023';
  end if;
  select * into original from public.reservation_clients
     where establishment_id=p_est and id=p_id for update;
  if not found or p_expected is distinct from jsonb_build_object(
      'phone',original.phone,'name',original.name,'email',original.email) then
    raise exception 'STALE_CLIENT' using errcode='40001';
  end if;
  if (original.name,original.email) is distinct from (display_name,mail) then
    update public.reservation_clients set name=display_name,email=mail
       where establishment_id=p_est and id=p_id;
  end if;
  return jsonb_build_object('id',original.id,'phone',original.phone,'name',display_name,
                            'email',mail,'created_at',original.created_at);
end;
$correct$;
revoke all on function private.stopflow_correct_client(uuid,uuid,jsonb,text,text) from public,anon,authenticated;
grant execute on function private.stopflow_correct_client(uuid,uuid,jsonb,text,text) to authenticated;

create function public.reservations_correct_client(p_est uuid,p_id uuid,p_expected jsonb,p_name text,p_email text)
returns jsonb language sql volatile security invoker set search_path = ''
as $wrapper$
  select private.stopflow_correct_client(p_est,p_id,p_expected,p_name,p_email)
$wrapper$;
revoke all on function public.reservations_correct_client(uuid,uuid,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.reservations_correct_client(uuid,uuid,jsonb,text,text) to authenticated;
notify pgrst,'reload schema';
