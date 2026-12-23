-- StopFlow pilot. Keep the existing menu RPC, its permission and version checks, and its idempotent writes.
DO $guard$ BEGIN
 IF md5(pg_get_functiondef('public.pilot_kitchen_menus(text,uuid,jsonb)'::regprocedure)) <> '3340ab51e0e7e28a9618059c45ff0e0d'
 THEN RAISE EXCEPTION 'Unexpected menu version'; END IF;
END $guard$;

CREATE TABLE private.pilot_lunch_photos (
 menu_id uuid PRIMARY KEY REFERENCES public.department_content(id),
 slots jsonb NOT NULL CHECK (jsonb_typeof(slots)='object')
);
REVOKE ALL ON private.pilot_lunch_photos FROM PUBLIC,anon,authenticated;
ALTER TABLE private.pilot_lunch_photos ENABLE ROW LEVEL SECURITY;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 VALUES('stopflow-lunch-originals','stopflow-lunch-originals',false,20971520,
 ARRAY['image/jpeg','image/png','image/webp','image/heic','image/heif']);

CREATE FUNCTION private.pilot_lunch_visible(p_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $f$
 SELECT auth.uid() IS NOT NULL AND private.is_active_user() AND
  private.can_read_department_content('cuisine','weekly_lunch',true) AND
  EXISTS(SELECT FROM private.pilot_lunch_photos f JOIN public.department_content c ON c.id=f.menu_id
   WHERE EXISTS(SELECT FROM jsonb_each_text(f.slots) q WHERE q.value=p_name) AND c.active AND c.department='cuisine' AND c.content_type='weekly_lunch')
$f$;
REVOKE ALL ON FUNCTION private.pilot_lunch_visible(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.pilot_lunch_visible(text) TO authenticated;
CREATE POLICY sf_lunch_upload ON storage.objects FOR INSERT TO authenticated WITH CHECK (
 bucket_id='stopflow-lunch-originals' AND private.is_active_user()
 AND private.can_manage_department_content('cuisine','weekly_lunch')
 AND split_part(name,'/',1)=auth.uid()::text
 AND name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp|heic|heif)$');
CREATE POLICY sf_lunch_view ON storage.objects FOR SELECT TO authenticated USING (
 bucket_id='stopflow-lunch-originals' AND private.pilot_lunch_visible(name));

CREATE FUNCTION public.pilot_weekly_lunch(p_action text,p_request uuid,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $f$
DECLARE result jsonb; photos jsonb; m uuid; prior boolean; item record;
BEGIN
 IF p_action IS NULL THEN RAISE EXCEPTION 'MENU_ACTION' USING ERRCODE='22023'; END IF;
 IF p_payload->>'kind' IS DISTINCT FROM 'weekly_lunch' THEN
  RAISE EXCEPTION 'LUNCH_ONLY' USING ERRCODE='22023';
 END IF;
 IF p_action='save' AND p_request IS NOT NULL THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_request::text,120));
  prior=EXISTS(SELECT FROM private.pilot_menu_intents WHERE id=p_request);
 END IF;
 result=private.pilot_kitchen_menus(p_action,p_request,p_payload);
 IF p_action='read' THEN
  RETURN coalesce((SELECT jsonb_agg(r.val||jsonb_build_object('photos',coalesce(
   (SELECT f.slots FROM private.pilot_lunch_photos f WHERE f.menu_id=(r.val->>'id')::uuid),'{}'::jsonb)) ORDER BY r.pos)
   FROM jsonb_array_elements(result) WITH ORDINALITY AS r(val,pos)),'[]'::jsonb);
 END IF;
 IF p_action='save' AND NOT prior AND p_payload ? 'photos' THEN
  m=(result->>'id')::uuid; photos=p_payload->'photos';
  IF jsonb_typeof(photos) IS DISTINCT FROM 'object' OR m IS NULL THEN RAISE EXCEPTION 'PHOTO_FORMAT' USING ERRCODE='22023'; END IF;
  FOR item IN SELECT key,value FROM jsonb_each_text(photos) LOOP
   IF item.key NOT IN ('main1a','main1b','main2a','main2b') OR item.value IS NULL OR NOT EXISTS(
    SELECT FROM storage.objects o WHERE o.bucket_id='stopflow-lunch-originals' AND o.name=item.value
    AND ((o.owner_id=auth.uid()::text AND split_part(o.name,'/',1)=auth.uid()::text)
      OR EXISTS(SELECT FROM private.pilot_lunch_photos f WHERE f.menu_id=m AND f.slots->>item.key=o.name)))
   THEN RAISE EXCEPTION 'PHOTO_ACCESS' USING ERRCODE='42501';END IF;
  END LOOP;
  INSERT INTO private.pilot_lunch_photos(menu_id,slots) VALUES(m,photos)
  ON CONFLICT(menu_id) DO UPDATE SET slots=EXCLUDED.slots;
 END IF;
 RETURN result;
END $f$;

REVOKE ALL ON FUNCTION public.pilot_weekly_lunch(text,uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pilot_weekly_lunch(text,uuid,jsonb) TO authenticated;

-- Server-side counts, with the same day and occupancy rules as the existing archive guard.
CREATE FUNCTION public.pilot_room_usage(p_establishment_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $f$
BEGIN
 IF NOT private.reservations_can(p_establishment_id,'rooms.manage') OR NOT private.reservations_can(p_establishment_id,'view')
 THEN RAISE EXCEPTION 'ROOM_ACCESS' USING ERRCODE='42501';END IF;
 RETURN coalesce((SELECT jsonb_object_agg(r.id,(
  SELECT count(*) FROM public.reservation_bookings b
  WHERE b.establishment_id=r.establishment_id AND b.status='confirmed' AND b.presence_state IS DISTINCT FROM 'departed'
   AND (b.starts_at AT TIME ZONE e.booking_timezone)::date>=(now() AT TIME ZONE e.booking_timezone)::date
   AND (b.room_id=r.id OR EXISTS(SELECT FROM public.reservation_tables t WHERE t.room_id=r.id
    AND t.establishment_id=r.establishment_id AND (t.id=b.table_id OR t.id=ANY(b.member_table_ids))))))
 FROM public.reservation_rooms r JOIN public.reservation_establishments e ON e.id=r.establishment_id
 WHERE r.establishment_id=p_establishment_id AND r.active),'{}'::jsonb);
END $f$;
REVOKE ALL ON FUNCTION public.pilot_room_usage(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pilot_room_usage(uuid) TO authenticated;

-- Only the linked supplier's reviewed receipts. No automatic changes to the contact or order recipient.
CREATE FUNCTION public.pilot_supplier_card(p_supplier uuid,p_department text,p_version bigint DEFAULT NULL,p_changes jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $f$
DECLARE v public.suppliers; candidates jsonb; x record;
BEGIN
 IF auth.uid() IS NULL OR NOT private.is_active_user() OR p_department IS NULL OR p_department NOT IN ('cuisine','salle','nettoyage')
  OR NOT private.has_permission('suppliers.manage',p_department) OR NOT private.pilot_supplier_in_department(p_supplier,p_department)
 THEN RAISE EXCEPTION 'SUPPLIER_ACCESS' USING ERRCODE='42501';END IF;
 IF p_changes IS NOT NULL THEN
  IF jsonb_typeof(p_changes)<>'object' OR p_changes='{}'::jsonb OR octet_length(p_changes::text)>6000
  THEN RAISE EXCEPTION 'CONTACT_FIELDS' USING ERRCODE='22023';END IF;
  FOR x IN SELECT key,value FROM jsonb_each_text(p_changes) LOOP
   IF x.key NOT IN ('email','order_email','phone','contact_name','vat_number','address')
    OR jsonb_typeof(p_changes->x.key) IS DISTINCT FROM 'string' OR length(x.value)>(CASE WHEN x.key='address' THEN 500 ELSE 254 END)
    OR (x.key IN ('email','order_email') AND btrim(x.value)<>'' AND btrim(x.value) !~ '^[^@,;[:space:]]+@[^@,;[:space:]]+\.[^@,;[:space:]]+$')
   THEN RAISE EXCEPTION 'CONTACT_VALUE' USING ERRCODE='22023';END IF;
  END LOOP;
  UPDATE public.suppliers s SET email=coalesce(btrim(p_changes->>'email'),s.email),
    order_email=coalesce(btrim(p_changes->>'order_email'),s.order_email),
    phone=coalesce(btrim(p_changes->>'phone'),s.phone),
    address=coalesce(btrim(p_changes->>'address'),s.address),
    vat_number=coalesce(btrim(p_changes->>'vat_number'),s.vat_number),
    contact_name=coalesce(btrim(p_changes->>'contact_name'),s.contact_name)
   WHERE s.id=p_supplier AND s.pilot_version=p_version RETURNING s.* INTO v;
  IF NOT FOUND THEN RAISE EXCEPTION 'SUPPLIER_CONFLICT' USING ERRCODE='40001';END IF;
 ELSE
  SELECT * INTO STRICT v FROM public.suppliers s WHERE s.id=p_supplier;
 END IF;
 WITH eligible AS (
  SELECT d.document_number ref,d.created_at dt,d.reading->'supplier_details' details
  FROM public.pilot_trade_documents d
  WHERE d.supplier_id=p_supplier AND d.discarded_at IS NULL AND d.receipt_state='complete'
    AND p_department=ANY(d.departments) AND private.pilot_document_access(d.id)
    AND d.reading->'supplier_details'->>'role'='supplier'
 ), found AS (
  SELECT distinct on(k,lower(btrim(details->>k))) k, btrim(details->>k) val, ref, dt
  FROM eligible CROSS JOIN unnest(ARRAY['email','phone','contact_name','vat_number','address']) k
  WHERE length(btrim(details->>k)) BETWEEN 1 AND 500
  ORDER BY k,lower(btrim(details->>k)),dt DESC
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('key',k,'value',val,'number',ref,'day',to_char(dt at time zone 'Europe/Brussels','DD/MM/YYYY')) ORDER BY k,dt DESC),'[]'::jsonb) INTO candidates FROM found;
 RETURN jsonb_build_object('id',v.id,'version',v.pilot_version,'email',v.email,'order_email',v.order_email,'phone',v.phone,
  'contact_name',v.contact_name,'vat_number',v.vat_number,'address',v.address,'suggestions',candidates);
END $f$;
REVOKE ALL ON FUNCTION public.pilot_supplier_card(uuid,text,bigint,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pilot_supplier_card(uuid,text,bigint,jsonb) TO authenticated;
