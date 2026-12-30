-- Optimise the read without changing the existing payload or grants.
create or replace function public.pilot_purchase_book() returns jsonb
language plpgsql stable security definer set search_path = ''
as $book$
declare
  allowed text[];
  supplier_scopes text[];
  readable text[];
  result jsonb;
begin
  if auth.uid() is null or not private.is_active_user() then
    raise exception 'PURCHASE_ACCESS' using errcode='42501';
  end if;
  select array_agg(dep order by dep) into allowed
    from unnest(array['cuisine','salle','nettoyage']) as dep
    where private.has_permission('articles.manage',dep)
      and private.can_read_catalog_department(dep);
  if coalesce(cardinality(allowed),0)=0 then
    raise exception 'PURCHASE_ACCESS' using errcode='42501';
  end if;
  select array_agg(dep order by dep) into supplier_scopes from unnest(allowed) dep
    where private.has_permission('suppliers.manage',dep);
  -- Even an author cannot read a document containing an unreadable service.
  select array_agg(dep) into readable
    from unnest(array['cuisine','salle','nettoyage']) as dep
    where private.can_read_catalog_department(dep);
  with visible as materialized (
    select d.id,d.supplier_id,d.departments,d.document_date,d.document_number,d.kind,d.phase
      from public.pilot_trade_documents d
      where d.departments && allowed and d.discarded_at is null
        and d.phase in ('draft','applied') and d.kind in ('invoice','delivery')
        -- The active caller already passed both catalogue and articles.manage
        -- for every member of allowed. Those are sufficient for READ access
        -- to non-discarded documents wholly in that set. Mixed-scope documents
        -- still need the full author/history/department check. No write path.
        and case when d.departments <@ allowed then true
                 when not (d.departments <@ readable) then false
                 else private.pilot_document_access(d.id) end
  ), items as materialized (
    select p.id as pid,p.name,p.department,p.unit,p.category,p.active,
           o.id as oid,o.supplier_id as sid,o.supplier_reference,o.pack_unit,o.pack_quantity,
           o.pack_price,o.price_date,o.price_basis,o.price_source,o.currency,
           o.characteristics->>'receipt_description' as original,
           o.characteristics->>'format' as fmt,
           o.characteristics->>'invoice_description' as alias_name
    from public.pilot_products p
    left join public.pilot_product_offers o on o.product_id=p.id and o.active
    where p.department=any(allowed)
  ), history as (
    select h.offer_id, jsonb_agg(jsonb_build_array(
       case when h.price_date=d.document_date then d.document_date end,d.document_number,
       h.pack_price,h.pack_quantity,h.pack_unit,h.basis,h.quantity,d.kind,d.phase,
       h.id=i.price_source,d.id) order by d.document_date,d.document_number,h.id) as points
    from public.pilot_price_history h join items i on i.oid=h.offer_id
    join visible d on d.id=h.document_id and d.supplier_id=i.sid and i.department=any(d.departments)
    group by h.offer_id
  ), adjustments as (
    select r.offer_id,jsonb_agg(jsonb_build_array(r.source_date,r.source_number,r.quantity,
      r.pack_price,r.pack_quantity,r.pack_unit,r.source_kind) order by r.source_date,r.source_number) as entries
    from private.pilot_purchase_returns r join items i on i.oid=r.offer_id and i.sid=r.supplier_id
    where r.source_kind='credit' or exists (select from visible v where v.supplier_id=i.sid
      and v.document_date=r.source_date and v.document_number=r.source_number and v.kind='invoice' and v.phase='applied')
    group by r.offer_id
  ), vendors as (
    select s.id,s.name,s.active,array(select sd.department from public.pilot_supplier_departments sd
      where sd.supplier_id=s.id and sd.department=any(supplier_scopes) order by sd.department) as scopes,
      coalesce(nullif(btrim(s.order_email),''),nullif(btrim(s.email),''),nullif(btrim(s.phone),'')) is not null as contact,
      nullif(btrim(s.contact_name),'') as person
    from public.suppliers s
    where exists (select from items i where i.sid=s.id)
       or exists (select from public.pilot_supplier_departments sd where sd.supplier_id=s.id and sd.department=any(supplier_scopes))
  )
  select jsonb_build_object(
    'asof',(statement_timestamp() at time zone 'Europe/Brussels')::date,
    'services',allowed,
    'vendors',coalesce((select jsonb_agg(jsonb_build_array(v.id,v.name,v.active,v.scopes,
        case when cardinality(v.scopes)>0 then v.contact end,
        case when cardinality(v.scopes)>0 then v.person end) order by v.name,v.id) from vendors v),'[]'::jsonb),
    'rows',coalesce((select jsonb_agg(jsonb_build_array(i.pid,i.name,i.department,i.unit,i.category,
       i.sid,i.supplier_reference,i.pack_unit,i.pack_quantity,i.pack_price,i.price_date,i.price_basis,i.original,i.fmt,
       coalesce(h.points,'[]'::jsonb),i.oid,i.active,i.currency,i.alias_name,coalesce(a.entries,'[]'::jsonb))
       order by i.name,i.pid,i.oid)
       from items i left join history h on h.offer_id=i.oid left join adjustments a on a.offer_id=i.oid),'[]'::jsonb)
  ) into result;
  return result;
end;
$book$;

-- Revalidate all permissions and data even on a repeat visit. Do not retain
-- server snapshots. A matching digest saves the wire transfer and client work.
create function public.pilot_purchase_snapshot(p_previous text)
returns jsonb language plpgsql stable security invoker set search_path = ''
as $snapshot$
declare
  content jsonb := public.pilot_purchase_book();
  stamp text := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(content::text, 'UTF8')), 'hex');
begin
  if p_previous = stamp then
    return jsonb_build_object('stamp',stamp,'unchanged',true);
  end if;
  return jsonb_build_object('stamp',stamp,'book',content);
end;
$snapshot$;
revoke all on function public.pilot_purchase_snapshot(text) from public, anon;
grant execute on function public.pilot_purchase_snapshot(text) to authenticated;
