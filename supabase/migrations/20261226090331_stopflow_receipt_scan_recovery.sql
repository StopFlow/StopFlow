-- Keep concurrent scans and the trash on the same document lock.
-- Patch only the reviewed definitions, preserving function signatures, owners,
-- privileges, search paths and all other controls. No data backfill.
DO $guard$
DECLARE
  scan_fn regprocedure := 'private.pilot_ai_scans(text,uuid,jsonb,text)'::regprocedure;
  discard_fn regprocedure := 'private.pilot_discard_draft(text,uuid,jsonb)'::regprocedure;
  docs_fn regprocedure := 'public.pilot_documents(text,uuid,jsonb)'::regprocedure;
  src text;
  patched text;
BEGIN
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=scan_fn) IS DISTINCT FROM '4b0d9b6bdf6ced6c0a5fd8a33336000d'
     OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=discard_fn) IS DISTINCT FROM '3b77db2fdfb46f3003842591d247aedc'
     OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=docs_fn) IS DISTINCT FROM '314352c70caf45acc891e3401144b541'
  THEN RAISE EXCEPTION 'RECEIPT_SCAN_BASE_CHANGED'; END IF;

  -- Hold the lock only for the short RPC, never across the provider call.
  src := pg_get_functiondef(scan_fn);
  patched := replace(src,
    'SELECT * INTO doc FROM public.pilot_trade_documents WHERE id=did;',
    $lock$SELECT * INTO doc FROM public.pilot_trade_documents WHERE id=did FOR UPDATE;
 IF doc.discarded_at IS NOT NULL THEN RAISE EXCEPTION 'AI_SCAN_ACCESS' USING ERRCODE='42501'; END IF;$lock$);
  IF patched=src THEN RAISE EXCEPTION 'RECEIPT_SCAN_LOCK_MISSING'; END IF;
  EXECUTE patched;

  -- The existing delete path has already locked this same row and checked
  -- actor, department, revision and references. Keep replays idempotent.
  src := pg_get_functiondef(discard_fn);
  patched := replace(src, 'UPDATE public.pilot_trade_documents SET discarded_at=now()',
    $delete$IF EXISTS (SELECT 1 FROM private.pilot_ai_jobs j
            WHERE j.document_id=did AND j.state='reserved' AND j.superseded_by IS NULL)
 THEN RAISE EXCEPTION 'DRAFT_SCAN_RUNNING' USING ERRCODE='23514'; END IF;
 UPDATE public.pilot_trade_documents SET discarded_at=now()$delete$);
  IF patched=src THEN RAISE EXCEPTION 'RECEIPT_SCAN_GUARD_MISSING'; END IF;
  EXECUTE patched;

  -- Do not infer deletion from a missing list entry, a network outage or a
  -- permission failure. Verify the caller's own original capture intent,
  -- including its input identities (before deduplication) and stored file.
  src := pg_get_functiondef(docs_fn);
  patched := replace(src, $needle$IF p_action='delete_draft' THEN RETURN$needle$,
    $check$IF p_action='capture_status' THEN
   IF auth.uid() IS NULL OR NOT private.is_active_user()
      OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' OR octet_length(p_payload::text)>10000
      OR p_request IS NULL OR coalesce(p_payload->>'department','') NOT IN ('cuisine','salle')
      OR NOT private.can_read_catalog_department(p_payload->>'department')
      OR NOT private.has_permission('inventory.use',p_payload->>'department')
   THEN RAISE EXCEPTION 'RECEIPT_ACCESS' USING ERRCODE='42501'; END IF;

   SELECT jsonb_build_object('request_id',i.id,'state',
      CASE WHEN d.discarded_at IS NOT NULL THEN 'discarded'
           WHEN EXISTS (SELECT 1 FROM private.pilot_ai_jobs j
                WHERE j.document_id=d.id AND j.state='reserved' AND j.superseded_by IS NULL)
             THEN 'scanning' ELSE 'available' END)
     INTO result
     FROM private.pilot_operation_intents i
     JOIN public.pilot_trade_documents d ON d.id=(i.result->>'document_id')::uuid
     JOIN public.pilot_document_files f ON f.document_id=d.id
       AND f.id=(i.result->'file'->>'id')::uuid AND f.purpose='original'
       AND f.sha256=i.payload->>'sha256'
     WHERE i.id=p_request AND i.actor=auth.uid() AND i.department=p_payload->>'department'
       AND i.action IN ('receipt_control_capture','receipt_control_append')
       AND i.payload->>'id'=p_payload->>'id' AND i.payload->>'file_id'=p_payload->>'file_id'
       AND i.payload->>'sha256'=p_payload->>'sha256'
       AND i.department=ANY(d.departments)
       AND NOT EXISTS (SELECT FROM unnest(d.departments) dep WHERE NOT private.can_read_catalog_department(dep))
       AND (d.discarded_at IS NOT NULL OR private.pilot_document_access(d.id));
   RETURN coalesce(result, jsonb_build_object('state','unconfirmed'));
 END IF;
 IF p_action='delete_draft' THEN RETURN$check$);
  IF patched=src THEN RAISE EXCEPTION 'RECEIPT_SCAN_STATUS_MISSING'; END IF;

  -- Add only a flag on material already visible in the list. Never return an
  -- analysis, its cost or a discarded document through the list endpoint.
  src := patched;
  patched := replace(src, $needle$jsonb_agg(x||jsonb_build_object('search_articles',$needle$,
    $flag$jsonb_agg(x||jsonb_build_object('scan_in_progress',
    EXISTS (SELECT 1 FROM private.pilot_ai_jobs j
            WHERE j.document_id=d.id AND j.state='reserved' AND j.superseded_by IS NULL),
    'search_articles',$flag$);
  IF patched=src THEN RAISE EXCEPTION 'RECEIPT_SCAN_LIST_MISSING'; END IF;
  EXECUTE patched;
END
$guard$;
