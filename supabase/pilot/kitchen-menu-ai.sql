-- Separate, bounded text assistance: 20 intentions / USD 0.50 total. Never touches receipt scan quota.
BEGIN;SET LOCAL statement_timeout='25s';SET LOCAL lock_timeout='3s';
CREATE TABLE private.pilot_menu_ai_jobs(id uuid PRIMARY KEY,actor uuid NOT NULL,kind text NOT NULL,fields jsonb NOT NULL,state text NOT NULL CHECK(state IN ('reserved','completed','uncertain')),result jsonb,input_tokens bigint,output_tokens bigint,cost_microusd bigint,created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE private.pilot_menu_ai_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.pilot_menu_ai_jobs FROM PUBLIC,anon,authenticated;
CREATE FUNCTION private.pilot_menu_ai(p_action text,p_request uuid,p_payload jsonb,p_server_token text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE actor uuid=auth.uid();kind text=p_payload->>'kind';job private.pilot_menu_ai_jobs;used bigint;calls bigint;i bigint;o bigint;cost bigint;token_hash bytea;
BEGIN
 IF actor IS NULL OR NOT private.is_active_user() OR kind IS NULL OR NOT kind IN ('weekly_lunch','monthly_suggestion') OR NOT private.can_manage_department_content('cuisine',kind) OR p_request IS NULL OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' OR octet_length(p_payload::text)>18000 THEN RAISE EXCEPTION 'MENU_AI_ACCESS' USING ERRCODE='42501';END IF;
 SELECT server_token_hash INTO token_hash FROM private.pilot_ai_budget WHERE id;
 IF p_server_token IS NULL OR length(p_server_token)<>64 OR token_hash IS NULL OR extensions.digest(p_server_token,'sha256') IS DISTINCT FROM token_hash THEN RAISE EXCEPTION 'MENU_AI_SERVER_REQUIRED' USING ERRCODE='42501';END IF;
 IF jsonb_typeof(p_payload->'fields') IS DISTINCT FROM 'array' OR jsonb_array_length(p_payload->'fields') NOT BETWEEN 1 AND 9 THEN RAISE EXCEPTION 'MENU_AI_FIELDS' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(120120120);
 SELECT * INTO job FROM private.pilot_menu_ai_jobs WHERE id=p_request;
 IF job.id IS NOT NULL AND (job.actor<>actor OR job.kind<>kind OR job.fields<>p_payload->'fields') THEN RAISE EXCEPTION 'MENU_AI_INTENTION' USING ERRCODE='40001';END IF;
 IF p_action='reserve' THEN
 IF job.id IS NOT NULL THEN RETURN jsonb_build_object('claimed',false,'state',job.state,'result',job.result);END IF;
 SELECT count(*),coalesce(sum(coalesce(cost_microusd,25000)),0) INTO calls,used FROM private.pilot_menu_ai_jobs;
 IF calls>=20 OR used+25000>500000 THEN RAISE EXCEPTION 'MENU_AI_BUDGET' USING ERRCODE='54000';END IF;
 INSERT INTO private.pilot_menu_ai_jobs(id,actor,kind,fields,state) VALUES(p_request,actor,kind,p_payload->'fields','reserved');RETURN jsonb_build_object('claimed',true);
 END IF;
 IF job.id IS NULL OR job.state<>'reserved' OR p_action NOT IN ('complete','uncertain') THEN RAISE EXCEPTION 'MENU_AI_STATE' USING ERRCODE='40001';END IF;
 IF p_payload->'usage' IS NOT NULL AND p_payload->'usage'<>'null'::jsonb THEN
 i=(p_payload#>>'{usage,input_tokens}')::bigint;o=(p_payload#>>'{usage,output_tokens}')::bigint;
 IF i IS NULL OR o IS NULL OR i NOT BETWEEN 0 AND 12000 OR o NOT BETWEEN 0 AND 2000 THEN RAISE EXCEPTION 'MENU_AI_USAGE' USING ERRCODE='22023';END IF;cost=ceil(i*0.75+o*4.5)::bigint;END IF;
 IF p_action='complete' AND (cost IS NULL OR jsonb_typeof(p_payload->'result') IS DISTINCT FROM 'array') THEN RAISE EXCEPTION 'MENU_AI_RESULT' USING ERRCODE='22023';END IF;
 UPDATE private.pilot_menu_ai_jobs SET state=CASE p_action WHEN 'complete' THEN 'completed' ELSE 'uncertain' END,result=CASE WHEN p_action='complete' THEN p_payload->'result' END,input_tokens=i,output_tokens=o,cost_microusd=cost WHERE id=job.id;
 RETURN jsonb_build_object('confirmed',true);
END $f$;
REVOKE ALL ON FUNCTION private.pilot_menu_ai(text,uuid,jsonb,text) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.pilot_menu_ai(p_action text,p_request uuid,p_payload jsonb,p_server_token text DEFAULT NULL) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$SELECT private.pilot_menu_ai(p_action,p_request,p_payload,p_server_token)$$;
REVOKE ALL ON FUNCTION public.pilot_menu_ai(text,uuid,jsonb,text) FROM PUBLIC,anon;GRANT EXECUTE ON FUNCTION public.pilot_menu_ai(text,uuid,jsonb,text) TO authenticated;
COMMIT;
