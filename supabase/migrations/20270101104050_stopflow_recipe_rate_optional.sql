-- Le tarif est facultatif. En présence de temps sans tarif, le coût
-- de fabrication reste incomplet. Conserver les montants déjà saisis.
alter table private.pilot_recipes
 alter column hourly_rate drop default,
 alter column hourly_rate drop not null;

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
 return jsonb_build_object('id',p_id,'revision',rec.revision);
end
$$;
