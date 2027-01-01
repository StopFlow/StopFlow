-- L'atelier conserve de petits documents versionnés, privés et indépendants
-- des achats, des stocks et des réservations. Aucun envoi vers un tiers.
create table private.pilot_atelier (
 id uuid primary key,
 seq bigint generated always as identity unique,
 kind text not null check (kind in ('client','product','order','batch','delivery','billing','post','comment','group')),
 data jsonb not null check (jsonb_typeof(data)='object'),
 rev integer not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 actor uuid not null
);
alter table private.pilot_atelier enable row level security;
revoke all on private.pilot_atelier from public,anon,authenticated;
create index pilot_atelier_parent on private.pilot_atelier(kind,(data->>'parent'));
create function private.sf140_atelier(p_action text,p_id uuid,p_data jsonb,p_revision integer)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 uid uuid:=auth.uid(); today date:=(now() at time zone 'Europe/Brussels')::date;
 old private.pilot_atelier%rowtype; parent private.pilot_atelier%rowtype;
 client private.pilot_atelier%rowtype; product private.pilot_atelier%rowtype;
 v jsonb:=p_data; line jsonb; lines jsonb:='[]';
 quantity integer; taken bigint; result jsonb; k text; group_unit text;
begin
 -- Le simple accès à la carte Cha-Croque ne donne aucun droit commercial.
 if uid is null or private.pilot_is_owner() is not true then
  raise exception 'ATELIER_DENIED' using errcode='42501';
 end if;
 if p_action in ('read','groups') then
   select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'seq',a.seq,'kind',a.kind,
    'rev',a.rev,'data',a.data,'day',(a.created_at at time zone 'Europe/Brussels')::date)
    order by a.seq desc),'[]'::jsonb) into result from private.pilot_atelier a
    where (a.kind='group')=(p_action='groups');
   return jsonb_build_object('rows',result,'today',today);
 end if;
 if p_id is null or p_action is null or p_revision is null or p_revision<0
  or jsonb_typeof(v) is distinct from 'object' or octet_length(v::text)>32000 then
   raise exception 'ATELIER_INPUT' using errcode='22023';
 end if;
 -- Sérialiser les transitions même en cas d'utilisation sur deux appareils.
 perform pg_catalog.pg_advisory_xact_lock(140017);
 select * into old from private.pilot_atelier where id=p_id for update;
 if coalesce(old.rev,0)<>p_revision then raise exception 'ATELIER_CONFLICT' using errcode='40001'; end if;
 if p_action='cancel' then
   if old.kind is distinct from 'order' or old.data?'cancelled'
     or exists(select from private.pilot_atelier where kind='batch' and data->>'parent'=p_id::text) then
      raise exception 'ATELIER_STARTED' using errcode='22023'; end if;
   v:=old.data||jsonb_build_object('cancelled',today);
 elsif old.id is not null and (old.kind<>p_action or p_action not in ('client','product','post','comment','group','order')) then
    raise exception 'ATELIER_CONFLICT' using errcode='40001';
 else
   for k in select jsonb_object_keys(v) loop
    if k not in ('lines','items') and (jsonb_typeof(v->k)<>'string' or
      length(v->>k)>case when k in ('body','reply') then 4500 when k in ('address','note','allergens') then 600 else 140 end) then
       raise exception 'ATELIER_TEXT' using errcode='22023'; end if;
   end loop;
   if p_action in ('client','product','group') then
     if coalesce(btrim(v->>'name'),'')='' then raise exception 'ATELIER_NAME' using errcode='22023'; end if;
     v:=jsonb_set(v,'{name}',to_jsonb(btrim(v->>'name')));
     if exists(select from private.pilot_atelier a where a.kind=p_action and a.id<>p_id and lower(a.data->>'name')=lower(v->>'name')) then
       raise exception 'ATELIER_DUPLICATE' using errcode='23505'; end if;
   end if;
   if p_action in ('order','batch','delivery','post') then
     if coalesce(v->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or
       (v->>'date')::date not between date '2000-01-01' and date '2100-12-31' then
       raise exception 'ATELIER_DATE' using errcode='22023'; end if;
   end if;
   case p_action
   when 'client' then
    if v-array['name','tier','contact','address','vat']<>'{}' or coalesce(v->>'tier','') not in ('retail','pro','reseller') then
      raise exception 'ATELIER_CLIENT' using errcode='22023'; end if;
   when 'product' then
    if v-array['name','size','retail','pro','reseller','recipe','allergens']<>'{}'
     or coalesce(v->>'size','') !~ '^[1-9][0-9]{0,3}$'
     or (coalesce(v->>'recipe','')<>'' and not exists(select from private.pilot_recipes r where r.id=(v->>'recipe')::uuid and r.unit in ('piece','barquette'))) then
       raise exception 'ATELIER_PRODUCT' using errcode='22023'; end if;
    foreach k in array array['retail','pro','reseller'] loop
      if coalesce(v->>k,'') !~ '^[0-9]{1,5}(\.[0-9]{1,2})?$' or (v->>k)::numeric<=0 then
       raise exception 'ATELIER_PRICE' using errcode='22023'; end if;
    end loop;
   when 'order' then
    if old.data?'cancelled' or exists(select from private.pilot_atelier where kind='batch' and data->>'parent'=p_id::text) then
      raise exception 'ATELIER_STARTED' using errcode='22023'; end if;
    select * into client from private.pilot_atelier where id=(v->>'client')::uuid and kind='client';
    if not found or v-array['client','date','note','lines']<>'{}' or jsonb_typeof(v->'lines') is distinct from 'array'
       or jsonb_array_length(v->'lines') not between 1 and 80 then
       raise exception 'ATELIER_ORDER' using errcode='22023'; end if;
    for line in select * from jsonb_array_elements(v->'lines') loop
     select * into product from private.pilot_atelier where id=(line->>'product')::uuid and kind='product';
     if not found or coalesce(line->>'qty','') !~ '^[1-9][0-9]{0,4}$'
       or lines @> jsonb_build_array(jsonb_build_object('product',product.id))
       or line->>'price' is distinct from product.data->>(client.data->>'tier')
       or line->>'version' is distinct from product.rev::text then
       raise exception 'ATELIER_RATE_CHANGED' using errcode='22023'; end if;
     lines:=lines||jsonb_build_array(jsonb_build_object('product',product.id,'qty',(line->>'qty')::int,
        'price',(product.data->>(client.data->>'tier'))::numeric,'name',product.data->>'name',
        'size',(product.data->>'size')::integer,'recipe',product.data->>'recipe','allergens',product.data->>'allergens'));
    end loop;
    v:=v||jsonb_build_object('lines',lines,'buyer',client.data);
   when 'batch','delivery','billing' then
    select * into parent from private.pilot_atelier where id=(v->>'parent')::uuid;
    if not found or parent.data?'cancelled' or parent.kind<>(case p_action when 'batch' then 'order' when 'delivery' then 'batch' else 'delivery' end) then
     raise exception 'ATELIER_PARENT' using errcode='22023'; end if;
    if p_action='billing' then
      if v-array['parent']<>'{}' or exists(select from private.pilot_atelier a where a.kind='billing' and a.data->>'parent'=parent.id::text) then
       raise exception 'ATELIER_DUPLICATE' using errcode='23505'; end if;
    else
     if coalesce(v->>'qty','') !~ '^[1-9][0-9]{0,4}$' or (v->>'date')::date>today then
       raise exception 'ATELIER_QUANTITY' using errcode='22023'; end if;
     if p_action='batch' then
       select x into line from jsonb_array_elements(parent.data->'lines') x where x->>'product'=v->>'product';
       if line is null or v-array['parent','product','qty','date','lot','allergens','note']<>'{}'
         or coalesce(btrim(v->>'lot'),'')='' or coalesce(btrim(v->>'allergens'),'')='' then
         raise exception 'ATELIER_LOT' using errcode='22023'; end if;
       quantity:=(line->>'qty')::integer;
     else
       if v-array['parent','qty','date','note']<>'{}' or (v->>'date')::date<(parent.data->>'date')::date then
         raise exception 'ATELIER_DATE' using errcode='22023'; end if;
       quantity:=(parent.data->>'qty')::integer;
     end if;
     select coalesce(sum((a.data->>'qty')::int),0) into taken from private.pilot_atelier a
       where a.kind=p_action and a.data->>'parent'=parent.id::text
       and (p_action='delivery' or a.data->>'product'=v->>'product');
     if taken+(v->>'qty')::int>quantity then raise exception 'ATELIER_LIMIT' using errcode='22023'; end if;
    end if;
   when 'post','comment' then
    if coalesce(v->>'channel','') not in ('Facebook','Instagram') or coalesce(btrim(v->>'body'),'')=''
     or (p_action='post' and (v-array['channel','date','time','format','body']<>'{}'
       or coalesce(v->>'format','') not in ('Publication','Story')
       or coalesce(v->>'time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'))
     or (p_action='comment' and v-array['channel','body','reply']<>'{}') then
     raise exception 'ATELIER_SOCIAL' using errcode='22023'; end if;
   when 'group' then
    if v-array['name','items']<>'{}' or jsonb_typeof(v->'items') is distinct from 'array'
      or jsonb_array_length(v->'items') not between 2 and 30 then
      raise exception 'ATELIER_GROUP' using errcode='22023'; end if;
    for line in select * from jsonb_array_elements(v->'items') loop
     if line-array['offer','size','unit','stamp']<>'{}' or coalesce(line->>'unit','') not in ('kg','l','piece')
       or (group_unit is not null and group_unit<>line->>'unit')
       or coalesce(line->>'size','') !~ '^[0-9]{1,8}(\.[0-9]{1,6})?$' or (line->>'size')::numeric<=0
       or jsonb_typeof(line->'stamp') is distinct from 'string' or length(line->>'stamp')>1200
       or lines @> jsonb_build_array(jsonb_build_object('offer',line->>'offer'))
       or not exists(select from public.pilot_product_offers o where o.id=(line->>'offer')::uuid and o.active) then
       raise exception 'ATELIER_GROUP' using errcode='22023'; end if;
     group_unit:=line->>'unit'; lines:=lines||jsonb_build_array(line);
    end loop;
   else raise exception 'ATELIER_ACTION' using errcode='22023';
   end case;
 end if;
 if old.id is null then
   insert into private.pilot_atelier(id,kind,data,actor) values(p_id,p_action,v,uid) returning * into old;
 else
   update private.pilot_atelier set data=v,rev=rev+1,updated_at=now(),actor=uid where id=p_id returning * into old;
 end if;
 return jsonb_build_object('id',old.id,'rev',old.rev,'seq',old.seq);
end
$$;
revoke all on function private.sf140_atelier(text,uuid,jsonb,integer) from public,anon,authenticated;
grant execute on function private.sf140_atelier(text,uuid,jsonb,integer) to authenticated;
create function public.pilot_atelier(p_action text,p_id uuid default null,p_data jsonb default '{}',p_revision integer default 0)
 returns jsonb language sql security invoker set search_path=''
 as $$select private.sf140_atelier(p_action,p_id,p_data,p_revision)$$;
revoke all on function public.pilot_atelier(text,uuid,jsonb,integer) from public,anon,authenticated;
grant execute on function public.pilot_atelier(text,uuid,jsonb,integer) to authenticated;

-- Sous-recettes liées et coût de la composition actuelle aux dates des achats.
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
 -- Sur les seules écritures, valider le graphe contre les autres éditions.
 perform pg_catalog.pg_advisory_xact_lock(140018);
 if p_revision=0 then
    rec.id:=p_id; rec.extra:=0; rec.work_minutes:=0; rec.hourly_rate:=null;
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
     if line?'recipe' then
       if line-array['recipe','qty','unit']<>'{}' or jsonb_typeof(line->'qty') is distinct from 'number'
          or (line->>'qty')::numeric not between 0.000001 and 100000000
          or not exists(select from private.pilot_recipes child where child.id::text=line->>'recipe' and child.unit=line->>'unit') then
        raise exception 'RECIPE_SUB' using errcode='22023'; end if;
       continue;
     end if;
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
   if exists(select from private.pilot_recipes parent, jsonb_array_elements(parent.items) i
       where i->>'recipe'=p_id::text and i->>'unit' is distinct from rec.unit) then
     raise exception 'RECIPE_UNIT_IN_USE' using errcode='22023'; end if;
   -- UNION limite le calcul à une ligne par fiche et profondeur.
   if exists(with recursive edges as (
      select r.id src,(l->>'recipe')::uuid dst from private.pilot_recipes r,
        jsonb_array_elements(r.items) l where r.id<>p_id and l?'recipe'
      union select p_id,(l->>'recipe')::uuid from jsonb_array_elements(rec.items) l where l?'recipe'
    ), paths(id,depth) as (
      select dst,1 from edges union select e.dst,p.depth+1 from paths p join edges e on e.src=p.id where p.depth<=6
    ) select from paths where depth>6) then
    raise exception 'RECIPE_CYCLE_OR_DEPTH' using errcode='22023'; end if;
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
   if jsonb_typeof(p_changes->'hourlyRate') not in ('number','null')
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
 if has_body then
   -- Un PDF du parent ne doit pas conserver un ancien libellé de sous-recette.
   with recursive parents(id) as (
     select p_id union
     select r.id from private.pilot_recipes r join parents prev
       on r.items @> jsonb_build_array(jsonb_build_object('recipe',prev.id))
   )
   update private.pilot_recipes r set revision=r.revision+1,updated_by=actor,updated_at=clock_timestamp()
     where r.id in (select id from parents where id<>p_id);
 end if;
 return jsonb_build_object('id',p_id,'revision',rec.revision);
end
$$;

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
      where i?'offer'
 ), history as (
   select h.offer_id,d.document_date dt,h.pack_quantity q,h.pack_unit u,h.pack_price price,
      h.basis is not distinct from 'HT' and h.price_date is not distinct from d.document_date and o.currency='EUR' as usable,
      dense_rank() over(partition by h.offer_id,d.document_date order by (d.kind='invoice') desc) as priority
   from used join public.pilot_price_history h on h.offer_id=used.oid
     join public.pilot_trade_documents d on d.id=h.document_id
     join public.pilot_product_offers o on o.id=used.oid and o.supplier_id=d.supplier_id
     join public.pilot_products p on p.id=o.product_id and p.department=any(d.departments)
   where can_cost and d.discarded_at is null and d.document_date<=(now() at time zone 'Europe/Brussels')::date
     and ((d.kind='invoice' and d.phase='applied') or
       (d.kind='delivery' and (d.phase='applied' or d.receipt_state in ('complete','legacy_received'))))
 ), daily as (
   select offer_id,dt,case when bool_and(usable is true and price is not null and price>0 and q is not null and q>0 and u is not null)
        and count(distinct (q,u,price))=1 then jsonb_build_array(min(q),min(u),min(price)) else 'null'::jsonb end point
   from history where priority=1 group by offer_id,dt
 ), series as (
   select offer_id,jsonb_agg(jsonb_build_array(dt,point) order by dt) points from daily group by offer_id
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'label',o.label,'unit',o.unit,'pack',o.pack,'active',o.active)
   || case when can_edit or can_cost then jsonb_build_object('vendor',o.vendor,'ref',o.ref) else '{}'::jsonb end
   || case when can_cost then jsonb_build_object('cost',o.cost,'day',o.day,'issue',o.issue,'history',coalesce(s.points,'[]'::jsonb)) else '{}'::jsonb end
   order by o.label,o.vendor,o.id),'[]'::jsonb) into catalog
 from private.sf137_offers() o left join series s on s.offer_id=o.id
 where exists(select from used where used.oid=o.id)
   or (can_edit and o.active and (o.dept='cuisine' or private.can_read_catalog_department('salle')));
 return jsonb_build_object('rights',jsonb_build_object('edit',can_edit,'cost',can_cost,'margin',can_margin,
   'sale',can_sell,'brand',private.has_permission('chacroque.view','global')),
   'recipes',book,'offers',catalog);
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
   select jsonb_agg(jsonb_build_object('label',coalesce('Sous-recette · '||child.title,p.name,'Article introuvable'),
     'qty',v.item->'qty','unit',v.item->>'unit') order by v.ord) into ingredients
   from jsonb_array_elements(rec.items) with ordinality as v(item,ord)
     left join public.pilot_product_offers a on a.id=(v.item->>'offer')::uuid
     left join public.pilot_products p on p.id=a.product_id
     left join private.pilot_recipes child on child.id=(v.item->>'recipe')::uuid;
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

-- Deux dernières dates de factures pour la même offre au format inchangé.
-- Seules les variations et leurs justifications quittent la base.
create function private.sf140_moves(p_service text)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare answer jsonb; today date:=(now() at time zone 'Europe/Brussels')::date;
begin
 if auth.uid() is null or p_service is null or p_service not in ('cuisine','salle')
   or private.has_permission('articles.manage',p_service) is not true
   or private.can_read_catalog_department(p_service) is not true then
  raise exception 'MOVES_DENIED' using errcode='42501'; end if;
 with days as (
   select h.offer_id,d.document_date dt,
   case when bool_and(h.basis is not distinct from 'HT' and h.price_date is not distinct from d.document_date
     and h.pack_unit is not null and h.pack_unit is not distinct from o.pack_unit and
     h.pack_quantity is not distinct from o.pack_quantity and h.pack_quantity is not null and h.pack_quantity>0
     and h.pack_price is not null and h.pack_price>0) and count(distinct h.pack_price)=1
     then min(h.pack_price) end as price
   from public.pilot_price_history h join public.pilot_trade_documents d on d.id=h.document_id
    join public.pilot_product_offers o on o.id=h.offer_id and o.supplier_id=d.supplier_id
    join public.pilot_products p on p.id=o.product_id join public.suppliers s on s.id=o.supplier_id
   where d.kind='invoice' and d.phase='applied' and d.discarded_at is null and d.document_date between today-364 and today
    and o.currency='EUR' and p.active and o.active and s.active and p.department=p_service and p_service=any(d.departments)
    and not exists(select from unnest(d.departments) dep where private.has_permission('articles.manage',dep) is not true or private.can_read_catalog_department(dep) is not true)
   group by h.offer_id,d.document_date
 ), ranked as (
    select *,row_number() over(partition by offer_id order by dt desc) n from days
 ), changes as (
    select a.offer_id,a.dt,b.dt previous,a.price,b.price prior,(a.price-b.price)*100/b.price pct
    from ranked a join ranked b on a.offer_id=b.offer_id and a.n=1 and b.n=2
    where a.price<>b.price
 ), ten as (
    select *,row_number() over(partition by (pct>0) order by abs(pct) desc,dt desc,offer_id) pos from changes
 )
 select coalesce(jsonb_agg(jsonb_build_object('name',p.name,'supplier',s.name,'ref',o.supplier_reference,
    'pct',round(t.pct,2),'up',t.pct>0,'date',t.dt,'before',t.previous,'price',t.price,'prior',t.prior,
    'pack',o.pack_quantity,'unit',o.pack_unit) order by t.pos),'[]') into answer
 from ten t join public.pilot_product_offers o on o.id=t.offer_id join public.pilot_products p on p.id=o.product_id
 join public.suppliers s on s.id=o.supplier_id where t.pos<=10;
 return answer;
end
$$;
revoke all on function private.sf140_moves(text) from public,anon,authenticated;
grant execute on function private.sf140_moves(text) to authenticated;
create function public.pilot_price_moves(p_service text) returns jsonb language sql stable security invoker set search_path=''
 as $$select private.sf140_moves(p_service)$$;
revoke all on function public.pilot_price_moves(text) from public,anon,authenticated;
grant execute on function public.pilot_price_moves(text) to authenticated;
