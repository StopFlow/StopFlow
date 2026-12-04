-- Targeted reading receipt lookup; no data or permission changes.
SET LOCAL statement_timeout='8s'; SET LOCAL lock_timeout='3s';
DO $migration$
DECLARE definition text;
BEGIN
 definition=pg_get_functiondef('public.pilot_document_reading(text,uuid,jsonb)'::regprocedure);
 IF md5(definition)='62b22f320e5ea5bc27cf0734ccc72a6a' THEN RETURN;END IF;
 IF md5(definition)<>'ab7ab6f4c8062bfc204c237efd2ce34b' THEN RAISE EXCEPTION 'READING_FUNCTION_SOURCE_CHANGED';END IF;
 definition=replace(definition,$old$ SELECT * INTO doc FROM public.pilot_trade_documents WHERE id=did FOR UPDATE;$old$,$new$ IF p_action='receipt' THEN
  IF NOT EXISTS(SELECT FROM public.pilot_trade_documents d WHERE d.id=did AND dep=ANY(d.departments)) THEN RAISE EXCEPTION 'READING_DEPARTMENT' USING ERRCODE='42501';END IF;
  SELECT * INTO prev FROM private.pilot_operation_intents i WHERE i.id=p_request AND i.actor=auth.uid() AND i.department=dep AND i.action IN ('reading_save','reading_supplier','reading_catalogue') AND i.payload->>'id'=did::text;
  RETURN jsonb_build_object('found',prev.id IS NOT NULL,'result',prev.result);
 END IF;
 SELECT * INTO doc FROM public.pilot_trade_documents WHERE id=did FOR UPDATE;$new$);
 IF md5(definition)<>'62b22f320e5ea5bc27cf0734ccc72a6a' THEN RAISE EXCEPTION 'READING_RECEIPT_PATCH_MISMATCH';END IF;
 EXECUTE definition;
END $migration$;
