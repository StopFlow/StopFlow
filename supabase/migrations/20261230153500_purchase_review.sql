-- Supplemental returns verified against invoices/credit notes are for reporting only.
-- No price, order, tax or inventory change. No business records in this migration.
create table private.pilot_purchase_returns (
  offer_id uuid not null references public.pilot_product_offers(id),
  supplier_id uuid not null references public.suppliers(id),
  source_number text not null check (length(btrim(source_number)) between 1 and 120),
  source_date date not null,
  source_kind text not null check (source_kind in ('invoice','credit')),
  source_line text not null check (length(btrim(source_line)) between 1 and 80),
  quantity numeric(16,6) not null check (quantity > 0),
  pack_price numeric(16,6) not null check (pack_price >= 0),
  pack_quantity numeric(16,6) not null check (pack_quantity > 0),
  pack_unit text not null,
  checked_at timestamptz not null default now(),
  primary key (supplier_id,source_date,source_kind,source_number,source_line)
);
alter table private.pilot_purchase_returns enable row level security;
revoke all on private.pilot_purchase_returns from public, anon, authenticated;

-- One compact, consistent read across departments this user manages.
-- Documents spanning several departments must pass the existing per-document gate.
create function public.pilot_purchase_book() returns jsonb
language plpgsql stable security definer set search_path = ''
as $book$
declare
  allowed text[];
  supplier_scopes text[];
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
  with visible as materialized (
    select d.id,d.supplier_id,d.departments,d.document_date,d.document_number,d.kind,d.phase
      from public.pilot_trade_documents d
      where d.departments && allowed and d.discarded_at is null
        and d.phase in ('draft','applied') and d.kind in ('invoice','delivery')
        and private.pilot_document_access(d.id)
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
revoke all on function public.pilot_purchase_book() from public, anon;
grant execute on function public.pilot_purchase_book() to authenticated;
