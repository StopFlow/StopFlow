-- Publication du catalogue du pilote uniquement. Aucun retraitement des bons existants.
DO $guard$
BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='private.pilot_publish_receipt(uuid,text,uuid)'::regprocedure)
 IS DISTINCT FROM '9134eea0737b8672580f4ed470882218' THEN
  RAISE EXCEPTION 'STOPFLOW_RECEIPT_FUNCTION_CHANGED';
 END IF;
END $guard$;
CREATE OR REPLACE FUNCTION private.pilot_publish_receipt(did uuid, dep text, chosen uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE actor uuid=auth.uid(); d public.pilot_trade_documents; c public.pilot_receipt_control_versions; s public.suppliers; p public.pilot_products; o public.pilot_product_offers; h public.pilot_price_history;
 info jsonb; l jsonb; nm text; vat text; ref text; u text; tax text; v numeric; qty numeric; k integer; n integer; made integer=0; prices integer=0; skipped integer=0;
 no_refs boolean; internal_ref boolean; scanned boolean; billable boolean;
 prefix text; seqno bigint; name_key text; meta jsonb; existing_unit text;
 pack_size numeric; price_ok boolean; repeated boolean;
BEGIN
 IF actor IS NULL OR NOT private.is_active_user() OR dep IS NULL OR dep NOT IN ('cuisine','salle') OR NOT private.has_permission('articles.manage',dep) OR NOT private.pilot_document_access(did) THEN RAISE EXCEPTION 'CATALOGUE_ACCESS' USING ERRCODE='42501';END IF;
 SELECT * INTO d FROM public.pilot_trade_documents WHERE id=did FOR UPDATE;
 IF d.id IS NULL OR NOT dep=ANY(d.departments) THEN RAISE EXCEPTION 'CATALOGUE_DEPARTMENT' USING ERRCODE='42501';END IF;
 SELECT * INTO c FROM public.pilot_receipt_control_versions WHERE id=d.completed_control_id AND document_id=did AND status='completed';
 IF d.receipt_state<>'complete' OR c.id IS NULL OR c.pdf_file_id IS NULL THEN RAISE EXCEPTION 'CATALOGUE_CONTROL_NOT_COMPLETED' USING ERRCODE='23514';END IF;
 info=coalesce(d.reading->'supplier_details','{}');nm=btrim(coalesce(nullif(info->>'trade_name',''),nullif(info->>'name',''),d.reading->>'supplier_candidate',''));vat=regexp_replace(upper(coalesce(info->>'vat_number','')),'[^A-Z0-9]','','g');
 IF chosen IS NOT NULL AND d.supplier_id IS NOT NULL AND chosen<>d.supplier_id THEN RAISE EXCEPTION 'CATALOGUE_SUPPLIER_ALREADY_LINKED' USING ERRCODE='40001';END IF;
 IF coalesce(d.supplier_id,chosen) IS NOT NULL THEN
  SELECT * INTO s FROM public.suppliers WHERE id=coalesce(d.supplier_id,chosen) AND active AND private.pilot_supplier_in_department(id,dep);
  IF s.id IS NULL THEN RAISE EXCEPTION 'CATALOGUE_SUPPLIER_ACCESS' USING ERRCODE='42501';END IF;
 ELSE
  IF nm='' THEN RETURN jsonb_build_object('status','supplier_required','products',0,'prices',0);END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('receipt-supplier:'||lower(nm),39));
  SELECT count(*) INTO n FROM public.suppliers z WHERE z.active AND ((vat<>'' AND regexp_replace(upper(coalesce(z.vat_number,'')),'[^A-Z0-9]','','g')=vat) OR lower(btrim(z.name))=lower(nm));
  IF n>1 THEN RETURN jsonb_build_object('status','supplier_ambiguous','products',0,'prices',0);END IF;
  SELECT * INTO s FROM public.suppliers z WHERE z.active AND ((vat<>'' AND regexp_replace(upper(coalesce(z.vat_number,'')),'[^A-Z0-9]','','g')=vat) OR lower(btrim(z.name))=lower(nm));
  IF s.id IS NOT NULL AND (NOT private.pilot_supplier_in_department(s.id,dep) OR (vat<>'' AND coalesce(s.vat_number,'')<>'' AND regexp_replace(upper(s.vat_number),'[^A-Z0-9]','','g')<>vat)) THEN RETURN jsonb_build_object('status','supplier_ambiguous','products',0,'prices',0);END IF;
  IF s.id IS NULL THEN
   IF NOT private.has_permission('suppliers.manage',dep) THEN RETURN jsonb_build_object('status','supplier_required','products',0,'prices',0);END IF;
   SELECT * INTO s FROM jsonb_populate_record(NULL::public.suppliers,public.pilot_operations('supplier',gen_random_uuid(),jsonb_build_object('department',dep,'id',gen_random_uuid(),'version',NULL,'name',nm,'order_email','','departments',d.departments,'contact_details',jsonb_build_object('email',coalesce(info->>'email',''),'phone',coalesce(info->>'phone',''),'address',coalesce(info->>'address',''),'vat_number',coalesce(info->>'vat_number',''),'contact_name',coalesce(info->>'contact_name','')))));
  END IF;
 END IF;
 -- Only association metadata is updated; readings, measurements, completed snapshots and files stay immutable.
 IF d.supplier_id IS NULL THEN UPDATE public.pilot_trade_documents SET supplier_id=s.id,revision=revision+1,updated_at=now() WHERE id=did;END IF;
 -- Consider every page, including missing items. Never infer a supplier code
 -- from a row number, an isolated gap or an unconfirmed OCR reference.
 no_refs=NOT EXISTS (
  SELECT FROM jsonb_array_elements(coalesce(c.snapshot->'control'->'lines','[]') ||
    coalesce(d.reading->'lines','[]') || coalesce(d.reading->'missing_lines','[]')) a
  WHERE coalesce(a->>'type','product')='product' AND btrim(coalesce(a->>'supplier_reference',''))<>''
 );
 IF no_refs THEN
  PERFORM pg_advisory_xact_lock(hashtextextended('internal-ref:'||s.id::text,17));
  prefix=left(regexp_replace(upper(s.name),'[^A-Z0-9]','','g')||'XXX',3)||'-';
  SELECT coalesce(max(substring(z.supplier_reference from 5)::bigint),0) INTO seqno
   FROM public.pilot_product_offers z WHERE z.supplier_id=s.id AND upper(z.supplier_reference)~('^'||prefix||'[0-9]{1,12}$');
 END IF;
 FOR l IN SELECT value FROM jsonb_array_elements(c.snapshot->'control'->'lines') LOOP
  IF l->>'type'<>'product' OR l->>'missing'='true' OR l->>'incident_kind'='missing' OR coalesce(l->>'received_quantity','')~'^0+([.,]0+)?$' THEN CONTINUE;END IF;
  ref=btrim(coalesce(l->>'supplier_reference',''));u=lower(btrim(coalesce(nullif(l->>'pack_unit',''),l->>'unit','')));u=CASE u WHEN 'pièce' THEN 'piece' WHEN 'pièces' THEN 'piece' WHEN 'pieces' THEN 'piece' WHEN 'pc' THEN 'piece' WHEN 'kgs' THEN 'kg' ELSE u END;
  u=CASE
   WHEN rtrim(u,'.') IN ('pc','pcs','pce','pces','piece','pieces','pièce','pièces') THEN 'piece'
   WHEN rtrim(u,'.') IN ('kg','kgs','kilo','kilos','kilogramme','kilogrammes') THEN 'kg'
   WHEN rtrim(u,'.') IN ('g','gr','grs','gramme','grammes') THEN 'g'
   WHEN rtrim(u,'.') IN ('l','lt','ltr','litre','litres','liter','liters') THEN 'l'
   WHEN rtrim(u,'.') IN ('ml','millilitre','millilitres') THEN 'ml'
   WHEN rtrim(u,'.') IN ('cl','centilitre','centilitres') THEN 'cl'
   ELSE u END;
  internal_ref=ref='' AND no_refs;
  name_key=lower(btrim(regexp_replace(coalesce(l->>'description',''),'[[:space:]]+',' ','g')));
  IF name_key='' OR length(ref)>100 OR ref ~ '[?�]' OR
     coalesce(l->'uncertain_fields','[]') ? 'reread_unmatched' OR (NOT internal_ref AND (ref='' OR coalesce(l->'uncertain_fields','[]') ? 'supplier_reference')) THEN
   skipped=skipped+1;CONTINUE;
  END IF;
  scanned=EXISTS(SELECT FROM jsonb_array_elements(d.reading->'lines') r
    WHERE r->>'source_line_id'=l->>'source_line_id' AND nullif(r->>'source_file_id','') IS NOT NULL AND r->>'type'='product');
  billable=u IN ('kg','g','l','cl','ml','piece') AND NOT (coalesce(l->'uncertain_fields','[]') ?| ARRAY['unit','pack_unit','pack_quantity']);
  IF NOT billable THEN
   -- A column number read in the unit field is not a unit. Retain the
   -- identified article without posting a price per kg or per piece.
   -- A confirmed product with an exact code may be remembered without a tariff.
   IF NOT scanned OR coalesce(l->>'received_quantity','') !~ '^[0-9]{1,7}([.,][0-9]{1,3})?$'
     OR coalesce(l->'uncertain_fields','[]') ? 'description'
     OR name_key ~ '^[^a-z0-9]*(offre|promo(tion)?|remise|r[ée]duction|ristourne|rabais|escompte|total|sous.total|tva|report|((achetez|prenez|ht) )?(plus|[+]) (et )?payez)( |$)'
   THEN skipped=skipped+1;CONTINUE;END IF;
   u='à préciser';
  END IF;
  meta=jsonb_build_object('receipt_description',l->>'description','price_unit',u);
  IF NOT billable THEN meta=meta||jsonb_build_object('unit_source','unconfirmed');END IF;
  IF internal_ref THEN
   IF EXISTS(SELECT FROM private.pilot_catalogue_memories mem WHERE mem.document_id=did
     AND mem.source_line_id=(l->>'source_line_id')::uuid) THEN CONTINUE;END IF;
   IF NOT scanned OR length(name_key)>160 OR coalesce(l->'uncertain_fields','[]') ?| ARRAY['description','reread_unmatched']
    OR name_key ~ '^[^a-z0-9]*(offre|promo(tion)?|remise|r[ée]duction|ristourne|rabais|escompte|total|sous.total|tva|report|((achetez|prenez|ht) )?(plus|[+]) (et )?payez)( |$)'
    OR coalesce(l->>'received_quantity','') !~ '^[0-9]{1,7}([.,][0-9]{1,3})?$' THEN
    skipped=skipped+1;CONTINUE;
   END IF;
   -- Keep the reference on the catalogue offer only, never on the printed source.
   SELECT count(*),min(z.supplier_reference),min(x.unit) INTO n,ref,existing_unit
    FROM public.pilot_product_offers z JOIN public.pilot_products x ON x.id=z.product_id
    WHERE z.supplier_id=s.id AND z.active AND x.active AND x.department=dep
     AND z.characteristics->>'reference_origin'='internal'
     AND lower(btrim(regexp_replace(coalesce(nullif(z.characteristics->>'receipt_description',''),x.name),'[[:space:]]+',' ','g')))=name_key;
   IF n>1 OR (n=1 AND (coalesce(ref,'')='' OR (billable AND existing_unit NOT IN ('à préciser',u)))) THEN
    skipped=skipped+1;CONTINUE;
   END IF;
   IF n=0 THEN
    seqno=seqno+1;
    IF seqno>999999999999 THEN skipped=skipped+1;CONTINUE;END IF;
    ref=prefix||lpad(seqno::text,greatest(2,length(seqno::text)),'0');
   END IF;
   meta=meta||jsonb_build_object('reference_origin','internal');
  END IF;
  -- Exact strings: letters and leading zeros survive. No fuzzy product merge.
  PERFORM pg_advisory_xact_lock(hashtextextended(s.id::text||':'||ref,17));
  SELECT count(*) INTO n FROM public.pilot_product_offers z JOIN public.pilot_products x ON x.id=z.product_id WHERE z.supplier_id=s.id AND z.supplier_reference=ref AND z.active;
  IF n>1 THEN skipped=skipped+1;CONTINUE;END IF;
  SELECT z.* INTO o FROM public.pilot_product_offers z JOIN public.pilot_products x ON x.id=z.product_id WHERE z.supplier_id=s.id AND z.supplier_reference=ref AND z.active AND x.department=dep AND x.active;
  IF n=1 AND (o.id IS NULL OR internal_ref IS DISTINCT FROM coalesce(o.characteristics->>'reference_origin'='internal',false)) THEN skipped=skipped+1;CONTINUE;END IF;
  IF o.id IS NULL THEN
   INSERT INTO public.pilot_products(department,name,unit,target,updated_by) VALUES(dep,left(l->>'description',160),u,0,actor) RETURNING * INTO p;
   INSERT INTO public.pilot_product_offers(product_id,supplier_id,supplier_reference,updated_by,characteristics) VALUES(p.id,s.id,ref,actor,meta) RETURNING * INTO o;made=made+1;
  END IF;
  -- One offer, one priced observation per physical document. Lock above serializes
  -- publication by supplier/reference. Never change archived controls or originals.
  price_ok=coalesce(billable AND d.document_date IS NOT NULL AND l->>'currency'='EUR'
   AND coalesce(l->>'unit_price','') ~ '^[0-9]{1,9}([.,][0-9]{1,4})?$'
   AND coalesce(l->>'quantity','') ~ '^[0-9]{1,7}([.,][0-9]{1,3})?$'
   AND coalesce(l->>'pack_quantity','') ~ '^([0-9]{1,7}([.,][0-9]{1,3})?)?$'
   AND NOT (coalesce(l->'uncertain_fields','[]') ?| ARRAY['quantity','unit_price','line_total','deposit','currency'])
   AND NOT (coalesce(d.reading->'uncertain_header_fields','[]') ? 'date'
            AND NOT coalesce(d.reading->'header_corrected_fields','[]') ? 'date'),false);
  IF price_ok THEN
   v=replace(l->>'unit_price',',','.')::numeric;
   qty=replace(l->>'quantity',',','.')::numeric;
   pack_size=coalesce(nullif(replace(l->>'pack_quantity',',','.'),'')::numeric,1);
   tax=CASE WHEN l->>'basis' IN ('HT','TTC') AND NOT coalesce(l->'uncertain_fields','[]') ? 'basis' THEN l->>'basis' END;
   price_ok=qty>0 AND qty<=1000000 AND pack_size>0 AND pack_size<=1000000 AND v<=100000000
    AND (o.pack_price IS NULL OR private.pilot_unit_factor(o.pack_unit,u) IS NOT NULL);
   IF coalesce(l->>'line_total','')<>'' THEN
    IF l->>'line_total' !~ '^[0-9]{1,12}([.,][0-9]{1,4})?$' THEN price_ok=false;
    ELSIF abs(qty*v-replace(l->>'line_total',',','.')::numeric)>0.02 THEN price_ok=false;
    END IF;
   END IF;
   -- A lot split with different prices cannot safely be reduced to the first row.
   IF NOT internal_ref AND EXISTS(
    SELECT FROM jsonb_array_elements(c.snapshot->'control'->'lines') other
    WHERE btrim(other->>'supplier_reference')=ref AND other->>'type'='product'
     AND other->>'source_line_id' IS DISTINCT FROM l->>'source_line_id'
     AND coalesce(other->>'incident_kind','')<>'missing'
     AND coalesce(other->>'received_quantity','') !~ '^0+([.,]0+)?$'
     AND (replace(other->>'unit_price',',','.'),other->>'basis',other->>'currency',
          lower(btrim(coalesce(nullif(other->>'pack_unit',''),other->>'unit',''))),other->>'pack_quantity')
      IS DISTINCT FROM (replace(l->>'unit_price',',','.'),l->>'basis',l->>'currency',
          lower(btrim(coalesce(nullif(l->>'pack_unit',''),l->>'unit',''))),l->>'pack_quantity')
   ) THEN price_ok=false;END IF;
  END IF;
  IF price_ok THEN
   SELECT EXISTS(
    SELECT FROM public.pilot_price_history ph JOIN public.pilot_trade_documents t ON t.id=ph.document_id
    WHERE ph.offer_id=o.id AND (ph.document_id=did OR (
       nullif(btrim(d.document_number),'') IS NOT NULL AND t.supplier_id=s.id
       AND t.document_date=d.document_date AND btrim(t.document_number)=btrim(d.document_number)
       AND t.discarded_at IS NULL AND t.receipt_state IN ('complete','legacy_received')))
   ) INTO repeated;
   IF NOT repeated THEN
    SELECT coalesce(max(line_number),-1)+1 INTO k FROM public.pilot_price_history WHERE document_id=did;
    INSERT INTO public.pilot_price_history(offer_id,document_id,line_number,source_line_id,price_date,pack_quantity,pack_unit,pack_price,basis,quantity,discount)
     VALUES(o.id,did,k,(l->>'source_line_id')::uuid,d.document_date,pack_size,u,v,tax,qty,0) RETURNING * INTO h;
    IF o.price_date IS NULL OR h.price_date>=o.price_date THEN
     UPDATE public.pilot_product_offers SET pack_quantity=pack_size,pack_unit=u,pack_price=v,price_basis=tax,
      price_date=h.price_date,price_source=h.id,version=version+1,updated_by=actor,
      characteristics=(characteristics-'unit_source')||jsonb_build_object('price_unit',u)
      WHERE id=o.id;
    END IF;
    prices=prices+1;
   ELSIF NOT EXISTS(SELECT FROM public.pilot_price_history ph WHERE ph.offer_id=o.id AND ph.document_id=did) THEN
    -- A second capture remains available for review without replacing the first price.
    skipped=skipped+1;
   END IF;
  ELSIF coalesce(l->>'unit_price','')<>'' OR NOT billable THEN
   skipped=skipped+1;
  END IF;
  INSERT INTO private.pilot_catalogue_memories(document_id,source_line_id,offer_id,actor,snapshot) VALUES(did,(l->>'source_line_id')::uuid,o.id,actor,l) ON CONFLICT(document_id,source_line_id) DO NOTHING;
 END LOOP;
 INSERT INTO private.pilot_document_audit(document_id,actor,action,revision,details) VALUES(did,actor,'catalogue_after_control',d.revision,jsonb_build_object('supplier_id',s.id,'products_created',made,'prices_recorded',prices,'review',skipped));
 RETURN jsonb_build_object('status',CASE WHEN skipped>0 THEN 'partial' ELSE 'confirmed' END,'supplier_id',s.id,'products',made,'prices',prices,'review',skipped);
END $function$;
