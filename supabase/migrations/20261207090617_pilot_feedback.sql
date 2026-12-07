-- Additive pilot feedback. Original idea IDs, authors, text and dates are preserved.
BEGIN;
SET LOCAL lock_timeout='3s';SET LOCAL statement_timeout='30s';
ALTER TABLE public.pilot_ideas ADD COLUMN feedback_type text NOT NULL DEFAULT 'idea' CHECK(feedback_type IN ('idea','bug')),ADD COLUMN module text NOT NULL DEFAULT '' CHECK(module IN ('','application','accueil','cuisine','salle','nettoyage','general','reservations')),ADD COLUMN context jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(context)='object'),ADD COLUMN status text NOT NULL DEFAULT 'Nouveau' CHECK(status IN ('Nouveau','À traiter','Traité')),ADD COLUMN revision bigint NOT NULL DEFAULT 1,ADD COLUMN updated_at timestamptz,ADD COLUMN updated_by uuid REFERENCES public.profiles(id);
CREATE INDEX pilot_feedback_scope ON public.pilot_ideas(author_id,created_at DESC,id DESC);
CREATE INDEX pilot_feedback_filters ON public.pilot_ideas(feedback_type,module,created_at DESC,id DESC);
CREATE TABLE private.pilot_feedback_intents(id uuid PRIMARY KEY,actor uuid NOT NULL REFERENCES public.profiles(id),action text NOT NULL,payload jsonb NOT NULL,result jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE private.pilot_feedback_intents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.pilot_feedback_intents FROM PUBLIC,anon,authenticated;
DROP POLICY pilot_ideas_own_read ON public.pilot_ideas;
CREATE POLICY pilot_ideas_own_read ON public.pilot_ideas FOR SELECT TO authenticated USING(author_id=auth.uid() AND (feedback_type='bug' OR private.has_permission('ideas.share','global')));
CREATE POLICY pilot_feedback_admin_read ON public.pilot_ideas FOR SELECT TO authenticated USING(private.is_admin());
CREATE FUNCTION private.pilot_feedback_note(v text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$ SELECT btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(v,'https?://[^[:space:]]+','[lien retiré]','gi'),'[[:alnum:]_.+-]+@[[:alnum:].-]+\.[a-z]{2,}','[e-mail retiré]','gi'),'(sb_secret_|sk-)[A-Za-z0-9_-]+','[clé retirée]','g'),'eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+','[jeton retiré]','g'),'(mot de passe|password|api[_ -]?key|token)[[:space:]]*[:=][[:space:]]*[^[:space:]]+','[identifiant privé retiré]','gi'),'(\+[0-9][0-9 ().-]{7,}[0-9]|\m0[0-9 ().-]{8,}[0-9])','[téléphone retiré]','g')) $$;
CREATE FUNCTION private.pilot_feedback_context(c jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
BEGIN
 IF c IS NULL OR jsonb_typeof(c)<>'object' OR octet_length(c::text)>2500 OR EXISTS(SELECT FROM jsonb_object_keys(c) k WHERE k NOT IN ('module','screen','window','action','error','captured_at','version','edition')) THEN RAISE EXCEPTION 'FEEDBACK_CONTEXT_FIELDS' USING ERRCODE='22023';END IF;
 IF coalesce(c->>'module','') NOT IN ('','application','accueil','cuisine','salle','nettoyage','general','reservations') OR coalesce(c->>'screen','') NOT IN ('','home','receipt','inventory','articles','suppliers','orders','temperatures','checklists','history','lunch','monthly','feedback','team','settings','installation','service','editor','clients','profile') OR coalesce(c->>'window','') NOT IN ('','temperature','confirmation','reservation','detail','placement','document','original','supplier','inventory','profile','installation','other') OR coalesce(c->>'action','') NOT IN ('','control-finish','guide-finish','guide-save','guide-sync-catalogue','guide-supplier-save','sheet-temperature','temperature-ok','packaging_intact','ai-start','control-start','reading-retry','save','prepare','count','submit','validate','order-edit-save','confirm','cancel','new','booking-save','layout-save','save-layout','arrived','departed','guide-section','original','open-document','new-count') OR coalesce(c->>'error','') NOT IN ('','SAVE_UNCONFIRMED','SAVE_FAILED','ACCESS_DENIED','VERSION_CONFLICT','REQUIRED_FIELD','NETWORK','READ_FAILED') OR (coalesce(c->>'version','')<>'' AND c->>'version'!~'^[a-f0-9]{40}$') OR (coalesce(c->>'edition','')<>'' AND c->>'edition'!~'^[a-z0-9-]{1,60}$') THEN RAISE EXCEPTION 'FEEDBACK_CONTEXT_VALUE' USING ERRCODE='22023';END IF;
 IF coalesce(c->>'captured_at','')<>'' THEN IF c->>'captured_at'!~'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}' THEN RAISE EXCEPTION 'FEEDBACK_CONTEXT_DATE' USING ERRCODE='22023';END IF;PERFORM (c->>'captured_at')::timestamptz;END IF;
 RETURN c;
END $$;
CREATE FUNCTION private.pilot_feedback(p_action text,p_request uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid=auth.uid();admin boolean=private.is_admin();can_idea boolean=private.has_permission('ideas.share','global');prior private.pilot_feedback_intents;idea public.pilot_ideas;out jsonb;ctx jsonb;kind text=p_payload->>'type';scope text=coalesce(p_payload->>'module','');note text;title text;cat text;prio text;next_status text;lim integer;cursor_time timestamptz;cursor_id uuid;
BEGIN
 IF actor IS NULL OR NOT private.pilot_account_active(actor) THEN RAISE EXCEPTION 'FEEDBACK_ACTIVE_ACCOUNT_REQUIRED' USING ERRCODE='42501';END IF;
 IF p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' OR octet_length(p_payload::text)>16000 THEN RAISE EXCEPTION 'FEEDBACK_FIELDS' USING ERRCODE='22023';END IF;
 IF p_action='list' THEN
  IF coalesce(p_payload->>'type','') NOT IN ('','bug','idea') OR scope NOT IN ('','application','accueil','cuisine','salle','nettoyage','general','reservations') OR coalesce(p_payload->>'status','') NOT IN ('','Nouveau','À traiter','Traité') THEN RAISE EXCEPTION 'FEEDBACK_FILTER' USING ERRCODE='22023';END IF;
  lim=least(100,greatest(1,coalesce((p_payload->>'limit')::int,50)));cursor_time=(p_payload->>'before_time')::timestamptz;cursor_id=(p_payload->>'before_id')::uuid;
  SELECT coalesce(jsonb_agg(to_jsonb(f) ORDER BY f.created_at DESC,f.id DESC),'[]') INTO out FROM (SELECT i.* FROM public.pilot_ideas i WHERE (admin OR (i.author_id=actor AND (i.feedback_type='bug' OR can_idea))) AND (coalesce(kind,'')='' OR i.feedback_type=kind) AND (scope='' OR i.module=scope) AND (coalesce(p_payload->>'status','')='' OR i.status=p_payload->>'status') AND (cursor_time IS NULL OR (i.created_at,i.id)<(cursor_time,cursor_id)) ORDER BY i.created_at DESC,i.id DESC LIMIT lim) f;
  RETURN jsonb_build_object('items',out,'admin',admin,'can_idea',can_idea,'has_more',jsonb_array_length(out)=lim);
 END IF;
 IF p_action='read' THEN SELECT * INTO idea FROM public.pilot_ideas i WHERE i.id=(p_payload->>'id')::uuid AND (admin OR (i.author_id=actor AND (i.feedback_type='bug' OR can_idea)));IF NOT FOUND THEN RAISE EXCEPTION 'FEEDBACK_READ_ACCESS' USING ERRCODE='42501';END IF;RETURN to_jsonb(idea);END IF;
 IF p_action NOT IN ('create','status') OR p_request IS NULL THEN RAISE EXCEPTION 'FEEDBACK_ACTION' USING ERRCODE='22023';END IF;
 IF p_action='status' AND NOT admin THEN RAISE EXCEPTION 'FEEDBACK_ADMIN_REQUIRED' USING ERRCODE='42501';END IF;
 IF p_action='create' AND (kind IS NULL OR kind NOT IN ('bug','idea') OR (kind='idea' AND NOT can_idea)) THEN RAISE EXCEPTION 'FEEDBACK_CREATE_ACCESS' USING ERRCODE='42501';END IF;
 IF (p_action='create' AND EXISTS(SELECT FROM jsonb_object_keys(p_payload) k WHERE k NOT IN ('type','description','module','context','title','category','priority'))) OR (p_action='status' AND EXISTS(SELECT FROM jsonb_object_keys(p_payload) k WHERE k NOT IN ('id','revision','status'))) THEN RAISE EXCEPTION 'FEEDBACK_FIELDS' USING ERRCODE='22023';END IF;
 IF p_action='create' THEN
  PERFORM private.pilot_feedback_context(coalesce(p_payload->'context','{}'));
  IF coalesce(p_payload->>'category','Idée') NOT IN ('Idée','Problème','Ergonomie','Article manquant','Bug') OR coalesce(p_payload->>'priority','Normale') NOT IN ('Normale','Importante','Urgente') THEN RAISE EXCEPTION 'FEEDBACK_FIELDS' USING ERRCODE='22023';END IF;
  p_payload=p_payload||jsonb_build_object('description',private.pilot_feedback_note(p_payload->>'description'));
  IF p_payload?'title' THEN p_payload=p_payload||jsonb_build_object('title',private.pilot_feedback_note(p_payload->>'title'));END IF;
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_request::text,122));
 SELECT * INTO prior FROM private.pilot_feedback_intents i WHERE i.id=p_request;
 IF FOUND THEN IF prior.actor<>actor OR prior.action<>p_action OR prior.payload<>p_payload THEN RAISE EXCEPTION 'FEEDBACK_INTENTION_CHANGED' USING ERRCODE='40001';END IF;RETURN prior.result;END IF;
 IF p_action='create' THEN
  IF scope NOT IN ('','application','accueil','cuisine','salle','nettoyage','general','reservations') THEN RAISE EXCEPTION 'FEEDBACK_MODULE' USING ERRCODE='22023';END IF;
  note=private.pilot_feedback_note(p_payload->>'description');title=private.pilot_feedback_note(p_payload->>'title');cat=coalesce(p_payload->>'category','Idée');prio=coalesce(p_payload->>'priority','Normale');ctx=private.pilot_feedback_context(coalesce(p_payload->'context','{}'));
  IF kind='bug' THEN title='Bug';cat='Bug';prio='Normale';IF scope IS DISTINCT FROM coalesce(ctx->>'module','') THEN RAISE EXCEPTION 'FEEDBACK_MODULE_CONTEXT' USING ERRCODE='22023';END IF;END IF;
  IF note IS NULL OR length(note) NOT BETWEEN 1 AND 4000 OR title IS NULL OR length(title) NOT BETWEEN 1 AND 160 OR length(cat) NOT BETWEEN 1 AND 80 OR length(prio) NOT BETWEEN 1 AND 40 THEN RAISE EXCEPTION 'FEEDBACK_TEXT' USING ERRCODE='22023';END IF;
  INSERT INTO public.pilot_ideas(id,author_id,title,description,category,priority,feedback_type,module,context) VALUES(p_request,actor,title,note,cat,prio,kind,scope,ctx) RETURNING * INTO idea;
 ELSE
  SELECT * INTO idea FROM public.pilot_ideas i WHERE i.id=(p_payload->>'id')::uuid FOR UPDATE;
  IF idea.id IS NULL OR idea.revision IS DISTINCT FROM (p_payload->>'revision')::bigint THEN RAISE EXCEPTION 'FEEDBACK_VERSION_CHANGED' USING ERRCODE='40001';END IF;
  next_status=p_payload->>'status';IF next_status IS NULL OR next_status NOT IN ('Nouveau','À traiter','Traité') THEN RAISE EXCEPTION 'FEEDBACK_STATUS' USING ERRCODE='22023';END IF;
  UPDATE public.pilot_ideas i SET status=next_status,revision=i.revision+1,updated_at=now(),updated_by=actor WHERE i.id=idea.id RETURNING * INTO idea;
 END IF;
 out=to_jsonb(idea);INSERT INTO private.pilot_feedback_intents(id,actor,action,payload,result) VALUES(p_request,actor,p_action,p_payload,out);RETURN out;
END $$;
REVOKE ALL ON FUNCTION private.pilot_feedback_note(text),private.pilot_feedback_context(jsonb),private.pilot_feedback(text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.pilot_feedback(p_action text,p_request uuid,p_payload jsonb) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$SELECT private.pilot_feedback(p_action,p_request,p_payload)$$;
REVOKE ALL ON FUNCTION public.pilot_feedback(text,uuid,jsonb) FROM PUBLIC,anon;GRANT EXECUTE ON FUNCTION public.pilot_feedback(text,uuid,jsonb) TO authenticated;
COMMIT;
