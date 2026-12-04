-- Pilot only: a named supplier read on the document may remain outside the catalogue.
-- No permissions, row data, physical-review requirements or receipt identity rules change.
SET LOCAL statement_timeout='8s';
SET LOCAL lock_timeout='3s';
DO $migration$
DECLARE original text; expected constant text:='28a6b39aa73aadaccea37bfc3ed04659';
BEGIN
 original=pg_get_functiondef('public.pilot_receipt_controls(text,uuid,jsonb)'::regprocedure);
 IF md5(original)='002d416d7b2e0f646b6376c6e846240d' THEN RETURN;END IF;
 IF md5(original)<>expected THEN RAISE EXCEPTION 'RECEIPT_CONTROL_SOURCE_CHANGED';END IF;
 original=replace(original,$old$nullif(v_data->>'supplier_id','') IS NULL OR length(btrim(coalesce(v_data->>'number','')))=0$old$,$new$(nullif(v_data->>'supplier_id','') IS NULL AND nullif(btrim(coalesce(v_doc.reading->>'supplier_candidate','')),'') IS NULL) OR length(btrim(coalesce(v_data->>'number','')))=0$new$);
 original=replace(original,$old$'supplier_name',(SELECT name FROM public.suppliers WHERE id=(v_data->>'supplier_id')::uuid)$old$,$new$'supplier_name',coalesce((SELECT name FROM public.suppliers WHERE id=nullif(v_data->>'supplier_id','')::uuid),nullif(btrim(v_doc.reading->>'supplier_candidate'),''))$new$);
 IF md5(original)<>'002d416d7b2e0f646b6376c6e846240d' THEN RAISE EXCEPTION 'RECEIPT_CONTROL_PATCH_MISMATCH';END IF;
 EXECUTE original;
END $migration$;
