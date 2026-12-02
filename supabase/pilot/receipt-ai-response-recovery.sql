-- Targeted recovery for the existing pilot AI ledger; no campaign reset.
BEGIN;
SET LOCAL statement_timeout='25s';SET LOCAL lock_timeout='3s';
DO $guard$BEGIN IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='private.pilot_ai_scans(text,uuid,jsonb,text)'::regprocedure) IS DISTINCT FROM '911ed8f08a995d1db14575571f47912f' THEN RAISE EXCEPTION 'AI_LEDGER_SOURCE_CHANGED';END IF;END$guard$;
ALTER TABLE private.pilot_ai_jobs ADD COLUMN diagnostic jsonb,ADD COLUMN usage_recorded_at timestamptz,ADD COLUMN retry_of uuid REFERENCES private.pilot_ai_jobs(id),ADD COLUMN superseded_by uuid REFERENCES private.pilot_ai_jobs(id) DEFERRABLE INITIALLY DEFERRED,ADD CONSTRAINT pilot_ai_one_retry UNIQUE(retry_of);
DROP INDEX private.pilot_ai_one_pending_image;
CREATE UNIQUE INDEX pilot_ai_one_pending_image ON private.pilot_ai_jobs(fingerprint) WHERE state IN ('reserved','uncertain') AND superseded_by IS NULL;
CREATE FUNCTION private.pilot_ai_job_view(j private.pilot_ai_jobs) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $view$
 SELECT jsonb_build_object('id',j.id,'state',j.state,'safe_code',j.safe_code,'diagnostic',j.diagnostic,'created_at',j.created_at,'input_tokens',j.input_tokens,'output_tokens',j.output_tokens,'estimated_microusd',j.estimated_microusd,'reserved_microusd',j.reserved_microusd,'usage_recorded_at',j.usage_recorded_at,'retry_of',j.retry_of,'superseded_by',j.superseded_by,'result',j.result)
$view$;
REVOKE ALL ON FUNCTION private.pilot_ai_job_view(private.pilot_ai_jobs) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION private.pilot_ai_scans(p_action text,p_request uuid,p_payload jsonb,p_server_token text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE v_actor uuid=auth.uid();dep text=p_payload->>'department';did uuid=(p_payload->>'id')::uuid;fid uuid=(p_payload->>'file_id')::uuid;cfg private.pilot_ai_budget;job private.pilot_ai_jobs;doc public.pilot_trade_documents;file public.pilot_document_files;v_fp text;v_used bigint;v_docs bigint;v_cost bigint;v_in bigint;v_out bigint;view_job jsonb;prior_job private.pilot_ai_jobs;retry_id uuid=(p_payload->>'retry_of')::uuid;diag jsonb;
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
 IF job.id IS NOT NULL AND (job.document_id<>did OR job.file_id<>fid OR job.fingerprint<>v_fp OR job.actor<>v_actor OR job.retry_of IS DISTINCT FROM retry_id) THEN RAISE EXCEPTION 'AI_INTENTION_CHANGED' USING ERRCODE='40001';END IF;
 IF p_action IN ('lookup','reserve','status') THEN
 IF p_action='status' THEN SELECT * INTO job FROM private.pilot_ai_jobs j WHERE j.fingerprint=v_fp AND j.superseded_by IS NULL ORDER BY j.created_at DESC LIMIT 1;RETURN jsonb_build_object('job',CASE WHEN job.id IS NULL THEN NULL ELSE private.pilot_ai_job_view(job) END);END IF;
 IF retry_id IS NOT NULL AND job.id IS NULL THEN
  IF p_payload->>'retry_confirmed' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'AI_RETRY_CONFIRMATION_REQUIRED' USING ERRCODE='22023';END IF;
  SELECT * INTO prior_job FROM private.pilot_ai_jobs WHERE id=retry_id;
  IF prior_job.id IS NULL OR prior_job.document_id<>did OR prior_job.file_id<>fid OR prior_job.fingerprint<>v_fp OR prior_job.actor<>v_actor THEN RAISE EXCEPTION 'AI_SCAN_ACCESS' USING ERRCODE='42501';END IF;
  IF prior_job.superseded_by IS NOT NULL THEN SELECT * INTO job FROM private.pilot_ai_jobs WHERE id=prior_job.superseded_by;RETURN jsonb_build_object('claimed',false,'job',private.pilot_ai_job_view(job));END IF;
  IF prior_job.state<>'uncertain' THEN RAISE EXCEPTION 'AI_RETRY_NOT_ALLOWED' USING ERRCODE='40001';END IF;
 END IF;
 IF job.id IS NULL AND retry_id IS NULL THEN SELECT * INTO job FROM private.pilot_ai_jobs j WHERE j.superseded_by IS NULL AND j.fingerprint=v_fp AND (j.state IN ('reserved','uncertain') OR coalesce(p_payload->>'force','false')<>'true') ORDER BY j.created_at DESC LIMIT 1;END IF;
 IF job.id IS NOT NULL THEN RETURN jsonb_build_object('claimed',false,'job',private.pilot_ai_job_view(job));END IF;
 IF p_action='lookup' THEN RETURN jsonb_build_object('job',NULL);END IF;
 IF doc.receipt_state NOT IN ('awaiting_control','draft') OR doc.phase IN ('reviewed','applied') THEN RAISE EXCEPTION 'AI_SCAN_ACCESS' USING ERRCODE='42501';END IF;
 SELECT coalesce(sum(coalesce(j.estimated_microusd,j.reserved_microusd)),0),count(DISTINCT j.document_id) INTO v_used,v_docs FROM private.pilot_ai_jobs j;
 IF v_docs>=cfg.max_documents AND NOT EXISTS(SELECT FROM private.pilot_ai_jobs WHERE document_id=did) THEN RAISE EXCEPTION 'AI_DOCUMENT_LIMIT' USING ERRCODE='54000';END IF;
 IF v_used+cfg.reservation_microusd>cfg.max_microusd THEN RAISE EXCEPTION 'AI_BUDGET_EXHAUSTED' USING ERRCODE='54000';END IF;
 IF retry_id IS NOT NULL THEN UPDATE private.pilot_ai_jobs SET superseded_by=p_request WHERE id=retry_id;END IF;
 INSERT INTO private.pilot_ai_jobs(id,document_id,file_id,actor,department,fingerprint,model,payload,state,reserved_microusd,retry_of) VALUES(p_request,did,fid,v_actor,dep,v_fp,'gpt-5.4-mini-2026-03-17',p_payload,'reserved',cfg.reservation_microusd,retry_id) RETURNING * INTO job;
 RETURN jsonb_build_object('claimed',true,'job',private.pilot_ai_job_view(job),'reserved_usd',0.40);
 END IF;
 SELECT * INTO job FROM private.pilot_ai_jobs WHERE id=(p_payload->>'scan_id')::uuid FOR UPDATE;
 IF job.id IS NULL OR job.document_id<>did OR job.file_id<>fid OR job.fingerprint<>v_fp OR job.actor<>v_actor THEN RAISE EXCEPTION 'AI_SCAN_ACCESS' USING ERRCODE='42501';END IF;
 IF job.state='completed' THEN RETURN jsonb_build_object('confirmed',true);END IF;
 IF p_action NOT IN ('usage','uncertain','complete') THEN RAISE EXCEPTION 'AI_INTENTION_CHANGED' USING ERRCODE='22023';END IF;
 IF p_payload ? 'usage' THEN
  IF jsonb_typeof(p_payload->'usage') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'AI_INTENTION_CHANGED' USING ERRCODE='22023';END IF;
  v_in=(p_payload#>>'{usage,input_tokens}')::bigint;v_out=(p_payload#>>'{usage,output_tokens}')::bigint;v_cost=ceil(v_in*0.75+v_out*4.5)::bigint;
  IF v_in IS NULL OR v_out IS NULL OR v_in NOT BETWEEN 0 AND 400000 OR v_out NOT BETWEEN 0 AND 16000 OR v_cost>job.reserved_microusd OR (job.input_tokens IS NOT NULL AND (job.input_tokens<>v_in OR job.output_tokens<>v_out)) THEN RAISE EXCEPTION 'AI_INTENTION_CHANGED' USING ERRCODE='22023';END IF;
  UPDATE private.pilot_ai_jobs SET input_tokens=v_in,output_tokens=v_out,estimated_microusd=v_cost,usage_recorded_at=coalesce(usage_recorded_at,now()) WHERE id=job.id;
 END IF;
 IF p_action='usage' THEN IF NOT p_payload ? 'usage' THEN RAISE EXCEPTION 'AI_INTENTION_CHANGED' USING ERRCODE='22023';END IF;RETURN jsonb_build_object('confirmed',true);END IF;
 IF p_action='uncertain' THEN
  diag=p_payload->'diagnostic';
  IF diag IS NOT NULL AND (jsonb_typeof(diag) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(diag))<>4 OR coalesce(diag->>'stage','') NOT IN ('REQUEST','RESPONSE_ENVELOPE','RESPONSE_TEXT','JSON_PARSE','HEADER','ROW','GEOMETRY','USAGE','PROVIDER_HTTP','PROVIDER_BODY','LEDGER_USAGE','LEDGER_COMPLETE') OR coalesce(diag->>'field','') NOT IN ('response','output','rows','supplier_candidate','number','date','uncertain_header_fields','kind','supplier_reference','description','quantity','unit','unit_price','line_total','deposit','currency','tax','page','basis','lots','uncertain_fields','row_bounds','input_tokens','output_tokens') OR coalesce(diag->>'reason','') NOT IN ('TYPE','LENGTH','COUNT','ENUM','MISSING','RANGE','ORDER','EMPTY','JSON_SYNTAX','INCOMPLETE','REFUSED','TRANSPORT','UNAVAILABLE') OR (diag->>'row' IS NOT NULL AND (diag->>'row')::integer NOT BETWEEN 1 AND 300) OR NOT (diag ?& ARRAY['stage','row','field','reason'])) THEN RAISE EXCEPTION 'AI_DIAGNOSTIC_FORMAT' USING ERRCODE='22023';END IF;
  UPDATE private.pilot_ai_jobs SET state='uncertain',diagnostic=coalesce(diag,diagnostic),safe_code=left(regexp_replace(coalesce(p_payload->>'safe_code','AI_UNCERTAIN'),'[^A-Z0-9_]','','g'),80) WHERE id=job.id;RETURN jsonb_build_object('confirmed',true);
 END IF;
 IF jsonb_typeof(p_payload->'result') IS DISTINCT FROM 'object' OR NOT p_payload ? 'usage' OR p_payload#>>'{result,model}' IS DISTINCT FROM 'gpt-5.4-mini-2026-03-17' THEN RAISE EXCEPTION 'AI_INTENTION_CHANGED' USING ERRCODE='22023';END IF;
 UPDATE private.pilot_ai_jobs SET state='completed',input_tokens=v_in,output_tokens=v_out,estimated_microusd=v_cost,result=p_payload->'result',completed_at=now() WHERE id=job.id;
 RETURN jsonb_build_object('confirmed',true);
END$f$;
NOTIFY pgrst,'reload schema';
COMMIT;
