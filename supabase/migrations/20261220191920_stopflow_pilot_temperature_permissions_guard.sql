-- Pilot only. Preserve the existing permission checks and routine grants.
-- A stale editor must not replace real access with a navigation key alone.
SET LOCAL lock_timeout='2s';
DO $check$
BEGIN
 IF md5(pg_get_functiondef('public.pilot_review_request(uuid,bigint,text,text,jsonb,jsonb)'::regprocedure))
    IS DISTINCT FROM 'e06ca9e27ee802a08e8ba8a12ca53f69' THEN
   RAISE EXCEPTION 'PILOT_REVIEW_DEFINITION_CHANGED';
 END IF;
END $check$;

CREATE OR REPLACE FUNCTION public.pilot_review_request(p_profile uuid, p_version bigint, p_decision text, p_role text, p_permissions jsonb, p_reservations jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE r public.pilot_registration_requests; est uuid; p public.profiles; flags jsonb; k text;
BEGIN
 IF NOT private.pilot_is_owner() OR p_profile=auth.uid() THEN RAISE EXCEPTION 'PILOT_OWNER_ONLY' USING ERRCODE='42501'; END IF;
 IF p_decision NOT IN ('approved','rejected','revoked') OR p_role NOT IN ('employe','responsable')
 OR jsonb_typeof(p_permissions) IS DISTINCT FROM 'array' OR jsonb_array_length(p_permissions)>80
 OR jsonb_typeof(p_reservations) IS DISTINCT FROM 'object' THEN
  RAISE EXCEPTION 'PILOT_REVIEW_INVALID' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT FROM jsonb_array_elements(p_permissions) x WHERE jsonb_typeof(x)<>'object'
 OR NOT coalesce(private.is_known_permission_key(x->>'permission_key'),false)
 OR NOT coalesce(private.is_valid_permission_scope(x->>'permission_key',x->>'scope'),false)) THEN
  RAISE EXCEPTION 'PILOT_PERMISSION_INVALID' USING ERRCODE='22023'; END IF;
 flags:='{"can_view":false,"can_view_bookings":false,"can_manage_bookings":false,"can_manage_rooms":false,"can_manage_tables":false,"can_manage_layouts":false}'::jsonb;
 FOR k IN SELECT jsonb_object_keys(p_reservations) LOOP
  IF NOT flags ? k OR jsonb_typeof(p_reservations->k)<>'boolean' THEN RAISE EXCEPTION 'PILOT_RESERVATIONS_INVALID' USING ERRCODE='22023'; END IF;
 END LOOP;
 flags:=flags||p_reservations;
 SELECT * INTO r FROM public.pilot_registration_requests WHERE profile_id=p_profile FOR UPDATE;
 IF r.profile_id IS NULL THEN RAISE EXCEPTION 'PILOT_REQUEST_MISSING' USING ERRCODE='P0002'; END IF;
 IF p_version IS NULL OR r.version<>p_version THEN RAISE EXCEPTION 'PILOT_REQUEST_CONFLICT' USING ERRCODE='40001'; END IF;
 SELECT * INTO p FROM public.profiles WHERE id=p_profile FOR UPDATE;
 -- A stale form may post the old navigation key without either real grant.
 -- Keep an existing legacy-only row inert, but reject ambiguous replacements.
 IF p_decision='approved'
    AND p_permissions @> '[{"scope":"cuisine","permission_key":"temperatures.use"}]'::jsonb
    AND NOT EXISTS (SELECT FROM jsonb_array_elements(p_permissions) x
      WHERE x->>'scope'='cuisine' AND x->>'permission_key' IN ('temperatures.readings.use','temperatures.equipment.manage'))
    AND (EXISTS (SELECT FROM public.profile_permissions pp WHERE pp.profile_id=p_profile AND pp.scope='cuisine'
                  AND pp.permission_key IN ('temperatures.readings.use','temperatures.equipment.manage'))
         OR NOT EXISTS (SELECT FROM public.profile_permissions pp WHERE pp.profile_id=p_profile
                          AND pp.scope='cuisine' AND pp.permission_key='temperatures.use')) THEN
   RAISE EXCEPTION 'PILOT_TEMPERATURE_UPDATE_REQUIRED' USING ERRCODE='40001';
 END IF;
 SELECT establishment_id INTO STRICT est FROM private.pilot_owner_config WHERE singleton;
 IF p_decision<>'approved' THEN p_permissions:='[]'; flags:='{"can_view":false,"can_view_bookings":false,"can_manage_bookings":false,"can_manage_rooms":false,"can_manage_tables":false,"can_manage_layouts":false}'; END IF;
 -- State, legacy permissions, profile and membership change in this transaction.
 UPDATE public.pilot_registration_requests SET status=p_decision,version=version+1,decided_at=now(),decided_by=auth.uid() WHERE profile_id=p_profile RETURNING * INTO r;
 PERFORM public.admin_set_user_profile_permissions_070(p_profile,p.prenom,p.nom,p_role,p_decision='approved',p_permissions,'update');
 INSERT INTO public.reservation_memberships(establishment_id,profile_id,active,can_view,can_view_bookings,can_manage_bookings,can_manage_rooms,can_manage_tables,can_manage_layouts)
 VALUES(est,p_profile,p_decision='approved',(flags->>'can_view')::boolean,(flags->>'can_view_bookings')::boolean,(flags->>'can_manage_bookings')::boolean,
 (flags->>'can_manage_rooms')::boolean,(flags->>'can_manage_tables')::boolean,(flags->>'can_manage_layouts')::boolean)
 ON CONFLICT(establishment_id,profile_id) DO UPDATE SET active=excluded.active,can_view=excluded.can_view,
 can_view_bookings=excluded.can_view_bookings,can_manage_bookings=excluded.can_manage_bookings,
 can_manage_rooms=excluded.can_manage_rooms,can_manage_tables=excluded.can_manage_tables,can_manage_layouts=excluded.can_manage_layouts;
 INSERT INTO public.pilot_team_events(actor_id,profile_id,action,version) VALUES(auth.uid(),p_profile,p_decision,r.version);
 RETURN jsonb_build_object('status',r.status,'version',r.version);
END $function$
;
