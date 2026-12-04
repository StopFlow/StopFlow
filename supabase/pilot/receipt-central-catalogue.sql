-- Pilot only. Finalized control is the price source; immutable controls/PDFs are not rewritten.
SET LOCAL statement_timeout='25s'; SET LOCAL lock_timeout='3s';
-- A price with an unknown tax basis must stay unknown, never silently HT.
ALTER TABLE public.pilot_price_history ALTER COLUMN basis DROP NOT NULL;
CREATE OR REPLACE FUNCTION private.pilot_publish_receipt(did uuid, dep text, chosen uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE actor uuid=auth.uid(); d public.pilot_trade_documents; c public.pilot_receipt_control_versions; s public.suppliers; p public.pilot_products; o public.pilot_product_offers; h public.pilot_price_history;
 info jsonb; l jsonb; nm text; vat text; ref text; u text; tax text; v numeric; qty numeric; k integer; n integer; made integer=0; prices integer=0; skipped integer=0;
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
 FOR l IN SELECT value FROM jsonb_array_elements(c.snapshot->'control'->'lines') LOOP
  IF l->>'type'<>'product' OR l->>'missing'='true' OR l->>'incident_kind'='missing' OR coalesce(l->>'received_quantity','')~'^0+([.,]0+)?$' THEN CONTINUE;END IF;
  ref=btrim(coalesce(l->>'supplier_reference',''));u=lower(btrim(coalesce(nullif(l->>'pack_unit',''),l->>'unit','')));u=CASE u WHEN 'pièce' THEN 'piece' WHEN 'pièces' THEN 'piece' WHEN 'pieces' THEN 'piece' WHEN 'pc' THEN 'piece' WHEN 'kgs' THEN 'kg' ELSE u END;
  IF ref='' OR length(ref)>100 OR coalesce(l->'uncertain_fields','[]') ? 'supplier_reference' OR btrim(coalesce(l->>'description',''))='' OR u NOT IN ('kg','g','l','cl','ml','piece') THEN skipped=skipped+1;CONTINUE;END IF;
  -- Exact strings: letters and leading zeros survive. No fuzzy product merge.
  PERFORM pg_advisory_xact_lock(hashtextextended(s.id::text||':'||ref,17));
  SELECT count(*) INTO n FROM public.pilot_product_offers z JOIN public.pilot_products x ON x.id=z.product_id WHERE z.supplier_id=s.id AND z.supplier_reference=ref AND z.active;
  IF n>1 THEN skipped=skipped+1;CONTINUE;END IF;
  SELECT z.* INTO o FROM public.pilot_product_offers z JOIN public.pilot_products x ON x.id=z.product_id WHERE z.supplier_id=s.id AND z.supplier_reference=ref AND z.active AND x.department=dep AND x.active;
  IF n=1 AND o.id IS NULL THEN skipped=skipped+1;CONTINUE;END IF;
  IF o.id IS NULL THEN
   INSERT INTO public.pilot_products(department,name,unit,target,updated_by) VALUES(dep,left(l->>'description',160),u,0,actor) RETURNING * INTO p;
   INSERT INTO public.pilot_product_offers(product_id,supplier_id,supplier_reference,updated_by,characteristics) VALUES(p.id,s.id,ref,actor,jsonb_build_object('receipt_description',l->>'description','price_unit',u)) RETURNING * INTO o;made=made+1;
  END IF;
  IF coalesce(l->>'unit_price','')~'^[0-9]{1,9}([.,][0-9]{1,4})?$' AND NOT coalesce(l->'uncertain_fields','[]') ? 'unit_price' AND l->>'currency'='EUR' AND coalesce(l->>'quantity','')~'^[0-9]{1,7}([.,][0-9]{1,3})?$' AND (replace(l->>'quantity',',','.'))::numeric>0 AND d.document_date IS NOT NULL THEN
   v=replace(l->>'unit_price',',','.')::numeric;qty=replace(l->>'quantity',',','.')::numeric;tax=CASE WHEN l->>'basis' IN ('HT','TTC') THEN l->>'basis' ELSE NULL END;
   IF NOT EXISTS(SELECT FROM public.pilot_price_history ph WHERE ph.offer_id=o.id AND ph.document_id=did) THEN
    SELECT coalesce(max(line_number),-1)+1 INTO k FROM public.pilot_price_history WHERE document_id=did;
    INSERT INTO public.pilot_price_history(offer_id,document_id,line_number,source_line_id,price_date,pack_quantity,pack_unit,pack_price,basis,quantity,discount) VALUES(o.id,did,k,(l->>'source_line_id')::uuid,d.document_date,1,u,v,tax,qty,0) RETURNING * INTO h;
    IF o.price_date IS NULL OR h.price_date>=o.price_date THEN UPDATE public.pilot_product_offers SET pack_quantity=1,pack_unit=u,pack_price=v,price_basis=tax,price_date=h.price_date,price_source=h.id,version=version+1,updated_by=actor,updated_at=now() WHERE id=o.id;END IF;prices=prices+1;
   END IF;
  END IF;
  INSERT INTO private.pilot_catalogue_memories(document_id,source_line_id,offer_id,actor,snapshot) VALUES(did,(l->>'source_line_id')::uuid,o.id,actor,l) ON CONFLICT(document_id,source_line_id) DO NOTHING;
 END LOOP;
 INSERT INTO private.pilot_document_audit(document_id,actor,action,revision,details) VALUES(did,actor,'catalogue_after_control',d.revision,jsonb_build_object('supplier_id',s.id,'products_created',made,'prices_recorded',prices,'review',skipped));
 RETURN jsonb_build_object('status',CASE WHEN skipped>0 THEN 'partial' ELSE 'confirmed' END,'supplier_id',s.id,'products',made,'prices',prices,'review',skipped);
END $fn$;
REVOKE ALL ON FUNCTION private.pilot_publish_receipt(uuid,text,uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.pilot_receipt_catalogue(p_action text,p_request uuid,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE r jsonb; prev private.pilot_operation_intents; actor uuid=auth.uid();dep text=p_payload->>'department';did uuid=(p_payload->>'id')::uuid;
BEGIN
 IF actor IS NULL OR NOT private.is_active_user() OR NOT private.has_permission('articles.manage',dep) OR NOT private.pilot_document_access(did) OR p_action<>'sync' OR p_request IS NULL THEN RAISE EXCEPTION 'CATALOGUE_ACCESS' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM public.pilot_trade_documents WHERE id=did FOR UPDATE;
 SELECT * INTO prev FROM private.pilot_operation_intents WHERE id=p_request;
 IF prev.id IS NOT NULL THEN IF prev.actor<>actor OR prev.action<>'receipt_catalogue_sync' OR prev.payload<>p_payload THEN RAISE EXCEPTION 'REQUEST_PAYLOAD_CHANGED' USING ERRCODE='22023';END IF;RETURN prev.result;END IF;
 r=private.pilot_publish_receipt(did,dep,nullif(p_payload->>'supplier_id','')::uuid);
 INSERT INTO private.pilot_operation_intents(id,actor,action,department,payload,result) VALUES(p_request,actor,'receipt_catalogue_sync',dep,p_payload,r);RETURN r;
END $fn$;
REVOKE ALL ON FUNCTION public.pilot_receipt_catalogue(text,uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pilot_receipt_catalogue(text,uuid,jsonb) TO authenticated;
-- Keep the existing function, owner and ACLs; fail on an unexpected source.
DO $patch$ DECLARE src text; needle text;BEGIN
 SELECT pg_get_functiondef('public.pilot_receipt_controls(text,uuid,jsonb)'::regprocedure) INTO src;
 IF md5((SELECT prosrc FROM pg_proc WHERE oid='public.pilot_receipt_controls(text,uuid,jsonb)'::regprocedure))<>'6571700e32555fb5fdf07d8dfda4e41c' THEN RAISE EXCEPTION 'CONTROL_SOURCE_CHANGED';END IF;
 needle=' END IF;result=to_jsonb(v_job);END IF;';
 IF position(needle IN src)=0 THEN RAISE EXCEPTION 'FINALIZE_ANCHOR_CHANGED';END IF;
 src=replace(src,needle,$new$
 END IF;
 IF p_action='finalize' AND v_job.status='completed' AND private.has_permission('articles.manage',dep) THEN
  BEGIN PERFORM private.pilot_publish_receipt(did,dep);EXCEPTION WHEN OTHERS THEN
   -- The control remains valid. Catalogue recovery is a separate explicit action, with a safe audit code.
   INSERT INTO private.pilot_document_audit(document_id,actor,action,revision,details) VALUES(did,v_actor,'catalogue_pending',v_doc.revision,jsonb_build_object('sqlstate',SQLSTATE));
  END;
 END IF;
 result=to_jsonb(v_job);END IF;
$new$);EXECUTE src;
 -- Prices can no longer be written by a draft's old catalogue endpoint.
 SELECT pg_get_functiondef('public.pilot_document_reading(text,uuid,jsonb)'::regprocedure) INTO src;
 IF md5((SELECT prosrc FROM pg_proc WHERE oid='public.pilot_document_reading(text,uuid,jsonb)'::regprocedure))<>'1b250b6423731768c268b93f8e15784d' THEN RAISE EXCEPTION 'READING_SOURCE_CHANGED';END IF;
 needle=' ELSIF p_action=''catalogue'' THEN';IF position(needle IN src)=0 THEN RAISE EXCEPTION 'CATALOGUE_ANCHOR_CHANGED';END IF;
 src=replace(src,needle,needle||$new$
 IF EXISTS(SELECT FROM jsonb_array_elements(doc.reading->'lines') z WHERE z->>'confirm_price'='true') AND doc.receipt_state<>'complete' THEN RAISE EXCEPTION 'PRICE_AFTER_CONTROL' USING ERRCODE='23514';END IF;
$new$);EXECUTE src;
END $patch$;
NOTIFY pgrst,'reload schema';
