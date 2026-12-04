-- Additive pilot menu intentions. Existing content, policies and review states are not rewritten.
BEGIN;
SET LOCAL statement_timeout='25s'; SET LOCAL lock_timeout='3s';
CREATE TABLE private.pilot_menu_intents(id uuid PRIMARY KEY, actor uuid NOT NULL, action text NOT NULL,payload jsonb NOT NULL,result jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE private.pilot_menu_intents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.pilot_menu_intents FROM PUBLIC,anon,authenticated;
CREATE FUNCTION private.pilot_kitchen_menus(p_action text,p_request uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE actor uuid=auth.uid();kind text=p_payload->>'kind';start_day date=(p_payload->>'start')::date;end_day date;item public.department_content;prior private.pilot_menu_intents;result jsonb;v_id uuid=(p_payload->>'id')::uuid;
BEGIN
 IF actor IS NULL OR NOT private.is_active_user() OR kind IS NULL OR kind NOT IN ('weekly_lunch','monthly_suggestion') OR start_day IS NULL OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' OR octet_length(p_payload::text)>18000 THEN RAISE EXCEPTION 'MENU_ACCESS' USING ERRCODE='42501';END IF;
 IF kind='weekly_lunch' THEN IF extract(isodow FROM start_day)<>1 THEN RAISE EXCEPTION 'MENU_PERIOD' USING ERRCODE='22023';END IF;end_day=start_day+6;
 ELSE IF extract(day FROM start_day)<>1 THEN RAISE EXCEPTION 'MENU_PERIOD' USING ERRCODE='22023';END IF;end_day=(start_day+interval '1 month'-interval '1 day')::date;END IF;
 IF NOT private.can_read_department_content('cuisine',kind,true) THEN RAISE EXCEPTION 'MENU_ACCESS' USING ERRCODE='42501';END IF;
 IF p_action='read' THEN
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(c)||jsonb_build_object('_version',md5(to_jsonb(c)::text)) ORDER BY c.created_at DESC,c.id) FROM public.department_content c WHERE c.department='cuisine' AND c.content_type=kind AND c.period_start BETWEEN start_day AND end_day AND c.active),'[]');END IF;
 IF p_action NOT IN ('save','erase') OR p_request IS NULL OR v_id IS NULL OR NOT private.can_manage_department_content('cuisine',kind) THEN RAISE EXCEPTION 'MENU_PERMISSION' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_request::text,120));
 SELECT * INTO prior FROM private.pilot_menu_intents WHERE pilot_menu_intents.id=p_request;
 IF FOUND THEN IF prior.actor<>actor OR prior.action<>p_action OR prior.payload<>p_payload THEN RAISE EXCEPTION 'MENU_INTENTION_CHANGED' USING ERRCODE='40001';END IF;RETURN prior.result;END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(kind||':'||start_day,121));
 SELECT * INTO item FROM public.department_content c WHERE c.id=v_id FOR UPDATE;
 IF FOUND THEN
 IF item.department<>'cuisine' OR item.content_type<>kind OR item.period_start NOT BETWEEN start_day AND end_day OR NOT item.active OR md5(to_jsonb(item)::text) IS DISTINCT FROM p_payload->>'version' THEN RAISE EXCEPTION 'MENU_CHANGED_RELOAD' USING ERRCODE='40001';END IF;
 IF p_action='erase' THEN UPDATE public.department_content c SET active=false,updated_at=clock_timestamp() WHERE c.id=item.id RETURNING * INTO item;
 ELSE
 IF length(btrim(p_payload->>'content')) NOT BETWEEN 1 AND 12000 THEN RAISE EXCEPTION 'MENU_CONTENT' USING ERRCODE='22023';END IF;
 UPDATE public.department_content c SET content=p_payload->>'content',updated_at=clock_timestamp() WHERE c.id=item.id RETURNING * INTO item;END IF;
 ELSE
 IF p_action<>'save' OR p_payload->>'version' IS NOT NULL OR EXISTS(SELECT FROM public.department_content c WHERE c.department='cuisine' AND c.content_type=kind AND c.period_start BETWEEN start_day AND end_day AND c.active) THEN RAISE EXCEPTION 'MENU_CHANGED_RELOAD' USING ERRCODE='40001';END IF;
 IF length(btrim(p_payload->>'content')) NOT BETWEEN 1 AND 12000 THEN RAISE EXCEPTION 'MENU_CONTENT' USING ERRCODE='22023';END IF;
 INSERT INTO public.department_content(id,department,content_type,title,content,period_start,period_end,created_by,created_by_name) VALUES(v_id,'cuisine',kind,CASE kind WHEN 'weekly_lunch' THEN 'Lunch — ' ELSE 'Suggestions — ' END||to_char(start_day,'DD/MM/YYYY'),p_payload->>'content',start_day,end_day,actor,coalesce((SELECT concat_ws(' ',prenom,nom) FROM public.profiles WHERE profiles.id=actor),'')) RETURNING * INTO item;
 END IF;
 result=to_jsonb(item)||jsonb_build_object('_version',md5(to_jsonb(item)::text));
 INSERT INTO private.pilot_menu_intents VALUES(p_request,actor,p_action,p_payload,result,now());RETURN result;
END $f$;
REVOKE ALL ON FUNCTION private.pilot_kitchen_menus(text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.pilot_kitchen_menus(p_action text,p_request uuid,p_payload jsonb) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$ SELECT private.pilot_kitchen_menus(p_action,p_request,p_payload) $$;
REVOKE ALL ON FUNCTION public.pilot_kitchen_menus(text,uuid,jsonb) FROM PUBLIC,anon;GRANT EXECUTE ON FUNCTION public.pilot_kitchen_menus(text,uuid,jsonb) TO authenticated;
COMMIT;
