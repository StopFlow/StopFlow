-- Pilot-only additive reference inventories. No existing product/order/receipt is rewritten.
BEGIN;
SET LOCAL statement_timeout='30s';SET LOCAL lock_timeout='3s';
CREATE TABLE private.pilot_inventory_lists(id uuid PRIMARY KEY,department text NOT NULL CHECK(department IN ('cuisine','salle','nettoyage')),author_id uuid NOT NULL REFERENCES public.profiles(id),title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 100),items jsonb NOT NULL CHECK(jsonb_typeof(items)='array'),revision bigint NOT NULL DEFAULT 1,active boolean NOT NULL DEFAULT true,updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX pilot_inventory_lists_scope ON private.pilot_inventory_lists(department,active,updated_at DESC);
CREATE TABLE private.pilot_inventory_groups(id uuid PRIMARY KEY,department text NOT NULL CHECK(department IN ('cuisine','salle','nettoyage')),author_id uuid NOT NULL REFERENCES public.profiles(id),title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 100),unit text NOT NULL,members jsonb NOT NULL CHECK(jsonb_typeof(members)='array'),target numeric CHECK(target BETWEEN 0 AND 1000000),revision bigint NOT NULL DEFAULT 1,active boolean NOT NULL DEFAULT true,updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX pilot_inventory_groups_scope ON private.pilot_inventory_groups(department,active);
CREATE TABLE private.pilot_inventory_targets(department text NOT NULL,reference_key text NOT NULL,target numeric CHECK(target BETWEEN 0 AND 1000000),unit text NOT NULL,revision bigint NOT NULL DEFAULT 1,updated_by uuid NOT NULL REFERENCES public.profiles(id),PRIMARY KEY(department,reference_key));
CREATE TABLE private.pilot_inventory_packs(department text NOT NULL,offer_id uuid NOT NULL REFERENCES public.pilot_product_offers(id),quantity numeric NOT NULL CHECK(quantity>0 AND quantity<=1000000),unit text NOT NULL,revision bigint NOT NULL DEFAULT 1,updated_by uuid NOT NULL REFERENCES public.profiles(id),updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(department,offer_id));
CREATE TABLE private.pilot_inventory_intents(id uuid PRIMARY KEY,actor uuid NOT NULL REFERENCES public.profiles(id),department text NOT NULL,action text NOT NULL,payload jsonb NOT NULL,result jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE private.pilot_inventory_lists ENABLE ROW LEVEL SECURITY;ALTER TABLE private.pilot_inventory_groups ENABLE ROW LEVEL SECURITY;ALTER TABLE private.pilot_inventory_targets ENABLE ROW LEVEL SECURITY;ALTER TABLE private.pilot_inventory_packs ENABLE ROW LEVEL SECURITY;ALTER TABLE private.pilot_inventory_intents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.pilot_inventory_lists,private.pilot_inventory_groups,private.pilot_inventory_targets,private.pilot_inventory_packs,private.pilot_inventory_intents FROM PUBLIC,anon,authenticated;
CREATE FUNCTION private.pilot_inventory_unit(v text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$ SELECT CASE lower(btrim(v)) WHEN 'pièce' THEN 'piece' WHEN 'pièces' THEN 'piece' WHEN 'pieces' THEN 'piece' WHEN 'pcs' THEN 'piece' WHEN 'pc' THEN 'piece' WHEN 'litre' THEN 'l' WHEN 'litres' THEN 'l' WHEN 'bouteilles' THEN 'bouteille' WHEN 'kilogramme' THEN 'kg' WHEN 'kilogrammes' THEN 'kg' ELSE lower(btrim(v)) END $$;
CREATE FUNCTION private.pilot_inventory_number(v text) RETURNS numeric LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$ BEGIN IF v IS NULL OR btrim(v)='' THEN RETURN NULL;END IF;IF v !~ '^[0-9]{1,7}([.,][0-9]{1,3})?$' OR replace(v,',','.')::numeric>1000000 THEN RAISE EXCEPTION 'INVENTORY_NUMBER' USING ERRCODE='22023';END IF;RETURN replace(v,',','.')::numeric;END $$;
CREATE FUNCTION private.pilot_inventory_ref(dep text,pid uuid,oid uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE p public.pilot_products;o public.pilot_product_offers;s public.suppliers;source boolean;v_key text;
BEGIN
 SELECT * INTO p FROM public.pilot_products WHERE id=pid AND department=dep;
 IF p.id IS NULL THEN RAISE EXCEPTION 'INVENTORY_REFERENCE_ACCESS' USING ERRCODE='42501';END IF;
 IF oid IS NOT NULL THEN SELECT * INTO o FROM public.pilot_product_offers WHERE id=oid AND product_id=p.id;SELECT * INTO s FROM public.suppliers WHERE id=o.supplier_id;
 IF o.id IS NULL OR s.id IS NULL OR NOT private.pilot_supplier_in_department(s.id,dep) THEN RAISE EXCEPTION 'INVENTORY_REFERENCE_ACCESS' USING ERRCODE='42501';END IF;
 v_key=CASE WHEN btrim(o.supplier_reference)<>'' THEN 's:'||s.id||':r:'||o.supplier_reference ELSE 'o:'||o.id END;
 ELSE v_key='p:'||p.id;END IF;
 SELECT EXISTS(SELECT FROM public.pilot_product_offers po JOIN public.pilot_price_history h ON h.offer_id=po.id JOIN public.pilot_trade_documents d ON d.id=h.document_id WHERE po.product_id=p.id AND d.receipt_state IN ('complete','legacy_received')) INTO source;
 RETURN jsonb_build_object('key',v_key,'product_id',p.id,'offer_id',o.id,'supplier_id',s.id,'supplier',s.name,'reference',coalesce(o.supplier_reference,''),'name',p.name,'category',p.category,'unit',private.pilot_inventory_unit(p.unit),'active',p.active AND coalesce(o.active,true) AND coalesce(s.active,true),'origin',CASE WHEN source THEN 'receipt' ELSE 'manual' END,'target_hint',CASE WHEN source AND p.target=0 THEN NULL ELSE p.target END);
END $f$;
CREATE FUNCTION private.pilot_inventory_quote(dep text,r public.pilot_inventory_runs) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE result jsonb='[]';u jsonb;m jsonb;l jsonb;ref jsonb;refs jsonb;members jsonb;options jsonb;option jsonb;h public.pilot_price_history;o public.pilot_product_offers;s public.suppliers;pack private.pilot_inventory_packs;
 gunit text;stock numeric;target numeric;need numeric;amount numeric;f numeric;pq numeric;pu text;pp numeric;pb text;pd date;oq numeric;ou text;packsize numeric;cost numeric;cnt numeric;complete boolean;state text;default_target numeric;fingerprint text;
BEGIN
 FOR u IN
 SELECT jsonb_build_object('key','g:'||g.id,'title',g.title,'unit',g.unit,'members',g.members,'target',g.target,'group_id',g.id,'group_revision',g.revision) FROM private.pilot_inventory_groups g WHERE g.department=dep AND g.active AND EXISTS(SELECT FROM jsonb_array_elements(g.members) x JOIN jsonb_array_elements(r.payload->'lines') y ON x->>'key'=y->>'key')
 UNION ALL
 SELECT jsonb_build_object('key',x->>'key','title',x->>'name','unit',x->>'unit','members',jsonb_build_array(x),'target',coalesce(r.payload->'targets'->(x->>'key'),to_jsonb(t.target),x->'target_hint')) FROM jsonb_array_elements(r.payload->'lines') x LEFT JOIN private.pilot_inventory_targets t ON t.department=dep AND t.reference_key=x->>'key' WHERE NOT EXISTS(SELECT FROM private.pilot_inventory_groups g,jsonb_array_elements(g.members) gm WHERE g.department=dep AND g.active AND gm->>'key'=x->>'key')
 LOOP
  gunit=u->>'unit';members=u->'members';refs='[]';stock=0;complete=true;state='ready';target=private.pilot_inventory_number(u->>'target');
  FOR m IN SELECT value FROM jsonb_array_elements(members) LOOP
   ref=private.pilot_inventory_ref(dep,(m->>'product_id')::uuid,(m->>'offer_id')::uuid);SELECT value INTO l FROM jsonb_array_elements(r.payload->'lines') WHERE value->>'key'=ref->>'key';amount=private.pilot_inventory_number(l->>'stock');f=private.pilot_unit_factor(ref->>'unit',gunit);
   IF f IS NULL THEN RAISE EXCEPTION 'INVENTORY_GROUP_UNIT_CHANGED' USING ERRCODE='40001';END IF;
   IF amount IS NULL THEN complete=false;ELSE stock=stock+amount*f;END IF;
   IF NOT (ref->>'active')::boolean THEN state='archived_reference';END IF;
   refs=refs||jsonb_build_array(ref||jsonb_build_object('stock',l->>'stock','present',l IS NOT NULL));
  END LOOP;
  IF state='ready' THEN IF NOT complete THEN state='incomplete';ELSIF target IS NULL THEN state='target_missing';END IF;END IF;
  need=CASE WHEN complete AND target IS NOT NULL THEN greatest(0,target-stock) END;options='[]';
  IF need>0 AND state='ready' THEN
   FOR ref IN SELECT value FROM jsonb_array_elements(refs) LOOP
    -- An explicitly grouped reference is interchangeable; no graph/name proximity creates a group.
    FOR o IN SELECT po.* FROM public.pilot_product_offers po WHERE po.product_id=(ref->>'product_id')::uuid AND po.active AND ((ref->>'offer_id') IS NULL OR po.id=(ref->>'offer_id')::uuid) ORDER BY po.id LOOP
     SELECT * INTO s FROM public.suppliers WHERE id=o.supplier_id;
     IF NOT s.active OR NOT private.pilot_supplier_in_department(s.id,dep) THEN CONTINUE;END IF;
     SELECT ph.* INTO h FROM public.pilot_price_history ph JOIN public.pilot_trade_documents d ON d.id=ph.document_id WHERE ph.offer_id=o.id AND d.receipt_state IN ('complete','legacy_received') ORDER BY ph.price_date DESC,(ph.document_id=o.price_source) DESC,ph.id DESC LIMIT 1;
     pq=coalesce(h.pack_quantity,o.pack_quantity);pu=private.pilot_inventory_unit(coalesce(h.pack_unit,o.pack_unit));pp=coalesce(h.pack_price,o.pack_price);pb=CASE WHEN h.id IS NOT NULL THEN h.basis ELSE o.price_basis END;pd=coalesce(h.price_date,o.price_date);
     SELECT * INTO pack FROM private.pilot_inventory_packs WHERE department=dep AND offer_id=o.id;
     oq=pack.quantity;ou=pack.unit;
     -- A manual catalogue offer has an explicit package. A receipt price unit is not proof of a sold package.
     IF pack.offer_id IS NULL AND h.id IS NULL AND o.price_source IS NULL THEN oq=o.pack_quantity;ou=private.pilot_inventory_unit(o.pack_unit);END IF;
     packsize=oq*private.pilot_unit_factor(ou,gunit);cost=oq*private.pilot_unit_factor(ou,pu)*pp/nullif(pq,0);cnt=CASE WHEN packsize>0 THEN ceil(need/packsize) END;
     options=options||jsonb_build_array(jsonb_build_object('offer_id',o.id,'product_id',o.product_id,'supplier_id',s.id,'supplier',s.name,'reference',o.supplier_reference,'name',ref->>'name','email',coalesce(nullif(s.order_email,''),s.email),'price_date',pd,'price_basis',pb,'receipt_price',h.id IS NOT NULL,'source_document',h.document_id,'price_quantity',pq,'price_unit',pu,'price',pp,'pack_quantity',oq,'pack_unit',ou,'pack_size',packsize,'pack_price',cost,'packs',cnt,'ordered',cnt*packsize,'total',round(cnt*cost,2),'comparable',pb IS NOT NULL AND h.id IS NOT NULL AND private.pilot_unit_factor(pu,gunit) IS NOT NULL,'unit_price',pp/nullif(pq*private.pilot_unit_factor(pu,gunit),0),'status',CASE WHEN oq IS NULL OR packsize IS NULL OR cost IS NULL OR pp IS NULL THEN CASE WHEN oq IS NULL THEN 'pack_missing' ELSE 'price_or_unit_missing' END ELSE 'ready' END));
    END LOOP;
   END LOOP;
   IF jsonb_array_length(options)=0 THEN state='offer_missing';END IF;
  END IF;
  result=result||jsonb_build_array(u||jsonb_build_object('members',refs,'stock',CASE WHEN complete THEN stock END,'target',target,'need',need,'status',state,'options',options));
 END LOOP;
 -- Include the current source rows, not just version counters (receipt price updates also invalidate a quote).
 fingerprint=md5(jsonb_build_object('run',to_jsonb(r),'units',result)::text);
 RETURN jsonb_build_object('units',result,'fingerprint',fingerprint,'revision',r.revision);
END $f$;
CREATE FUNCTION private.pilot_inventory(p_action text,p_request uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
#variable_conflict use_variable
<<inventory_scope>>
DECLARE actor uuid=auth.uid();dep text=p_payload->>'department';prior private.pilot_inventory_intents;result jsonb;ctx jsonb;item jsonb;ref jsonb;items jsonb='[]';keys text[]='{}';id uuid=(p_payload->>'id')::uuid;v bigint=(p_payload->>'version')::bigint;run public.pilot_inventory_runs;list private.pilot_inventory_lists;grp private.pilot_inventory_groups;target_row private.pilot_inventory_targets;pack private.pilot_inventory_packs;prod public.pilot_products;doc public.orders;od public.pilot_order_documents;q jsonb;u jsonb;choice jsonb;option jsonb;prepared jsonb='[]';x jsonb;sid uuid;oid uuid;ids uuid[]='{}';n integer;qty numeric;stock numeric;target numeric;unit text;note text;title text;amount numeric;read_allowed boolean;editable boolean;
BEGIN
 IF actor IS NULL OR NOT private.is_active_user() OR dep IS NULL OR dep NOT IN ('cuisine','salle','nettoyage') OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' OR octet_length(p_payload::text)>500000 THEN RAISE EXCEPTION 'INVENTORY_ACCESS' USING ERRCODE='42501';END IF;
 IF p_action='catalogue' THEN
  IF NOT private.can_read_catalog_department(dep) THEN RAISE EXCEPTION 'INVENTORY_ACCESS' USING ERRCODE='42501';END IF;
  RETURN jsonb_build_object('origins',(SELECT coalesce(jsonb_object_agg(p.id,CASE WHEN EXISTS(SELECT FROM public.pilot_product_offers o JOIN public.pilot_price_history h ON h.offer_id=o.id JOIN public.pilot_trade_documents d ON d.id=h.document_id WHERE o.product_id=p.id AND d.receipt_state IN ('complete','legacy_received')) THEN 'receipt' ELSE 'manual' END),'{}') FROM public.pilot_products p WHERE p.department=dep));
 END IF;
 IF p_action IN ('archive_product','restore_product','pack_save') THEN
  IF NOT private.has_permission('articles.manage',dep) THEN RAISE EXCEPTION 'INVENTORY_PERMISSION' USING ERRCODE='42501';END IF;
 ELSIF NOT private.has_permission('inventory.use',dep) AND NOT private.has_permission('orders.manage',dep) AND NOT private.has_permission('history.view',dep) THEN RAISE EXCEPTION 'INVENTORY_PERMISSION' USING ERRCODE='42501';END IF;
 IF p_action='context' THEN
  ctx=public.pilot_operations('context',NULL,jsonb_build_object('department',dep));
  RETURN ctx||jsonb_build_object('lists',coalesce((SELECT jsonb_agg(to_jsonb(l) ORDER BY l.updated_at DESC) FROM private.pilot_inventory_lists l WHERE l.department=dep AND l.active),'[]'),'groups',coalesce((SELECT jsonb_agg(to_jsonb(g)) FROM private.pilot_inventory_groups g WHERE g.department=dep AND g.active),'[]'),'targets',coalesce((SELECT jsonb_agg(to_jsonb(t)) FROM private.pilot_inventory_targets t WHERE t.department=dep),'[]'),'packs',coalesce((SELECT jsonb_agg(to_jsonb(k)) FROM private.pilot_inventory_packs k WHERE k.department=dep),'[]'),'inventories',coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'revision',r.revision,'phase',r.phase,'mode',r.payload->>'mode','list_title',r.payload#>>'{list,title}','counted_at',coalesce(r.payload->>'counted_at',r.updated_at::text),'updated_at',r.updated_at,'references',jsonb_array_length(r.payload->'lines'),'format',r.payload->>'format') ORDER BY r.updated_at DESC) FROM public.pilot_inventory_runs r WHERE r.department=dep AND (r.author_id=actor OR private.has_permission('orders.manage',dep) OR private.has_permission('history.view',dep))),'[]'));
 END IF;
 IF p_action='receipt' THEN SELECT * INTO prior FROM private.pilot_inventory_intents i WHERE i.id=p_request AND i.actor=actor AND i.department=dep;RETURN jsonb_build_object('found',prior.id IS NOT NULL,'result',prior.result);END IF;
 IF p_action IN ('read','quote') THEN
  SELECT * INTO run FROM public.pilot_inventory_runs r WHERE r.id=id AND r.department=dep AND (r.author_id=actor OR private.has_permission('orders.manage',dep) OR private.has_permission('history.view',dep));
  IF run.id IS NULL THEN RAISE EXCEPTION 'INVENTORY_ACCESS' USING ERRCODE='42501';END IF;
  IF p_action='read' THEN RETURN to_jsonb(run);END IF;
  IF run.payload->>'format' IS DISTINCT FROM 'inventory-reference-v1' THEN RAISE EXCEPTION 'INVENTORY_LEGACY_FORMAT' USING ERRCODE='22023';END IF;
  RETURN private.pilot_inventory_quote(dep,run);
 END IF;
 IF p_action NOT IN ('save','prepare','list_save','list_archive','group_save','group_archive','archive_product','restore_product','pack_save','order_update') OR id IS NULL OR p_request IS NULL THEN RAISE EXCEPTION 'INVENTORY_ACTION' USING ERRCODE='22023';END IF;
 IF p_action NOT IN ('archive_product','restore_product','pack_save','order_update') AND NOT private.has_permission('inventory.use',dep) THEN RAISE EXCEPTION 'INVENTORY_PERMISSION' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_request::text,121));
 SELECT * INTO prior FROM private.pilot_inventory_intents i WHERE i.id=p_request;
 IF FOUND THEN IF prior.actor<>actor OR prior.department<>dep OR prior.action<>p_action OR prior.payload<>p_payload THEN RAISE EXCEPTION 'INVENTORY_INTENTION_CHANGED' USING ERRCODE='40001';END IF;RETURN prior.result;END IF;
 -- Same scope lock for config, save/quote/prepare and archive: no package/group changes between check and snapshot.
 PERFORM pg_advisory_xact_lock(hashtextextended('inventory:'||dep,121));
 IF p_action IN ('list_save','list_archive','group_save','group_archive') THEN
  IF p_action LIKE 'list_%' THEN SELECT * INTO list FROM private.pilot_inventory_lists l WHERE l.id=id FOR UPDATE;editable=list.id IS NULL OR (list.department=dep AND (list.author_id=actor OR private.has_permission('orders.manage',dep)) AND list.revision IS NOT DISTINCT FROM v);IF NOT editable OR (list.id IS NULL AND (v IS NOT NULL OR p_action='list_archive')) THEN RAISE EXCEPTION 'INVENTORY_LIST_CONFLICT' USING ERRCODE='40001';END IF;
  ELSE SELECT * INTO grp FROM private.pilot_inventory_groups g WHERE g.id=id FOR UPDATE;editable=grp.id IS NULL OR (grp.department=dep AND (grp.author_id=actor OR private.has_permission('orders.manage',dep)) AND grp.revision IS NOT DISTINCT FROM v);IF NOT editable OR (grp.id IS NULL AND (v IS NOT NULL OR p_action='group_archive')) THEN RAISE EXCEPTION 'INVENTORY_GROUP_CONFLICT' USING ERRCODE='40001';END IF;END IF;
  IF p_action IN ('list_save','group_save') THEN
   title=btrim(p_payload->>'title');IF title IS NULL OR length(title) NOT BETWEEN 1 AND 100 OR jsonb_typeof(p_payload->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(p_payload->'items') NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'INVENTORY_LIST_FIELDS' USING ERRCODE='22023';END IF;
   FOR item IN SELECT value FROM jsonb_array_elements(p_payload->'items') LOOP
    ref=private.pilot_inventory_ref(dep,(item->>'product_id')::uuid,(item->>'offer_id')::uuid);IF NOT (ref->>'active')::boolean OR ref->>'key'=ANY(keys) THEN RAISE EXCEPTION 'INVENTORY_REFERENCE_DUPLICATE_OR_ARCHIVED' USING ERRCODE='23514';END IF;keys=array_append(keys,ref->>'key');items=items||jsonb_build_array(ref);
   END LOOP;
  END IF;
  IF p_action='list_save' THEN
   IF list.id IS NULL THEN INSERT INTO private.pilot_inventory_lists VALUES(id,dep,actor,title,items,1,true,now()) RETURNING * INTO list;ELSE UPDATE private.pilot_inventory_lists l SET title=inventory_scope.title,items=inventory_scope.items,revision=l.revision+1,updated_at=now() WHERE l.id=id RETURNING * INTO list;END IF;result=to_jsonb(list);
  ELSIF p_action='list_archive' THEN UPDATE private.pilot_inventory_lists l SET active=false,revision=l.revision+1,updated_at=now() WHERE l.id=id RETURNING * INTO list;result=to_jsonb(list);
  ELSIF p_action='group_save' THEN
   unit=private.pilot_inventory_unit(p_payload->>'unit');target=private.pilot_inventory_number(p_payload->>'target');
   IF jsonb_array_length(items)<2 OR unit IS NULL OR EXISTS(SELECT FROM jsonb_array_elements(items) i WHERE private.pilot_unit_factor(i->>'unit',unit) IS NULL) THEN RAISE EXCEPTION 'INVENTORY_GROUP_UNITS' USING ERRCODE='22023';END IF;
   IF EXISTS(SELECT FROM private.pilot_inventory_groups g,jsonb_array_elements(g.members) m WHERE g.department=dep AND g.active AND g.id<>id AND m->>'key'=ANY(keys)) THEN RAISE EXCEPTION 'INVENTORY_REFERENCE_ALREADY_GROUPED' USING ERRCODE='23514';END IF;
   IF grp.id IS NULL THEN INSERT INTO private.pilot_inventory_groups VALUES(id,dep,actor,title,unit,items,target,1,true,now()) RETURNING * INTO grp;ELSE UPDATE private.pilot_inventory_groups g SET title=inventory_scope.title,unit=inventory_scope.unit,members=items,target=inventory_scope.target,revision=g.revision+1,updated_at=now() WHERE g.id=id RETURNING * INTO grp;END IF;result=to_jsonb(grp);
  ELSE UPDATE private.pilot_inventory_groups g SET active=false,revision=g.revision+1,updated_at=now() WHERE g.id=id RETURNING * INTO grp;result=to_jsonb(grp);END IF;
 ELSIF p_action IN ('archive_product','restore_product') THEN
  SELECT * INTO prod FROM public.pilot_products p WHERE p.id=id AND p.department=dep FOR UPDATE;IF prod.id IS NULL OR prod.version IS DISTINCT FROM v THEN RAISE EXCEPTION 'INVENTORY_PRODUCT_CONFLICT' USING ERRCODE='40001';END IF;
  UPDATE public.pilot_products p SET active=(p_action='restore_product'),version=p.version+1,updated_at=now(),updated_by=actor WHERE p.id=id RETURNING * INTO prod;result=to_jsonb(prod);
 ELSIF p_action='pack_save' THEN
  SELECT p.* INTO prod FROM public.pilot_products p JOIN public.pilot_product_offers o ON o.product_id=p.id WHERE o.id=id AND p.department=dep FOR SHARE OF p;
  IF prod.id IS NULL THEN RAISE EXCEPTION 'INVENTORY_REFERENCE_ACCESS' USING ERRCODE='42501';END IF;
  SELECT * INTO pack FROM private.pilot_inventory_packs k WHERE k.department=dep AND k.offer_id=id FOR UPDATE;IF (pack.offer_id IS NULL AND v IS NOT NULL) OR (pack.offer_id IS NOT NULL AND pack.revision IS DISTINCT FROM v) THEN RAISE EXCEPTION 'INVENTORY_PACK_CONFLICT' USING ERRCODE='40001';END IF;
  qty=private.pilot_inventory_number(p_payload->>'quantity');unit=private.pilot_inventory_unit(p_payload->>'unit');IF qty IS NULL OR qty<=0 OR private.pilot_unit_factor(unit,private.pilot_inventory_unit(prod.unit)) IS NULL THEN RAISE EXCEPTION 'INVENTORY_PACK_UNITS' USING ERRCODE='22023';END IF;
  INSERT INTO private.pilot_inventory_packs VALUES(dep,id,qty,unit,1,actor,now()) ON CONFLICT(department,offer_id) DO UPDATE SET quantity=excluded.quantity,unit=excluded.unit,revision=pilot_inventory_packs.revision+1,updated_by=actor,updated_at=now() RETURNING * INTO pack;result=to_jsonb(pack);
 ELSIF p_action IN ('save','prepare') THEN
  SELECT * INTO run FROM public.pilot_inventory_runs r WHERE r.id=id FOR UPDATE;
  IF run.id IS NOT NULL AND (run.department<>dep OR (run.author_id<>actor AND NOT private.has_permission('orders.manage',dep)) OR run.revision IS DISTINCT FROM v OR run.phase<>'draft' OR run.payload->>'format' IS DISTINCT FROM 'inventory-reference-v1') THEN RAISE EXCEPTION 'INVENTORY_CONFLICT' USING ERRCODE='40001';END IF;
  IF run.id IS NULL AND (v IS NOT NULL OR p_action='prepare') THEN RAISE EXCEPTION 'INVENTORY_SAVE_FIRST' USING ERRCODE='40001';END IF;
  IF p_action='save' THEN
   IF p_payload->>'mode' IS NULL OR p_payload->>'mode' NOT IN ('free','list') OR jsonb_typeof(p_payload->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(p_payload->'lines') NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'INVENTORY_LINES' USING ERRCODE='22023';END IF;
   FOR item IN SELECT value FROM jsonb_array_elements(p_payload->'lines') LOOP
    ref=private.pilot_inventory_ref(dep,(item->>'product_id')::uuid,(item->>'offer_id')::uuid);IF ref->>'key'=ANY(keys) THEN RAISE EXCEPTION 'INVENTORY_DUPLICATE_REFERENCE' USING ERRCODE='23514';END IF;keys=array_append(keys,ref->>'key');PERFORM private.pilot_inventory_number(item->>'stock');
    IF NOT (ref->>'active')::boolean AND (run.id IS NULL OR NOT EXISTS(SELECT FROM jsonb_array_elements(run.payload->'lines') l WHERE l->>'key'=ref->>'key')) THEN RAISE EXCEPTION 'INVENTORY_ARCHIVED_REFERENCE' USING ERRCODE='23514';END IF;
    items=items||jsonb_build_array(ref||jsonb_build_object('stock',coalesce(item->>'stock',''),'note',left(coalesce(item->>'note',''),400)));
   END LOOP;
   FOR item IN SELECT value FROM jsonb_array_elements(coalesce(p_payload->'target_changes','[]')) LOOP
    ref=NULL;SELECT value INTO ref FROM jsonb_array_elements(items) WHERE value->>'key'=item->>'key';IF ref IS NULL THEN RAISE EXCEPTION 'INVENTORY_TARGET_REFERENCE' USING ERRCODE='22023';END IF;
    SELECT * INTO target_row FROM private.pilot_inventory_targets nt WHERE nt.department=dep AND nt.reference_key=ref->>'key';IF (target_row.reference_key IS NULL AND item->>'version' IS NOT NULL) OR (target_row.reference_key IS NOT NULL AND target_row.revision IS DISTINCT FROM (item->>'version')::bigint) THEN RAISE EXCEPTION 'INVENTORY_TARGET_CONFLICT' USING ERRCODE='40001';END IF;
    target=private.pilot_inventory_number(item->>'target');INSERT INTO private.pilot_inventory_targets VALUES(dep,ref->>'key',target,ref->>'unit',1,actor) ON CONFLICT(department,reference_key) DO UPDATE SET target=excluded.target,revision=pilot_inventory_targets.revision+1,updated_by=actor;
   END LOOP;
   ctx=jsonb_build_object('format','inventory-reference-v1','mode',p_payload->>'mode','list',p_payload->'list','lines',items,'counted_at',coalesce(run.payload->>'counted_at',now()::text),'targets',coalesce((SELECT jsonb_object_agg(t.reference_key,to_jsonb(t.target)) FROM private.pilot_inventory_targets t WHERE t.department=dep),'{}'));
   IF run.id IS NULL THEN INSERT INTO public.pilot_inventory_runs(id,department,author_id,payload) VALUES(id,dep,actor,ctx) RETURNING * INTO run;ELSE UPDATE public.pilot_inventory_runs r SET payload=ctx,revision=r.revision+1,updated_at=now() WHERE r.id=id RETURNING * INTO run;END IF;result=to_jsonb(run);
  ELSE
   q=private.pilot_inventory_quote(dep,run);IF q->>'fingerprint' IS DISTINCT FROM p_payload->>'fingerprint' THEN RAISE EXCEPTION 'INVENTORY_QUOTE_CHANGED' USING ERRCODE='40001';END IF;
   FOR u IN SELECT value FROM jsonb_array_elements(q->'units') LOOP
    IF u->>'status'<>'ready' THEN RAISE EXCEPTION 'INVENTORY_CALCULATION_INCOMPLETE' USING ERRCODE='23514';END IF;
    IF (u->>'need')::numeric=0 THEN CONTINUE;END IF;
    SELECT value INTO choice FROM jsonb_array_elements(coalesce(p_payload->'choices','[]')) WHERE value->>'key'=u->>'key';
    SELECT value INTO option FROM jsonb_array_elements(u->'options') WHERE value->>'offer_id'=choice->>'offer_id';IF option IS NULL OR option->>'status'<>'ready' THEN RAISE EXCEPTION 'INVENTORY_CHOOSE_PACKAGE' USING ERRCODE='23514';END IF;
    qty=coalesce(private.pilot_inventory_number(choice->>'packs'),(option->>'packs')::numeric);IF qty<=0 OR qty<>trunc(qty) THEN RAISE EXCEPTION 'INVENTORY_PACK_COUNT' USING ERRCODE='22023';END IF;
    IF qty<(option->>'packs')::numeric AND coalesce(choice->>'confirm_under','false')<>'true' THEN RAISE EXCEPTION 'INVENTORY_UNDER_TARGET_CONFIRM' USING ERRCODE='23514';END IF;
    SELECT p3.* INTO prod FROM public.pilot_products p3 WHERE p3.id=(option->>'product_id')::uuid;
    x=jsonb_build_object('key',u->>'key','product_id',prod.id,'legacy_article_id',prod.legacy_article_id,'name',option->>'name','category',prod.category,'reference',option->>'reference','offer_id',option->>'offer_id','unit',u->>'unit','stock',(u->>'stock')::numeric,'target',(u->>'target')::numeric,'need',(u->>'need')::numeric,'supplier_id',option->>'supplier_id','supplier_name',option->>'supplier','email',option->>'email','packs',qty,'pack_quantity',(option->>'pack_quantity')::numeric,'pack_unit',option->>'pack_unit','ordered',qty*(option->>'pack_size')::numeric,'price',(option->>'pack_price')::numeric,'basis',option->>'price_basis','price_date',option->>'price_date','total',round(qty*(option->>'pack_price')::numeric,2),'note','','source_references',u->'members','decision_by',actor,'under_target_confirmed',coalesce(choice->>'confirm_under','false')='true');prepared=prepared||jsonb_build_array(x);
   END LOOP;
   FOR sid IN SELECT DISTINCT (jrow->>'supplier_id')::uuid FROM jsonb_array_elements(prepared) jrow LOOP
    oid=gen_random_uuid();note=left(coalesce(p_payload->'notes'->>sid::text,''),2000);
    INSERT INTO public.orders(id,supplier,author_id,author_name,department,note) SELECT oid,s.name,actor,concat_ws(' ',p.prenom,p.nom),dep,note FROM public.suppliers s JOIN public.profiles p ON p.id=actor WHERE s.id=sid;
    INSERT INTO public.order_lines(order_id,line_position,article_id,article_name,category,unit,stock,target,proposed,quantity,purchase_price,line_total)
    SELECT oid,row_number() OVER (),jrow->>'legacy_article_id',jrow->>'name',jrow->>'category',jrow->>'unit',(jrow->>'stock')::numeric,(jrow->>'target')::numeric,(jrow->>'need')::numeric,(jrow->>'ordered')::numeric,(jrow->>'price')::numeric/((jrow->>'ordered')::numeric/(jrow->>'packs')::numeric),(jrow->>'total')::numeric FROM jsonb_array_elements(prepared) jrow WHERE (jrow->>'supplier_id')::uuid=sid;
    INSERT INTO public.pilot_order_documents VALUES(oid,id,sid,jsonb_build_object('format','inventory-reference-v1','lines',(SELECT jsonb_agg(jrow) FROM jsonb_array_elements(prepared) jrow WHERE (jrow->>'supplier_id')::uuid=sid),'note',note,'quote_fingerprint',q->>'fingerprint'));ids=array_append(ids,oid);
   END LOOP;
   UPDATE public.pilot_inventory_runs r SET phase='prepared',order_ids=ids,revision=r.revision+1,updated_at=now() WHERE r.id=id RETURNING * INTO run;result=to_jsonb(run);
  END IF;
 ELSE -- Only the author's (or order manager's) new draft can be edited. Existing documents stay immutable here.
  SELECT * INTO doc FROM public.orders o WHERE o.id=id AND o.department=dep FOR UPDATE;SELECT * INTO od FROM public.pilot_order_documents d WHERE d.order_id=id;
  IF doc.id IS NULL OR NOT private.can_access_order(doc.id) OR NOT (private.has_permission('orders.manage',dep) OR (doc.author_id=actor AND private.has_permission('inventory.use',dep))) THEN RAISE EXCEPTION 'INVENTORY_ORDER_ACCESS' USING ERRCODE='42501';END IF;
  IF doc.status::text<>'Brouillon' OR doc.revision IS DISTINCT FROM v OR od.snapshot->>'format' IS DISTINCT FROM 'inventory-reference-v1' THEN RAISE EXCEPTION 'INVENTORY_ORDER_CONFLICT' USING ERRCODE='40001';END IF;
  n=0;FOR item IN SELECT value FROM jsonb_array_elements(od.snapshot->'lines') LOOP
   SELECT value INTO choice FROM jsonb_array_elements(coalesce(p_payload->'lines','[]')) WHERE value->>'key'=item->>'key';qty=private.pilot_inventory_number(choice->>'packs');IF qty IS NULL OR qty<0 OR qty<>trunc(qty) THEN RAISE EXCEPTION 'INVENTORY_PACK_COUNT' USING ERRCODE='22023';END IF;
   amount=(item->>'pack_quantity')::numeric*private.pilot_unit_factor(item->>'pack_unit',item->>'unit');IF amount IS NULL THEN RAISE EXCEPTION 'INVENTORY_ORDER_PACKAGE' USING ERRCODE='22023';END IF;
   n=n+1;items=items||jsonb_build_array(item||jsonb_build_object('packs',qty,'ordered',qty*amount,'total',round(qty*(item->>'price')::numeric,2),'edited_by',actor,'edited_at',now()));
   UPDATE public.order_lines l SET quantity=qty*amount,line_total=round(qty*(item->>'price')::numeric,2) WHERE l.order_id=id AND l.line_position=n;
  END LOOP;
  note=left(coalesce(p_payload->>'note',''),2000);UPDATE public.pilot_order_documents d SET snapshot=d.snapshot||jsonb_build_object('lines',items,'note',note) WHERE d.order_id=id;
  UPDATE public.orders o SET note=inventory_scope.note,revision=o.revision+1 WHERE o.id=id RETURNING * INTO doc;result=to_jsonb(doc);
 END IF;
 INSERT INTO private.pilot_inventory_intents VALUES(p_request,actor,dep,p_action,p_payload,result,now());RETURN result;
END $f$;
REVOKE ALL ON FUNCTION private.pilot_inventory_unit(text),private.pilot_inventory_number(text),private.pilot_inventory_ref(text,uuid,uuid),private.pilot_inventory_quote(text,public.pilot_inventory_runs),private.pilot_inventory(text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.pilot_inventory(p_action text,p_request uuid,p_payload jsonb) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$SELECT private.pilot_inventory(p_action,p_request,p_payload)$$;
REVOKE ALL ON FUNCTION public.pilot_inventory(text,uuid,jsonb) FROM PUBLIC,anon;GRANT EXECUTE ON FUNCTION public.pilot_inventory(text,uuid,jsonb) TO authenticated;
COMMIT;
