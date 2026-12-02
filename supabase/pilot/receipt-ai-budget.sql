-- Pilot-only bounded OpenAI trial. No provider key is stored in PostgreSQL.
BEGIN;
SET LOCAL statement_timeout='25s';SET LOCAL lock_timeout='3s';
CREATE TABLE private.pilot_ai_budget(id boolean PRIMARY KEY DEFAULT true CHECK(id),max_documents integer NOT NULL DEFAULT 10 CHECK(max_documents=10),max_microusd bigint NOT NULL DEFAULT 5000000 CHECK(max_microusd=5000000),reservation_microusd bigint NOT NULL DEFAULT 400000 CHECK(reservation_microusd=400000),server_token_hash bytea);
INSERT INTO private.pilot_ai_budget(id) VALUES(true);
CREATE TABLE private.pilot_ai_jobs(id uuid PRIMARY KEY,document_id uuid NOT NULL REFERENCES public.pilot_trade_documents(id),file_id uuid NOT NULL REFERENCES public.pilot_document_files(id),actor uuid NOT NULL REFERENCES public.profiles(id),department text NOT NULL CHECK(department IN ('cuisine','salle')),fingerprint text NOT NULL CHECK(fingerprint~'^[a-f0-9]{64}$'),model text NOT NULL CHECK(model='gpt-5.4-mini-2026-03-17'),payload jsonb NOT NULL,state text NOT NULL CHECK(state IN ('reserved','completed','uncertain')),reserved_microusd bigint NOT NULL CHECK(reserved_microusd=400000),estimated_microusd bigint CHECK(estimated_microusd BETWEEN 0 AND 400000),input_tokens bigint,output_tokens bigint,result jsonb,safe_code text,created_at timestamptz NOT NULL DEFAULT now(),completed_at timestamptz);
CREATE UNIQUE INDEX pilot_ai_one_pending_image ON private.pilot_ai_jobs(fingerprint) WHERE state IN ('reserved','uncertain');
CREATE INDEX pilot_ai_document_jobs ON private.pilot_ai_jobs(document_id,created_at DESC);
ALTER TABLE private.pilot_ai_budget ENABLE ROW LEVEL SECURITY;ALTER TABLE private.pilot_ai_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.pilot_ai_budget,private.pilot_ai_jobs FROM PUBLIC,anon,authenticated;
CREATE FUNCTION private.pilot_ai_scans(p_action text,p_request uuid,p_payload jsonb,p_server_token text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE v_actor uuid=auth.uid();dep text=p_payload->>'department';did uuid=(p_payload->>'id')::uuid;fid uuid=(p_payload->>'file_id')::uuid;cfg private.pilot_ai_budget;job private.pilot_ai_jobs;doc public.pilot_trade_documents;file public.pilot_document_files;v_fp text;v_used bigint;v_docs bigint;v_cost bigint;v_in bigint;v_out bigint;view_job jsonb;
BEGIN
 IF v_actor IS NULL OR NOT private.is_active_user() OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' OR octet_length(p_payload::text)>450000 THEN RAISE EXCEPTION 'AI_SCAN_ACCESS' USING ERRCODE='42501';END IF;
 IF p_action='report' THEN
 IF NOT private.is_admin() THEN RAISE EXCEPTION 'AI_SCAN_ACCESS' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('max_documents',10,'max_usd',5,'documents',(SELECT count(DISTINCT j.document_id) FROM private.pilot_ai_jobs j),'scans',(SELECT count(*) FROM private.pilot_ai_jobs),'input_tokens',(SELECT coalesce(sum(j.input_tokens),0) FROM private.pilot_ai_jobs j),'output_tokens',(SELECT coalesce(sum(j.output_tokens),0) FROM private.pilot_ai_jobs j),'estimated_usd',(SELECT coalesce(sum(j.estimated_microusd),0)/1000000.0 FROM private.pilot_ai_jobs j),'committed_usd',(SELECT coalesce(sum(coalesce(j.estimated_microusd,j.reserved_microusd)),0)/1000000.0 FROM private.pilot_ai_jobs j),'by_document',coalesce((SELECT jsonb_agg(x ORDER BY x->>'last_scan' DESC) FROM (SELECT jsonb_build_object('document_id',j.document_id,'number',d.document_number,'scans',count(*),'input_tokens',coalesce(sum(j.input_tokens),0),'output_tokens',coalesce(sum(j.output_tokens),0),'estimated_usd',coalesce(sum(j.estimated_microusd),0)/1000000.0,'committed_usd',sum(coalesce(j.estimated_microusd,j.reserved_microusd))/1000000.0,'uncertain',count(*) FILTER(WHERE j.state<>'completed'),'last_scan',max(j.created_at)) AS x FROM private.pilot_ai_jobs j JOIN public.pilot_trade_documents d ON d.id=j.document_id GROUP BY j.document_id,d.document_number) s),'[]'));
 END IF;
 SELECT * INTO cfg FROM private.pilot_ai_budget WHERE id FOR UPDATE;
 IF p_server_token IS NULL OR length(p_server_token)<>64 OR cfg.server_token_hash IS NULL OR extensions.digest(p_server_token,'sha256') IS DISTINCT FROM cfg.server_token_hash THEN RAISE EXCEPTION 'AI_SERVER_REQUIRED' USING ERRCODE='42501';END IF;
 SELECT * INTO doc FROM public.pilot_trade_documents WHERE id=did;
 SELECT * INTO file FROM public.pilot_document_files WHERE id=fid AND document_id=did AND purpose='original';
 IF dep IS NULL OR dep NOT IN ('cuisine','salle') OR NOT dep=ANY(doc.departments) OR file.id IS NULL OR NOT private.pilot_document_access(did,true) OR p_payload->>'model'<>'gpt-5.4-mini-2026-03-17' OR p_payload->>'sha256' IS DISTINCT FROM file.sha256 OR coalesce(p_payload->>'rotation','') NOT IN ('0','90','180','270') THEN RAISE EXCEPTION 'AI_SCAN_ACCESS' USING ERRCODE='42501';END IF;
 v_fp=encode(extensions.digest(file.id||':'||file.sha256||':'||(p_payload->>'rotation')||':gpt-5.4-mini-2026-03-17:receipt-ai-v1','sha256'),'hex');
 IF p_payload->>'fingerprint' IS DISTINCT FROM v_fp OR p_request IS NULL THEN RAISE EXCEPTION 'AI_INTENTION_CHANGED' USING ERRCODE='22023';END IF;
 SELECT * INTO job FROM private.pilot_ai_jobs WHERE id=p_request;
 IF job.id IS NOT NULL AND (job.document_id<>did OR job.file_id<>fid OR job.fingerprint<>v_fp OR job.actor<>v_actor) THEN RAISE EXCEPTION 'AI_INTENTION_CHANGED' USING ERRCODE='40001';END IF;
 IF p_action IN ('lookup','reserve') THEN
 IF job.id IS NULL THEN SELECT * INTO job FROM private.pilot_ai_jobs j WHERE j.fingerprint=v_fp AND (j.state IN ('reserved','uncertain') OR coalesce(p_payload->>'force','false')<>'true') ORDER BY j.created_at DESC LIMIT 1;END IF;
 IF job.id IS NOT NULL THEN RETURN jsonb_build_object('claimed',false,'job',jsonb_build_object('id',job.id,'state',job.state,'result',job.result));END IF;
 IF p_action='lookup' THEN RETURN jsonb_build_object('job',NULL);END IF;
 IF doc.receipt_state NOT IN ('awaiting_control','draft') OR doc.phase IN ('reviewed','applied') THEN RAISE EXCEPTION 'AI_SCAN_ACCESS' USING ERRCODE='42501';END IF;
 SELECT coalesce(sum(coalesce(j.estimated_microusd,j.reserved_microusd)),0),count(DISTINCT j.document_id) INTO v_used,v_docs FROM private.pilot_ai_jobs j;
 IF v_docs>=cfg.max_documents AND NOT EXISTS(SELECT FROM private.pilot_ai_jobs WHERE document_id=did) THEN RAISE EXCEPTION 'AI_DOCUMENT_LIMIT' USING ERRCODE='54000';END IF;
 IF v_used+cfg.reservation_microusd>cfg.max_microusd THEN RAISE EXCEPTION 'AI_BUDGET_EXHAUSTED' USING ERRCODE='54000';END IF;
 INSERT INTO private.pilot_ai_jobs(id,document_id,file_id,actor,department,fingerprint,model,payload,state,reserved_microusd) VALUES(p_request,did,fid,v_actor,dep,v_fp,'gpt-5.4-mini-2026-03-17',p_payload,'reserved',cfg.reservation_microusd) RETURNING * INTO job;
 RETURN jsonb_build_object('claimed',true,'job',jsonb_build_object('id',job.id,'state',job.state),'reserved_usd',0.40);
 END IF;
 SELECT * INTO job FROM private.pilot_ai_jobs WHERE id=(p_payload->>'scan_id')::uuid FOR UPDATE;
 IF job.id IS NULL OR job.document_id<>did OR job.file_id<>fid OR job.fingerprint<>v_fp OR job.actor<>v_actor THEN RAISE EXCEPTION 'AI_SCAN_ACCESS' USING ERRCODE='42501';END IF;
 IF job.state='completed' THEN RETURN jsonb_build_object('confirmed',true);END IF;
 IF p_action='uncertain' THEN UPDATE private.pilot_ai_jobs SET state='uncertain',safe_code=left(regexp_replace(coalesce(p_payload->>'safe_code','AI_UNCERTAIN'),'[^A-Z0-9_]','','g'),80) WHERE id=job.id;RETURN jsonb_build_object('confirmed',true);END IF;
 IF p_action<>'complete' OR jsonb_typeof(p_payload->'result') IS DISTINCT FROM 'object' OR jsonb_typeof(p_payload->'usage') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'AI_INTENTION_CHANGED' USING ERRCODE='22023';END IF;
 v_in=(p_payload#>>'{usage,input_tokens}')::bigint;v_out=(p_payload#>>'{usage,output_tokens}')::bigint;v_cost=ceil(v_in*0.75+v_out*4.5)::bigint;
 IF v_in IS NULL OR v_out IS NULL OR v_in NOT BETWEEN 0 AND 400000 OR v_out NOT BETWEEN 0 AND 16000 OR v_cost>job.reserved_microusd OR p_payload#>>'{result,model}' IS DISTINCT FROM 'gpt-5.4-mini-2026-03-17' THEN RAISE EXCEPTION 'AI_INTENTION_CHANGED' USING ERRCODE='22023';END IF;
 UPDATE private.pilot_ai_jobs SET state='completed',input_tokens=v_in,output_tokens=v_out,estimated_microusd=v_cost,result=p_payload->'result',completed_at=now() WHERE id=job.id;
 RETURN jsonb_build_object('confirmed',true);
END$f$;
REVOKE ALL ON FUNCTION private.pilot_ai_scans(text,uuid,jsonb,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.pilot_ai_scans(text,uuid,jsonb,text) TO authenticated;
CREATE FUNCTION public.pilot_ai_scans(p_action text,p_request uuid,p_payload jsonb,p_server_token text DEFAULT NULL) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $wrap$SELECT private.pilot_ai_scans(p_action,p_request,p_payload,p_server_token)$wrap$;
REVOKE ALL ON FUNCTION public.pilot_ai_scans(text,uuid,jsonb,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pilot_ai_scans(text,uuid,jsonb,text) TO authenticated;
CREATE FUNCTION private.pilot_receipt_lots(item jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $lots$
DECLARE ls jsonb=coalesce(item->'lots','[]');v jsonb;
BEGIN
 IF jsonb_typeof(ls) IS DISTINCT FROM 'array' OR jsonb_array_length(ls)>30 THEN RAISE EXCEPTION 'LOTS_FORMAT' USING ERRCODE='22023';END IF;
 FOR v IN SELECT value FROM jsonb_array_elements(ls) LOOP IF jsonb_typeof(v) IS DISTINCT FROM 'string' OR length(v#>>'{}')>100 THEN RAISE EXCEPTION 'LOTS_FORMAT' USING ERRCODE='22023';END IF;END LOOP;
 RETURN ls;
END$lots$;
REVOKE ALL ON FUNCTION private.pilot_receipt_lots(jsonb) FROM PUBLIC,anon,authenticated;
-- Lots survive control canonicalisation; originals and completed snapshots are unchanged.
DO $migration$
DECLARE src text;needle text;
BEGIN
 src=pg_get_functiondef('public.pilot_receipt_controls(text,uuid,jsonb)'::regprocedure);needle=$n$'description',coalesce(item->>'description','')$n$;
 IF position(needle IN src)=0 THEN RAISE EXCEPTION 'AI_CONTROL_SOURCE_CHANGED';END IF;
 src=replace(src,needle,needle||$n$,'lots',private.pilot_receipt_lots(item)$n$);EXECUTE src;
END$migration$;
NOTIFY pgrst,'reload schema';
COMMIT;
