-- Temps cumulé du lot. Le taux indicatif de départ appartient à chaque recette.
-- Le montant reste calculé, aucune migration des autres frais ni des profils.
alter table private.pilot_recipes
 add column work_minutes integer not null default 0 check (work_minutes between 0 and 999999),
 add column hourly_rate numeric(9,2) not null default 30 check (hourly_rate between 0.01 and 1000000);

-- Conserver les signatures et les droits des trois fonctions en service.
create or replace function private.sf137_book() returns jsonb
language plpgsql stable security definer set search_path=''
as $$
declare
 can_edit boolean; can_cost boolean; can_margin boolean; can_sell boolean;
 book jsonb; catalog jsonb;
begin
 if auth.uid() is null or private.has_permission('recipes.view','global') is not true then
  raise exception 'RECIPE_DENIED' using errcode='42501';
 end if;
 can_edit:=private.has_permission('recipes.manage','global');
 can_cost:=private.has_permission('recipes.costs','global');
 can_margin:=can_cost and private.has_permission('recipes.margin','global');
 can_sell:=private.has_permission('recipes.sales','global');
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'revision',r.revision,'title',r.title,
   'servings',r.servings,'unit',r.unit,'items',r.items,'notes',r.notes,'updated',r.updated_at,'workMinutes',r.work_minutes)
   || case when can_cost then jsonb_build_object('extra',r.extra,'hourlyRate',r.hourly_rate) else '{}'::jsonb end
   || case when can_margin or can_sell then jsonb_build_object('sale',r.sale) else '{}'::jsonb end
   order by lower(r.title),r.id),'[]'::jsonb) into book from private.pilot_recipes r;
 with used as materialized (
    select distinct (i->>'offer')::uuid oid from private.pilot_recipes r cross join lateral jsonb_array_elements(r.items) i
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'label',o.label,'unit',o.unit,'pack',o.pack,'active',o.active)
   || case when can_edit or can_cost then jsonb_build_object('vendor',o.vendor,'ref',o.ref) else '{}'::jsonb end
   || case when can_cost then jsonb_build_object('cost',o.cost,'day',o.day,'issue',o.issue) else '{}'::jsonb end
   order by o.label,o.vendor,o.id),'[]'::jsonb) into catalog
 from private.sf137_offers() o
 where exists(select from used where used.oid=o.id)
   or (can_edit and o.active and (o.dept='cuisine' or private.can_read_catalog_department('salle')));
 return jsonb_build_object('rights',jsonb_build_object('edit',can_edit,'cost',can_cost,'margin',can_margin,
   'sale',can_sell,'brand',private.has_permission('chacroque.view','global')),
   'recipes',book,'offers',catalog);
end
$$;
-- Les montants calculés ne sont jamais acceptés du client. L'édition de la
-- fiche et le tarif ont des autorisations séparées. Toute écriture porte une version.
create or replace function private.sf137_save(p_id uuid,p_revision integer,p_changes jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 actor uuid:=auth.uid(); rec private.pilot_recipes%rowtype;
 line jsonb; item record; can_edit boolean; has_body boolean;
begin
 if actor is null or private.has_permission('recipes.view','global') is not true then
  raise exception 'RECIPE_DENIED' using errcode='42501';
 end if;
 if p_id is null or p_revision is null or p_revision<0
    or jsonb_typeof(p_changes) is distinct from 'object' or octet_length(p_changes::text)>100000
    or p_changes='{}' or p_changes-array['title','servings','unit','items','notes','sale','extra','workMinutes','hourlyRate']<>'{}' then
  raise exception 'RECIPE_INPUT' using errcode='22023';
 end if;
 can_edit:=private.has_permission('recipes.manage','global');
 has_body:=p_changes ?| array['title','servings','unit','items','notes'];
 if ((p_revision=0 or has_body) and not can_edit)
   or (p_changes?'sale' and private.has_permission('recipes.sales','global') is not true)
   or (p_changes?'workMinutes' and not can_edit)
   or (p_changes ?| array['extra','hourlyRate'] and (not can_edit or private.has_permission('recipes.costs','global') is not true)) then
  raise exception 'RECIPE_DENIED' using errcode='42501';
 end if;
 if p_revision=0 then
    rec.id:=p_id; rec.extra:=0; rec.work_minutes:=0; rec.hourly_rate:=30;
    if not has_body then raise exception 'RECIPE_INPUT' using errcode='22023'; end if;
 else
    select * into rec from private.pilot_recipes where id=p_id for update;
    if not found or rec.revision<>p_revision then raise exception 'RECIPE_CONFLICT' using errcode='40001'; end if;
 end if;
 if has_body then
   if jsonb_typeof(p_changes->'items') is distinct from 'array'
     or jsonb_array_length(p_changes->'items') not between 1 and 100
     or jsonb_typeof(p_changes->'title') is distinct from 'string'
     or jsonb_typeof(p_changes->'notes') is distinct from 'string'
     or jsonb_typeof(p_changes->'servings') is distinct from 'number'
     or (p_changes->>'servings') !~ '^[1-9][0-9]{0,5}$' then
      raise exception 'RECIPE_INPUT' using errcode='22023';
   end if;
   rec.title:=btrim(p_changes->>'title'); rec.notes:=btrim(p_changes->>'notes');
   rec.servings:=(p_changes->>'servings')::integer; rec.unit:=p_changes->>'unit';
   if length(rec.title) not between 1 and 120 or length(rec.notes)>8000 or rec.servings>100000
     or rec.unit is null or rec.unit not in ('piece','portion','barquette') then
     raise exception 'RECIPE_INPUT' using errcode='22023';
   end if;
   rec.items:=p_changes->'items';
   for item in
     select i.value as raw,o.* from jsonb_array_elements(rec.items) i
       left join private.sf137_offers() o on o.id=(i.value->>'offer')::uuid
   loop
     line:=item.raw;
     if item.active is not true or (item.dept='salle' and not private.can_read_catalog_department('salle')
          and not exists(select from private.pilot_recipes r where r.items @> jsonb_build_array(jsonb_build_object('offer',item.id)))) then
       raise exception 'RECIPE_OFFER' using errcode='22023';
     end if;
     if line-array['offer','qty','unit','content','contentUnit','sourcePack','sourceUnit']<>'{}'
        or line->>'offer' is distinct from item.id::text
        or jsonb_typeof(line->'qty') is distinct from 'number'
        or not ((line->>'qty')::numeric between 0.000001 and 100000000)
        or coalesce(line->>'unit','') not in ('g','kg','ml','cl','l','piece') then
       raise exception 'RECIPE_LINE' using errcode='22023';
     end if;
     if item.unit in ('kg','g','l','ml','cl') then
        if line ?| array['sourcePack','sourceUnit','contentUnit','content']
          or (item.unit in ('kg','g') and line->>'unit' not in ('g','kg'))
          or (item.unit in ('l','ml','cl') and line->>'unit' not in ('ml','cl','l')) then
           raise exception 'RECIPE_UNIT' using errcode='22023';
        end if;
     else
        if jsonb_typeof(line->'content') is distinct from 'number'
          or not ((line->>'content')::numeric between 0.000001 and 100000000)
          or coalesce(line->>'contentUnit','') not in ('g','kg','ml','cl','l','piece')
          or (line->>'unit' in ('g','kg'))<>(line->>'contentUnit' in ('g','kg'))
          or (line->>'unit'='piece')<>(line->>'contentUnit'='piece')
          or item.unit is null or item.pack is null
          or line->'sourcePack' is distinct from to_jsonb(item.pack)
          or line->'sourceUnit' is distinct from to_jsonb(item.unit) then
           raise exception 'RECIPE_PACK' using errcode='22023';
        end if;
     end if;
   end loop;
 end if;
 if p_changes?'sale' then
   if jsonb_typeof(p_changes->'sale') not in ('number','null') or
       (p_changes->>'sale')::numeric not between 0.0001 and 1000000 then
      raise exception 'RECIPE_SALE' using errcode='22023';
   end if;
   rec.sale:=(p_changes->>'sale')::numeric;
 end if;
 if p_changes?'workMinutes' then
   if jsonb_typeof(p_changes->'workMinutes') is distinct from 'number'
     or (p_changes->>'workMinutes') !~ '^[0-9]{1,6}$' then
     raise exception 'RECIPE_MINUTES' using errcode='22023';
   end if;
   rec.work_minutes:=(p_changes->>'workMinutes')::integer;
 end if;
 if p_changes?'hourlyRate' then
   if jsonb_typeof(p_changes->'hourlyRate') is distinct from 'number'
     or (p_changes->>'hourlyRate')::numeric not between 0.01 and 1000000
     or round((p_changes->>'hourlyRate')::numeric,2)<>(p_changes->>'hourlyRate')::numeric then
     raise exception 'RECIPE_RATE' using errcode='22023';
   end if;
   rec.hourly_rate:=(p_changes->>'hourlyRate')::numeric;
 end if;
 if p_changes?'extra' then
   if jsonb_typeof(p_changes->'extra') is distinct from 'number' or
      (p_changes->>'extra')::numeric not between 0 and 1000000 then raise exception 'RECIPE_EXTRA' using errcode='22023'; end if;
   rec.extra:=(p_changes->>'extra')::numeric;
 end if;
 rec.revision:=p_revision+1; rec.updated_by:=actor; rec.updated_at:=clock_timestamp();
 if p_revision=0 then
    insert into private.pilot_recipes select rec.* on conflict(id) do nothing;
    if not found then raise exception 'RECIPE_CONFLICT' using errcode='40001'; end if;
 else
    update private.pilot_recipes set revision=rec.revision,title=rec.title,servings=rec.servings,
      unit=rec.unit,notes=rec.notes,items=rec.items,sale=rec.sale,extra=rec.extra,
      work_minutes=rec.work_minutes,hourly_rate=rec.hourly_rate,
      updated_at=rec.updated_at,updated_by=actor where id=p_id;
 end if;
 return jsonb_build_object('id',p_id,'revision',rec.revision);
end
$$;

create or replace function private.sf138_sheet(p_action text,p_id uuid,p_revision integer,p_data jsonb,p_server_token text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 actor_id uuid:=auth.uid(); token_hash bytea;
 rec private.pilot_recipes%rowtype; doc bytea; ingredients jsonb;
 used bigint; i integer; o integer; cost bigint:=60000;
begin
 if actor_id is null or not private.has_permission('recipes.view','global') or p_id is null then
   raise exception 'RECIPE_ACCESS' using errcode='42501';
 end if;
 select server_token_hash into token_hash from private.pilot_ai_budget where id;
 if p_server_token is null or length(p_server_token)<>64 or token_hash is null
    or extensions.digest(p_server_token,'sha256') is distinct from token_hash then
   raise exception 'RECIPE_SERVER' using errcode='42501';
 end if;
 if p_action in ('sheet','cache') then
   select * into rec from private.pilot_recipes where id=p_id for share;
   if not found or p_revision is distinct from rec.revision then
     raise exception 'RECIPE_CONFLICT' using errcode='40001';
   end if;
   if p_action='cache' then
     -- Seul le serveur construit les octets à partir de la fiche en base.
     -- Deux rendus simultanés de la même version ne se remplacent pas.
     doc:=decode(p_data->>'content','base64');
     if doc is null or substring(doc from 1 for 5)<>convert_to('%PDF-','UTF8') then
       raise exception 'RECIPE_PDF' using errcode='22023';
     end if;
     insert into private.pilot_recipe_pdfs as stored(recipe_id,revision,content)
       values(p_id,rec.revision,doc)
       on conflict(recipe_id) do update set content=excluded.content,revision=excluded.revision,created_at=now()
       where stored.revision<excluded.revision;
   end if;
   select content into doc from private.pilot_recipe_pdfs where recipe_id=p_id and revision=rec.revision;
   if found then return jsonb_build_object('content',encode(doc,'base64')); end if;
   select jsonb_agg(jsonb_build_object('label',coalesce(p.name,'Article introuvable'),
     'qty',v.item->'qty','unit',v.item->>'unit') order by v.ord) into ingredients
   from jsonb_array_elements(rec.items) with ordinality as v(item,ord)
     left join public.pilot_product_offers a on a.id=(v.item->>'offer')::uuid
     left join public.pilot_products p on p.id=a.product_id;
   return jsonb_build_object('sheet',jsonb_build_object('title',rec.title,'servings',rec.servings,
     'unit',rec.unit,'notes',rec.notes,'revision',rec.revision,'items',ingredients,
     'workMinutes',rec.work_minutes,
     'updated',to_char(rec.updated_at at time zone 'Europe/Brussels','DD/MM/YYYY')));
 end if;
 if not private.has_permission('recipes.manage','global') or p_action is null
    or p_action not in ('reserve','complete','uncertain') then
   raise exception 'RECIPE_EDIT' using errcode='42501';
 end if;
 -- Enveloppe d'essai indépendante. Aucun texte de préparation dans ce journal.
 perform pg_advisory_xact_lock(13870101);
 if p_action='reserve' then
   if exists(select from private.pilot_recipe_corrections where id=p_id) then
     return jsonb_build_object('claimed',false);
   end if;
   select coalesce(sum(estimated_microusd),0) into used from private.pilot_recipe_corrections;
   if used+cost>500000 then raise exception 'RECIPE_AI_LIMIT' using errcode='54000'; end if;
   insert into private.pilot_recipe_corrections(id,actor,state,estimated_microusd)
     values(p_id,actor_id,'reserved',cost);
   return jsonb_build_object('claimed',true);
 end if;
 i:=(p_data->>'input_tokens')::integer; o:=(p_data->>'output_tokens')::integer;
 if i between 0 and 40000 and o between 0 and 6000 then
    cost:=ceil(i*0.75+o*4.5)::bigint;
 elsif p_action='complete' then
    raise exception 'RECIPE_AI_USAGE' using errcode='22023';
 else
    i:=null; o:=null;
 end if;
 update private.pilot_recipe_corrections set state=case when p_action='complete' then 'completed' else 'uncertain' end,
   estimated_microusd=cost,input_tokens=i,output_tokens=o
   where id=p_id and actor=actor_id and state='reserved';
 if not found then raise exception 'RECIPE_AI_STATE' using errcode='40001'; end if;
 return jsonb_build_object('confirmed',true);
end;
$$;
