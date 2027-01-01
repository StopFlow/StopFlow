-- Pilote. Les fiches sont communes aux deux entrées. Aucun droit attribué par défaut.
-- Conserver les clés historiques, les règles de portée et les comptes existants.
do $preflight$
declare prior text;
begin
  if exists(select from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='private' and p.proname in ('is_valid_permission_scope','is_known_permission_key')
    and btrim(p.prosrc,E' \r\n\t') not in ($checked$select coalesce(p_permission_key in (
    'inventory.use','history.view','checklists.run',
    'temperatures.use','temperatures.readings.use','temperatures.equipment.manage',
    'lunchs.view','lunchs.manage','monthly_suggestions.view','monthly_suggestions.manage',
    'ideas.share','orders.manage','checklists.review','checklists.templates.manage',
    'alerts.view','banners.manage','suppliers.manage','articles.manage','settings.manage'
  ),false);$checked$,
$checked$select case
    when p_permission_key in ('ideas.share','banners.manage','settings.manage') then p_scope='global'
    when p_permission_key in (
      'temperatures.use','temperatures.readings.use','temperatures.equipment.manage',
      'lunchs.view','lunchs.manage','monthly_suggestions.view','monthly_suggestions.manage'
    ) then p_scope='cuisine'
    when p_permission_key in (
      'inventory.use','history.view','checklists.run','orders.manage',
      'checklists.review','checklists.templates.manage','alerts.view',
      'suppliers.manage','articles.manage'
    ) then private.is_operational_department(p_scope)
    else false
  end;$checked$)) then
    raise exception 'RECIPE_REVIEW_PERMISSION_CHANGES';
  end if;
  select pg_get_expr(conbin,conrelid) into strict prior from pg_constraint
   where conrelid='public.profile_permissions'::regclass and conname='profile_permissions_key_scope_check';
  execute format('alter table public.profile_permissions add constraint profile_permissions_recipe_scope
    check ((%s) or (scope=''global'' and permission_key=any(%L::text[])))',prior, array['recipes.view','recipes.manage','recipes.costs','recipes.margin','recipes.sales','chacroque.view']);
  alter table public.profile_permissions drop constraint profile_permissions_key_scope_check;
  alter table public.profile_permissions rename constraint profile_permissions_recipe_scope to profile_permissions_key_scope_check;
end
$preflight$;

CREATE OR REPLACE FUNCTION private.is_known_permission_key(p_permission_key text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select coalesce(p_permission_key in (
    'inventory.use','history.view','checklists.run',
    'temperatures.use','temperatures.readings.use','temperatures.equipment.manage',
    'lunchs.view','lunchs.manage','monthly_suggestions.view','monthly_suggestions.manage',
    'recipes.view','recipes.manage','recipes.costs','recipes.margin','recipes.sales','chacroque.view',
    'ideas.share','orders.manage','checklists.review','checklists.templates.manage',
    'alerts.view','banners.manage','suppliers.manage','articles.manage','settings.manage'
  ),false);
$function$;

CREATE OR REPLACE FUNCTION private.is_valid_permission_scope(p_permission_key text, p_scope text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case
    when p_permission_key in ('recipes.view','recipes.manage','recipes.costs','recipes.margin','recipes.sales','chacroque.view',
    'ideas.share','banners.manage','settings.manage') then p_scope='global'
    when p_permission_key in (
      'temperatures.use','temperatures.readings.use','temperatures.equipment.manage',
      'lunchs.view','lunchs.manage','monthly_suggestions.view','monthly_suggestions.manage'
    ) then p_scope='cuisine'
    when p_permission_key in (
      'inventory.use','history.view','checklists.run','orders.manage',
      'checklists.review','checklists.templates.manage','alerts.view',
      'suppliers.manage','articles.manage'
    ) then private.is_operational_department(p_scope)
    else false
  end;
$function$;

create table private.pilot_recipes (
 id uuid primary key,
 revision integer not null check (revision>0),
 title text not null check (length(btrim(title)) between 1 and 120),
 servings integer not null check (servings between 1 and 100000),
 unit text not null check (unit in ('portion','piece','barquette')),
 notes text not null default '' check (length(notes)<=8000),
 items jsonb not null check (jsonb_typeof(items)='array' and jsonb_array_length(items) between 1 and 100),
 sale numeric(12,4) check (sale>0 and sale<=1000000),
 extra numeric(12,4) not null default 0 check (extra>=0 and extra<=1000000),
 updated_at timestamptz not null default now(),
 updated_by uuid not null
);
alter table private.pilot_recipes enable row level security;
revoke all on private.pilot_recipes from public, anon, authenticated;

-- Une référence suit une offre fournisseur précise. Un BL réceptionné peut
-- conserver phase=draft. Un brouillon non réceptionné ne fait jamais foi.
-- pack_price est déjà net de remise. Les nouvelles pièces priment par date
-- réelle. En cas d'égalité, on utilise la source choisie par le catalogue.
create function private.sf137_offers()
returns table (id uuid, label text, vendor text, ref text, dept text, active boolean,
 pack numeric, unit text, cost numeric, day date, issue text)
language sql stable security invoker set search_path=''
as $$
with ordered as (
 select h.offer_id,h.id,d.document_date,d.kind,h.pack_quantity,h.pack_unit,h.pack_price,h.basis,
        h.price_date is not distinct from d.document_date as aligned,
        dense_rank() over(partition by h.offer_id order by d.document_date desc, (d.kind='invoice') desc) as priority
 from public.pilot_price_history h join public.pilot_trade_documents d on d.id=h.document_id
 join public.pilot_product_offers o on o.id=h.offer_id and o.supplier_id=d.supplier_id
 join public.pilot_products p on p.id=o.product_id and p.department=any(d.departments)
 where d.discarded_at is null and d.document_date <= (statement_timestamp() at time zone 'Europe/Brussels')::date
   and ((d.kind='invoice' and d.phase='applied')
     or (d.kind='delivery' and (d.phase='applied' or d.receipt_state in ('complete','legacy_received'))))
), latest as (
 select h.*,o.price_source, row_number() over(partition by h.offer_id order by
      (h.id=o.price_source) desc nulls last,h.id) as pick,
      count(*) over (partition by h.offer_id) as n,
      count(*) over (partition by h.offer_id,h.pack_price,h.pack_quantity,h.pack_unit,h.basis,h.aligned) as same
 from ordered h join public.pilot_product_offers o on o.id=h.offer_id where h.priority=1
), selected as (
 select o.id,p.name as label,s.name as vendor,o.supplier_reference as ref,p.department as dept,
    (o.active and p.active and s.active) as active, coalesce(h.pack_quantity,o.pack_quantity) as pack,
    coalesce(h.pack_unit,o.pack_unit) as unit,h.pack_price as cost,h.document_date as day,
    case when not (o.active and p.active and s.active) then 'archived'
         when h.id is null then 'missing'
         when not h.aligned or (h.n<>h.same and h.id is distinct from h.price_source) then 'conflict'
         when h.basis is distinct from 'HT' or o.currency is distinct from 'EUR' then 'basis'
         when h.pack_price is null or h.pack_price<=0 then 'missing'
    end as issue
 from public.pilot_product_offers o join public.pilot_products p on p.id=o.product_id
 join public.suppliers s on s.id=o.supplier_id left join latest h on h.offer_id=o.id and h.pick=1
 where p.department in ('cuisine','salle')
)
select id,label,vendor,ref,dept,active,pack,unit,case when issue is null then cost end,day,issue from selected
$$;
revoke all on function private.sf137_offers() from public,anon,authenticated;

-- Pas d'accès brut aux tables. La projection ne contient ni pièces, ni contacts.
create function private.sf137_book() returns jsonb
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
   'servings',r.servings,'unit',r.unit,'items',r.items,'notes',r.notes,'updated',r.updated_at)
   || case when can_cost then jsonb_build_object('extra',r.extra) else '{}'::jsonb end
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
create function private.sf137_save(p_id uuid,p_revision integer,p_changes jsonb)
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
    or p_changes='{}' or p_changes-array['title','servings','unit','items','notes','sale','extra']<>'{}' then
  raise exception 'RECIPE_INPUT' using errcode='22023';
 end if;
 can_edit:=private.has_permission('recipes.manage','global');
 has_body:=p_changes ?| array['title','servings','unit','items','notes'];
 if ((p_revision=0 or has_body) and not can_edit)
   or (p_changes?'sale' and private.has_permission('recipes.sales','global') is not true)
   or (p_changes?'extra' and (not can_edit or private.has_permission('recipes.costs','global') is not true)) then
  raise exception 'RECIPE_DENIED' using errcode='42501';
 end if;
 if p_revision=0 then
    rec.id:=p_id; rec.extra:=0;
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
      updated_at=rec.updated_at,updated_by=actor where id=p_id;
 end if;
 return jsonb_build_object('id',p_id,'revision',rec.revision);
end
$$;

create function public.pilot_recipe_book() returns jsonb language sql stable security invoker
 set search_path='' as $$select private.sf137_book()$$;
create function public.pilot_recipe_save(p_id uuid,p_revision integer,p_changes jsonb)
 returns jsonb language sql security invoker set search_path=''
 as $$select private.sf137_save(p_id,p_revision,p_changes)$$;

revoke all on function private.sf137_book(),private.sf137_save(uuid,integer,jsonb),
 public.pilot_recipe_book(),public.pilot_recipe_save(uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function private.sf137_book(),private.sf137_save(uuid,integer,jsonb),
 public.pilot_recipe_book(),public.pilot_recipe_save(uuid,integer,jsonb) to authenticated;
