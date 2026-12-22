-- Extend the existing, permission-checked history response without changing prices or grants.
DO $guard$
BEGIN
 IF md5(pg_get_functiondef('public.pilot_documents(text,uuid,jsonb)'::regprocedure))<>'6a7d50fcd77a0b58c8c6fa45a53d0298' THEN
  RAISE EXCEPTION 'Unexpected pilot_documents version';
 END IF;
END $guard$;
CREATE OR REPLACE FUNCTION public.pilot_documents(p_action text, p_request uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;v_existing public.pilot_trade_documents;
BEGIN

 IF p_action='delete_draft' THEN RETURN private.pilot_discard_draft('delete',p_request,p_payload);END IF;
 IF p_action='receipt' AND EXISTS(SELECT FROM private.pilot_operation_intents i WHERE i.id=p_request AND i.action='document_delete_draft' AND i.actor=auth.uid() AND i.department=p_payload->>'department') THEN RETURN private.pilot_discard_draft('receipt',p_request,p_payload);END IF;
 IF p_action='apply' AND EXISTS(SELECT FROM public.pilot_trade_documents x WHERE x.id=(p_payload->>'id')::uuid AND x.reading IS NOT NULL) THEN RAISE EXCEPTION 'USE_REVIEWED_SHARED_READING' USING ERRCODE='23514';END IF;
 IF p_action='receive' THEN RAISE EXCEPTION 'USE_VERSIONED_RECEIPT_CONTROL_PDF' USING ERRCODE='23514';END IF;
 IF p_action IN ('file','save') THEN
 SELECT * INTO v_existing FROM public.pilot_trade_documents WHERE id=(p_payload->>'id')::uuid;
 IF p_action='file' AND v_existing.receipt_state IN ('complete','pdf_pending') THEN RAISE EXCEPTION 'APPEND_REQUIRES_CURRENT_DRAFT' USING ERRCODE='40001';END IF;
 IF p_action='save' AND v_existing.receipt_state='complete' AND (nullif(p_payload->'document'->>'supplier_id','')::uuid IS DISTINCT FROM v_existing.supplier_id OR coalesce(p_payload->'document'->>'number','')<>v_existing.document_number) THEN RAISE EXCEPTION 'CONTROL_IDENTITY_CHANGED_REQUIRES_CORRECTION' USING ERRCODE='40001';END IF;
 END IF;
 result=private.pilot_documents_before_controls(p_action,p_request,p_payload);
 IF p_action='history' AND auth.uid() IS NOT NULL AND private.is_active_user()
    AND private.has_permission('articles.manage',p_payload->>'department') THEN
  -- The existing history read above checks department and offer access first.
  -- Only expose fields needed by the article detail, never a full receipt or AI job.
  result=result||jsonb_build_object('scans',(
   WITH linked AS (
    SELECT m.document_id, m.source_line_id, m.snapshot
    FROM private.pilot_catalogue_memories m WHERE m.offer_id=(p_payload->>'id')::uuid
    UNION ALL
    SELECT h.document_id,h.source_line_id,NULL::jsonb
    FROM public.pilot_price_history h
    WHERE h.offer_id=(p_payload->>'id')::uuid AND NOT EXISTS (
      SELECT 1 FROM private.pilot_catalogue_memories m WHERE m.offer_id=h.offer_id AND m.document_id=h.document_id)
   )
   SELECT coalesce(jsonb_agg(jsonb_build_object(
    'document_id',d.id,'document_number',d.document_number,'document_date',d.document_date,
    'scan_local',to_char(coalesce(j.completed_at,f.created_at,d.created_at) AT TIME ZONE 'Europe/Brussels','YYYY-MM-DD"T"HH24:MI:SS'),
    'time_source',CASE WHEN j.completed_at IS NOT NULL THEN 'scan' ELSE 'capture' END,
    'unit_price',m.snapshot->>'unit_price','line_total',m.snapshot->>'line_total',
    'quantity',m.snapshot->>'quantity','deposit',m.snapshot->>'deposit',
    'unit',coalesce(nullif(m.snapshot->>'pack_unit',''),m.snapshot->>'unit'),
    'pack_quantity',m.snapshot->>'pack_quantity','basis',m.snapshot->>'basis','currency',m.snapshot->>'currency',
    'uncertain',coalesce(m.snapshot->'uncertain_fields','[]'::jsonb),
    'derived',nullif(m.snapshot->>'price_derivation','') IS NOT NULL
   ) ORDER BY coalesce(j.completed_at,f.created_at,d.created_at),d.id,m.source_line_id),'[]'::jsonb)
   FROM linked m
   JOIN public.pilot_trade_documents d ON d.id=m.document_id
   JOIN public.pilot_product_offers o ON o.id=(p_payload->>'id')::uuid AND o.supplier_id=d.supplier_id
   JOIN public.pilot_products prod ON prod.id=o.product_id AND prod.department=p_payload->>'department'
   LEFT JOIN LATERAL (
     SELECT page->>'ai_scan_id' AS job, l->>'source_file_id' AS file_id
     FROM jsonb_array_elements(d.reading->'lines') l
     LEFT JOIN LATERAL jsonb_array_elements(d.reading->'pages') page
       ON page->>'file_id'=l->>'source_file_id'
     WHERE l->>'source_line_id'=m.source_line_id::text
     LIMIT 1
   ) src ON true
   LEFT JOIN public.pilot_document_files f ON f.document_id=d.id AND f.purpose='original' AND f.id::text=src.file_id
   LEFT JOIN private.pilot_ai_jobs j ON j.document_id=d.id AND j.file_id=f.id AND j.id::text=src.job AND j.state='completed'
   WHERE d.discarded_at IS NULL AND prod.department=ANY(d.departments)
    AND (m.snapshot IS NULL OR (d.receipt_state='complete' AND m.snapshot->>'department'=prod.department))
    AND private.pilot_document_access(d.id)
  ));
 END IF;
 IF p_action='read' THEN RETURN private.pilot_receipt_view((p_payload->>'id')::uuid);END IF;
 IF p_action='list' THEN RETURN coalesce((SELECT jsonb_agg(x||jsonb_build_object('search_articles',coalesce((SELECT jsonb_agg(coalesce(l->>'supplier_reference','')||' '||coalesce(l->>'description','')) FROM jsonb_array_elements(coalesce(d.reading->'lines',d.receipt_draft->'lines',d.payload->'lines','[]')||coalesce(d.reading->'missing_lines','[]')) l),'[]'),'supplier_candidate',coalesce(d.reading->>'supplier_candidate',''),'receipt_state',d.receipt_state,'not_received',coalesce((SELECT jsonb_agg(l->>'description') FROM jsonb_array_elements(coalesce(d.receipt_draft->'lines',d.reading->'lines','[]')) l WHERE private.pilot_receipt_missing(l)),'[]'::jsonb),'progress_summary',(SELECT jsonb_build_object('total',count(*),'checked',count(*) FILTER(WHERE private.pilot_receipt_review_valid(l) OR d.receipt_state IN ('complete','legacy_received')),'reading',count(*) FILTER(WHERE jsonb_array_length(coalesce(l->'uncertain_fields','[]'))>0)) FROM jsonb_array_elements(coalesce(d.reading->'lines',d.receipt_draft->'lines',d.payload->'lines','[]')) l WHERE l->>'type'='product'),'thumbnail_original',(SELECT to_jsonb(f) FROM public.pilot_document_files f WHERE f.document_id=d.id AND f.purpose='original' ORDER BY f.created_at,f.id LIMIT 1),'controller_label',(SELECT concat_ws(' ',p.prenom,p.nom) FROM public.profiles p WHERE p.id=d.received_by),'control_version',(SELECT max(v.version) FROM public.pilot_receipt_control_versions v WHERE v.document_id=d.id AND v.status IN ('completed','legacy')),'deviation_count',(SELECT count(*) FROM jsonb_array_elements(coalesce(d.receipt_draft->'lines',d.reading->'lines','[]')) l WHERE l->>'quantity_diff'='true' OR l->>'packaging_intact'='no' OR coalesce(l->>'incident_kind','')<>''),'completed_control_id',d.completed_control_id,'created_at',d.created_at,'original_name',(SELECT f.name FROM public.pilot_document_files f WHERE f.document_id=d.id AND f.purpose='original' ORDER BY f.created_at,f.id LIMIT 1))) FROM jsonb_array_elements(result) x JOIN public.pilot_trade_documents d ON d.id=(x->>'id')::uuid),'[]');END IF;
 RETURN result;
END$function$;
