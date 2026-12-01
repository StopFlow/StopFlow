-- Pilot-only additive discard. No original, control, catalogue entry or intent is deleted.
BEGIN;
SET LOCAL statement_timeout='25s';SET LOCAL lock_timeout='3s';
ALTER TABLE public.pilot_trade_documents ADD COLUMN discarded_at timestamptz,ADD COLUMN discarded_by uuid REFERENCES public.profiles(id),ADD CONSTRAINT pilot_discard_pair CHECK((discarded_at IS NULL)=(discarded_by IS NULL));
CREATE FUNCTION private.pilot_discard_draft(p_action text,p_request uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE v_actor uuid=auth.uid();dep text=p_payload->>'department';did uuid=(p_payload->>'id')::uuid;doc public.pilot_trade_documents;previous private.pilot_operation_intents;result jsonb;
BEGIN
 IF v_actor IS NULL OR NOT private.is_active_user() OR dep IS NULL OR dep NOT IN ('cuisine','salle') OR NOT private.can_read_catalog_department(dep) OR NOT (private.has_permission('inventory.use',dep) OR private.has_permission('articles.manage',dep)) OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' OR octet_length(p_payload::text)>10000 OR p_request IS NULL THEN RAISE EXCEPTION 'DRAFT_DELETE_ACCESS' USING ERRCODE='42501';END IF;
 IF p_action='receipt' THEN
 SELECT * INTO previous FROM private.pilot_operation_intents i WHERE i.id=p_request AND i.actor=v_actor AND i.department=dep AND i.action='document_delete_draft';
 RETURN jsonb_build_object('found',previous.id IS NOT NULL,'result',previous.result);
 END IF;
 IF p_action<>'delete' OR did IS NULL OR p_payload->>'version' IS NULL THEN RAISE EXCEPTION 'DRAFT_DELETE_INPUT' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_request::text,0));
 SELECT * INTO previous FROM private.pilot_operation_intents i WHERE i.id=p_request;
 IF previous.id IS NOT NULL THEN
 IF previous.actor<>v_actor OR previous.department<>dep OR previous.action<>'document_delete_draft' OR previous.payload<>p_payload THEN RAISE EXCEPTION 'DOCUMENT_INTENTION_CHANGED' USING ERRCODE='40001';END IF;
 RETURN previous.result;
 END IF;
 SELECT * INTO doc FROM public.pilot_trade_documents d WHERE d.id=did FOR UPDATE;
 IF doc.id IS NULL OR NOT dep=ANY(doc.departments) OR NOT private.pilot_document_access(did,true) THEN RAISE EXCEPTION 'DRAFT_DELETE_ACCESS' USING ERRCODE='42501';END IF;
 IF doc.revision IS DISTINCT FROM (p_payload->>'version')::bigint THEN RAISE EXCEPTION 'DOCUMENT_VERSION' USING ERRCODE='40001';END IF;
 IF doc.phase<>'draft' OR doc.receipt_state NOT IN ('awaiting_control','draft') OR doc.completed_control_id IS NOT NULL OR EXISTS(SELECT FROM public.pilot_receipt_control_versions v WHERE v.document_id=did) OR EXISTS(SELECT FROM public.pilot_price_history h WHERE h.document_id=did) OR EXISTS(SELECT FROM private.pilot_catalogue_memories m WHERE m.document_id=did) THEN RAISE EXCEPTION 'DRAFT_ALREADY_REFERENCED' USING ERRCODE='23514';END IF;
 UPDATE public.pilot_trade_documents SET discarded_at=now(),discarded_by=v_actor,revision=revision+1,updated_at=now() WHERE id=did RETURNING * INTO doc;
 result=jsonb_build_object('id',did,'revision',doc.revision,'deleted',true);
 INSERT INTO private.pilot_operation_intents(id,actor,action,department,payload,result) VALUES(p_request,v_actor,'document_delete_draft',dep,p_payload,result);
 INSERT INTO private.pilot_document_audit(document_id,actor,action,revision,details) VALUES(did,v_actor,'delete_draft',doc.revision,jsonb_build_object('request',p_request,'originals_retained',true));
 RETURN result;
END$f$;
REVOKE ALL ON FUNCTION private.pilot_discard_draft(text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
DO $migration$
DECLARE src text;needle text;
BEGIN
 src=pg_get_functiondef('private.pilot_document_access(uuid,boolean)'::regprocedure);needle='d.id=doc AND NOT EXISTS';
 IF (length(src)-length(replace(src,needle,'')))/length(needle)<>1 THEN RAISE EXCEPTION 'DRAFT_ACCESS_SOURCE_CHANGED';END IF;
 EXECUTE replace(src,needle,'d.id=doc AND d.discarded_at IS NULL AND NOT EXISTS');
 src=pg_get_functiondef('public.pilot_documents(text,uuid,jsonb)'::regprocedure);needle=E'BEGIN\n';
 IF position(needle IN src)=0 OR position('private.pilot_documents_before_controls' IN src)=0 THEN RAISE EXCEPTION 'DRAFT_DOCUMENT_SOURCE_CHANGED';END IF;
 src=overlay(src placing needle||$dispatch$
 IF p_action='delete_draft' THEN RETURN private.pilot_discard_draft('delete',p_request,p_payload);END IF;
 IF p_action='receipt' AND EXISTS(SELECT FROM private.pilot_operation_intents i WHERE i.id=p_request AND i.action='document_delete_draft' AND i.actor=auth.uid() AND i.department=p_payload->>'department') THEN RETURN private.pilot_discard_draft('receipt',p_request,p_payload);END IF;
$dispatch$ from position(needle IN src) for length(needle));
 EXECUTE src;
END$migration$;
NOTIFY pgrst,'reload schema';
COMMIT;
