-- Bugs & idées. Lecture par tous les comptes actifs du pilote. Le classement
-- reste réservé aux administrateurs et les anciennes réponses restent privées.
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='20s';
-- Certains environnements d’essai n’ont que la migration du 7 décembre.
CREATE TABLE IF NOT EXISTS private.pilot_feedback_updates(
 request_id uuid PRIMARY KEY,
 feedback_id uuid NOT NULL REFERENCES public.pilot_ideas(id) ON DELETE CASCADE,
 revision bigint NOT NULL CHECK (revision>1),
 status text NOT NULL CHECK (status IN ('Nouveau','À traiter','Traité')),
 reply text CHECK (length(reply) BETWEEN 1 AND 2000),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(feedback_id,revision)
);
ALTER TABLE private.pilot_feedback_updates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.pilot_feedback_updates FROM public,anon,authenticated;
ALTER TABLE private.pilot_feedback_updates ADD COLUMN IF NOT EXISTS team_reply boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION private.pilot_feedback(p_action text, p_request uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE actor uuid=auth.uid();admin boolean=private.is_admin();can_idea boolean=private.has_permission('ideas.share','global');prior private.pilot_feedback_intents;idea public.pilot_ideas;out jsonb;ctx jsonb;kind text=p_payload->>'type';scope text=coalesce(p_payload->>'module','');note text;title text;cat text;prio text;next_status text;answer text;old_status text;lim integer;cursor_time timestamptz;cursor_id uuid;
BEGIN
 IF actor IS NULL OR NOT private.pilot_account_active(actor) THEN RAISE EXCEPTION 'FEEDBACK_ACTIVE_ACCOUNT_REQUIRED' USING ERRCODE='42501';END IF;
 IF p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' OR octet_length(p_payload::text)>16000 THEN RAISE EXCEPTION 'FEEDBACK_FIELDS' USING ERRCODE='22023';END IF;
 -- Le tableau de l’équipe expose uniquement le contenu utile au suivi.
 -- Une ancienne application sans le paramètre view conserve ses règles.
 IF p_action IN ('list','read') AND coalesce(p_payload->>'view','') IN ('team','mine') THEN
   IF coalesce(kind,'') NOT IN ('','bug','idea') OR scope NOT IN ('','application','accueil','cuisine','salle','nettoyage','general','reservations')
      OR coalesce(p_payload->>'status','') NOT IN ('','Nouveau','À traiter','Traité') THEN
     RAISE EXCEPTION 'FEEDBACK_FILTER' USING ERRCODE='22023';
   END IF;
   IF p_action='list' THEN
     lim=least(100,greatest(1,coalesce((p_payload->>'limit')::int,50)));
     cursor_time=(p_payload->>'before_time')::timestamptz;
     cursor_id=(p_payload->>'before_id')::uuid;
     WITH page AS (
       SELECT i.id,i.feedback_type,i.module,i.created_at,i.status,
         private.pilot_feedback_note(i.title) AS title,
         private.pilot_feedback_note(i.description) AS description,
         (i.author_id=actor) AS mine,
         (SELECT count(*) FROM private.pilot_feedback_updates u WHERE u.feedback_id=i.id
           AND u.reply IS NOT NULL AND (u.team_reply OR admin OR i.author_id=actor)) AS reply_count
       FROM public.pilot_ideas i
       WHERE (p_payload->>'view'='team' OR i.author_id=actor)
         AND (coalesce(kind,'')='' OR i.feedback_type=kind)
         AND (scope='' OR i.module=scope)
         AND (coalesce(p_payload->>'status','')='' OR i.status=p_payload->>'status')
         AND (cursor_time IS NULL OR (i.created_at,i.id)<(cursor_time,cursor_id))
       ORDER BY i.created_at DESC,i.id DESC LIMIT lim+1
     ), shown AS (SELECT * FROM page ORDER BY created_at DESC,id DESC LIMIT lim)
     SELECT jsonb_build_object('items',coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.created_at DESC,s.id DESC),'[]'),
       'admin',admin,'can_idea',can_idea,'has_more',(SELECT count(*)>lim FROM page))
       INTO out FROM shown s;
     RETURN out;
   END IF;
   SELECT * INTO idea FROM public.pilot_ideas i WHERE i.id=(p_payload->>'id')::uuid
     AND (p_payload->>'view'='team' OR i.author_id=actor);
   IF NOT FOUND THEN RAISE EXCEPTION 'FEEDBACK_READ_ACCESS' USING ERRCODE='42501';END IF;
   -- Aucun identifiant personnel, aucun diagnostic de l’appareil d’un collègue.
   out=jsonb_build_object('id',idea.id,'feedback_type',idea.feedback_type,'module',idea.module,
     'title',private.pilot_feedback_note(idea.title),'description',private.pilot_feedback_note(idea.description),
     'created_at',idea.created_at,'status',idea.status,'mine',idea.author_id=actor);
   IF admin OR idea.author_id=actor THEN
     out=out||jsonb_build_object('context',idea.context,'revision',idea.revision);
   END IF;
   RETURN out||jsonb_build_object('updates',coalesce((
     SELECT jsonb_agg(jsonb_build_object('status',u.status,'created_at',u.created_at,
         'reply',CASE WHEN u.team_reply THEN private.pilot_feedback_note(u.reply)
                      WHEN admin OR idea.author_id=actor THEN u.reply END,
         'team_reply',u.team_reply) ORDER BY u.revision DESC)
     FROM (
       SELECT r.*,lag(r.status,1,'Nouveau') OVER (ORDER BY r.revision) AS previous_status
       FROM private.pilot_feedback_updates r WHERE r.feedback_id=idea.id
     ) u
     WHERE u.status IS DISTINCT FROM u.previous_status OR u.team_reply OR admin OR idea.author_id=actor
   ),'[]'::jsonb));
 END IF;
 IF p_action='list' THEN
  IF coalesce(p_payload->>'type','') NOT IN ('','bug','idea') OR scope NOT IN ('','application','accueil','cuisine','salle','nettoyage','general','reservations') OR coalesce(p_payload->>'status','') NOT IN ('','Nouveau','À traiter','Traité') THEN RAISE EXCEPTION 'FEEDBACK_FILTER' USING ERRCODE='22023';END IF;
  lim=least(100,greatest(1,coalesce((p_payload->>'limit')::int,50)));cursor_time=(p_payload->>'before_time')::timestamptz;cursor_id=(p_payload->>'before_id')::uuid;
  SELECT coalesce(jsonb_agg(to_jsonb(f) ORDER BY f.created_at DESC,f.id DESC),'[]') INTO out FROM (SELECT i.*,
    (SELECT count(*) FROM private.pilot_feedback_updates u WHERE u.feedback_id=i.id AND u.reply IS NOT NULL) AS reply_count
    FROM public.pilot_ideas i WHERE (admin OR (i.author_id=actor AND (i.feedback_type='bug' OR can_idea))) AND (coalesce(kind,'')='' OR i.feedback_type=kind) AND (scope='' OR i.module=scope) AND (coalesce(p_payload->>'status','')='' OR i.status=p_payload->>'status') AND (cursor_time IS NULL OR (i.created_at,i.id)<(cursor_time,cursor_id)) ORDER BY i.created_at DESC,i.id DESC LIMIT lim) f;
  RETURN jsonb_build_object('items',out,'admin',admin,'can_idea',can_idea,'has_more',jsonb_array_length(out)=lim);
 END IF;
 IF p_action='read' THEN SELECT * INTO idea FROM public.pilot_ideas i WHERE i.id=(p_payload->>'id')::uuid AND (admin OR (i.author_id=actor AND (i.feedback_type='bug' OR can_idea)));IF NOT FOUND THEN RAISE EXCEPTION 'FEEDBACK_READ_ACCESS' USING ERRCODE='42501';END IF;RETURN to_jsonb(idea)||jsonb_build_object('updates',coalesce((
   SELECT jsonb_agg(jsonb_build_object('status',u.status,'reply',u.reply,'team_reply',u.team_reply,'created_at',u.created_at,'revision',u.revision) ORDER BY u.revision DESC)
   FROM private.pilot_feedback_updates u WHERE u.feedback_id=idea.id
  ),'[]'::jsonb));END IF;
 IF p_action IS NULL OR p_action NOT IN ('create','status') OR p_request IS NULL THEN RAISE EXCEPTION 'FEEDBACK_ACTION' USING ERRCODE='22023';END IF;
 IF p_action='status' AND admin IS NOT TRUE THEN RAISE EXCEPTION 'FEEDBACK_ADMIN_REQUIRED' USING ERRCODE='42501';END IF;
 IF p_action='create' AND (kind IS NULL OR kind NOT IN ('bug','idea') OR (kind='idea' AND NOT can_idea)) THEN RAISE EXCEPTION 'FEEDBACK_CREATE_ACCESS' USING ERRCODE='42501';END IF;
 IF (p_action='create' AND EXISTS(SELECT FROM jsonb_object_keys(p_payload) k WHERE k NOT IN ('type','description','module','context','title','category','priority'))) OR (p_action='status' AND EXISTS(SELECT FROM jsonb_object_keys(p_payload) k WHERE k NOT IN ('id','revision','status','reply','audience'))) THEN RAISE EXCEPTION 'FEEDBACK_FIELDS' USING ERRCODE='22023';END IF;
 IF p_action='create' THEN
  PERFORM private.pilot_feedback_context(coalesce(p_payload->'context','{}'));
  IF coalesce(p_payload->>'category','Idée') NOT IN ('Idée','Problème','Ergonomie','Article manquant','Bug') OR coalesce(p_payload->>'priority','Normale') NOT IN ('Normale','Importante','Urgente') THEN RAISE EXCEPTION 'FEEDBACK_FIELDS' USING ERRCODE='22023';END IF;
  p_payload=p_payload||jsonb_build_object('description',private.pilot_feedback_note(p_payload->>'description'));
  IF p_payload?'title' THEN p_payload=p_payload||jsonb_build_object('title',private.pilot_feedback_note(p_payload->>'title'));END IF;
 END IF;
 IF p_action='status' AND p_payload?'audience' AND
    (not (p_payload?'reply') OR coalesce(p_payload->>'audience','') NOT IN ('team','author')) THEN
   RAISE EXCEPTION 'FEEDBACK_AUDIENCE' USING ERRCODE='22023';
 END IF;
 IF p_action='status' AND p_payload?'reply' THEN
  IF jsonb_typeof(p_payload->'reply') IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'FEEDBACK_TEXT' USING ERRCODE='22023';END IF;
  answer=private.pilot_feedback_note(p_payload->>'reply');
  IF answer IS NULL OR answer !~ '[^[:space:]]' OR length(answer)>2000 THEN RAISE EXCEPTION 'FEEDBACK_TEXT' USING ERRCODE='22023';END IF;
  p_payload=p_payload||jsonb_build_object('reply',answer);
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
  old_status=idea.status;
  UPDATE public.pilot_ideas i SET status=next_status,revision=i.revision+1,updated_at=now(),updated_by=actor WHERE i.id=idea.id RETURNING * INTO idea;
  IF old_status IS DISTINCT FROM next_status OR answer IS NOT NULL THEN
   INSERT INTO private.pilot_feedback_updates(request_id,feedback_id,revision,status,reply,created_at,team_reply)
   VALUES(p_request,idea.id,idea.revision,next_status,answer,idea.updated_at,
    answer IS NOT NULL AND coalesce(p_payload->>'audience'='team',false));
  END IF;
 END IF;
 out=to_jsonb(idea);INSERT INTO private.pilot_feedback_intents(id,actor,action,payload,result) VALUES(p_request,actor,p_action,p_payload,out);RETURN out;
END $function$;
REVOKE ALL ON FUNCTION private.pilot_feedback(text,uuid,jsonb) FROM public,anon,authenticated;
