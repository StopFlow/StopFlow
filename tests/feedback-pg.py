"""Real disposable PostgreSQL; Auth/approval identities are simulated. No live project connection."""
import importlib.util,pathlib,json,uuid,concurrent.futures,hashlib
ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('base',ROOT/'tests/inventory-reference-pg.py');base=importlib.util.module_from_spec(spec);spec.loader.exec_module(base)
Q=base.Q;U=base.U
MIGRATION=ROOT/'supabase/migrations/20261207090617_pilot_feedback.sql'
def main():
 checks=[]
 def check(name,value=True):
  assert value,name;checks.append(name)
 try:
  with base.cluster() as sql:
   sql(base.fixture(),'FIXTURE_EXISTING_METADATA')
   sql("CREATE TABLE private.fixture_pending(id uuid PRIMARY KEY);CREATE FUNCTION private.pilot_account_active(uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$SELECT EXISTS(SELECT FROM public.profiles WHERE id=uid AND actif) AND NOT EXISTS(SELECT FROM private.fixture_pending WHERE id=uid)$$;CREATE FUNCTION private.is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$SELECT EXISTS(SELECT FROM public.profiles WHERE id=auth.uid() AND role='admin' AND private.pilot_account_active(id))$$;CREATE TABLE public.pilot_ideas(id uuid PRIMARY KEY,author_id uuid NOT NULL REFERENCES profiles(id),title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 160),description text NOT NULL CHECK(length(btrim(description)) BETWEEN 1 AND 4000),category text NOT NULL CHECK(length(category) BETWEEN 1 AND 80),priority text NOT NULL CHECK(length(priority) BETWEEN 1 AND 40),created_at timestamptz NOT NULL DEFAULT now());ALTER TABLE public.pilot_ideas OWNER TO postgres;ALTER TABLE public.pilot_ideas ENABLE ROW LEVEL SECURITY;GRANT SELECT ON public.pilot_ideas TO authenticated;CREATE POLICY pilot_approved_account ON public.pilot_ideas AS RESTRICTIVE FOR ALL TO authenticated USING(private.pilot_account_active(auth.uid())) WITH CHECK(private.pilot_account_active(auth.uid()));CREATE POLICY pilot_ideas_own_read ON public.pilot_ideas FOR SELECT TO authenticated USING(author_id=auth.uid() AND private.has_permission('ideas.share','global'));")
   admin,cook,salle,noidea,pending,disabled=[U() for _ in range(6)]
   for uid in [admin,cook,salle,noidea,pending,disabled]:sql(f"INSERT INTO auth.users VALUES({Q(uid)},{Q(uid+'@example.invalid')});INSERT INTO profiles(id,email,role,actif) VALUES({Q(uid)},{Q(uid+'@example.invalid')},{Q('admin' if uid==admin else 'employe')},{'false' if uid==disabled else 'true'});")
   sql(f"INSERT INTO private.fixture_pending VALUES({Q(pending)});")
   for uid in [admin,cook,salle]:sql(f"INSERT INTO profile_permissions(profile_id,permission_key,scope) VALUES({Q(uid)},'ideas.share','global')")
   legacy=U();sql(f"INSERT INTO pilot_ideas(id,author_id,title,description,category,priority,created_at) VALUES({Q(legacy)},{Q(cook)},'Idée ancienne','Ranger les bouteilles','Idée','Normale','2026-11-17T10:00Z')")
   original=sql("SELECT md5(jsonb_build_array(id,author_id,title,description,category,priority,created_at)::text) FROM pilot_ideas")
   sql('SET ROLE postgres;'+MIGRATION.read_text(),'MIGRATION_NON_SUPERUSER')
   check('ANCIENNE_IDEE_INCHANGEE',sql(f"SELECT md5(jsonb_build_array(id,author_id,title,description,category,priority,created_at)::text) FROM pilot_ideas WHERE id={Q(legacy)}")==original)
   def call(action,p={},who=cook,req=None):return json.loads(sql(f"SET ROLE authenticated;SET request.jwt.claim.sub={Q(who)};SELECT public.pilot_feedback({Q(action)},{Q(req or U())}::uuid,{Q(json.dumps(p))}::jsonb);",action).splitlines()[-1])
   def refused(action,p,code,**kw):
    try:call(action,p,**kw);raise AssertionError('EXPECTED_REFUSAL')
    except RuntimeError as e:assert e.diagnostic['sqlstate']==code,e.diagnostic
   ctx={'module':'cuisine','screen':'receipt','window':'','action':'control-finish','error':'SAVE_UNCONFIRMED','captured_at':'2026-12-07T09:00:00Z','version':'96744b6eb9e86608d3451344acdcb7a8588124ae','edition':'20261207-feedback1'}
   payload={'type':'bug','module':'cuisine','description':'Impossible d’enregistrer le contrôle.','context':ctx};req=U()
   with concurrent.futures.ThreadPoolExecutor(10) as pool:r=list(pool.map(lambda _:call('create',payload,req=req),range(10)))
   check('DIX_APPUIS_UN_SEUL_SIGNALEMENT',all(x==r[0] for x in r) and sql("SELECT count(*) FROM pilot_ideas WHERE feedback_type='bug'")=='1')
   check('CONTEXTE_PRESERVE',r[0]['context']==ctx)
   check('REPRISE_APRES_REPONSE_PERDUE',call('create',payload,req=req)==r[0]);refused('create',{**payload,'description':'Une autre intention'},'40001',req=req);check('INTENTION_MODIFIEE_REFUSEE')
   refused('create',payload,'40001',who=salle,req=req);check('AUTRE_AUTEUR_MEME_ID_REFUSE')
   other=call('create',{**payload,'description':'Retour Salle'},who=salle)
   check('CUISINE_NE_VOIT_PAS_SALLE',len(call('list')['items'])==2 and all(x['author_id']==cook for x in call('list')['items']))
   check('ADMIN_VOIT_EQUIPE_ET_LEGACY',len(call('list',who=admin)['items'])==3)
   check('FILTRE_BUG_MODULE',len(call('list',{'type':'bug','module':'cuisine'},who=admin)['items'])==2)
   check('ANCIENNE_IDEE_CONSULTABLE',call('read',{'id':legacy})['title']=='Idée ancienne')
   refused('read',{'id':other['id']},'42501');refused('status',{'id':req,'revision':1,'status':'Traité'},'42501');check('DETAIL_ET_CLASSEMENT_INTERDITS_AUTRES_PROFILS')
   p={'id':req,'revision':1,'status':'À traiter'};rid=U();updated=call('status',p,who=admin,req=rid);check('ADMIN_CLASSEMENT_VERSIONNE',updated['status']=='À traiter' and updated['revision']==2 and updated['updated_by']==admin);check('CLASSEMENT_IDEMPOTENT',call('status',p,who=admin,req=rid)==updated)
   refused('status',{'id':req,'revision':1,'status':'Traité'},'40001',who=admin);check('CONFLIT_CLASSEMENT_REFUSE');call('status',{'id':req,'revision':2,'status':'Traité'},who=admin);check('FILTRE_STATUT',len(call('list',{'status':'Traité'},who=admin)['items'])==1)
   for who in [pending,disabled]:refused('create',payload,'42501',who=who);refused('list',{},'42501',who=who)
   check('COMPTES_ATTENTE_ET_DESACTIVES_REFUSES')
   anonymous=sql("SELECT NOT has_function_privilege('anon','public.pilot_feedback(text,uuid,jsonb)','EXECUTE')");check('ANONYME_REFUSE',anonymous=='t')
   check('ECRITURE_DIRECTE_INTERDITE',sql("SELECT NOT has_table_privilege('authenticated','public.pilot_ideas','INSERT') AND NOT has_table_privilege('authenticated','public.pilot_ideas','UPDATE') AND NOT has_table_privilege('authenticated','private.pilot_feedback_intents','SELECT')")=='t')
   no=call('create',payload,who=noidea);check('EMPLOYE_SANS_PERMISSION_IDEE_PEUT_SIGNALER_ET_RELIRE_BUG',call('read',{'id':no['id']},who=noidea)['id']==no['id']);refused('create',{'type':'idea','module':'general','title':'Idée','description':'Test'},'42501',who=noidea);check('PERMISSION_IDEE_CONSERVEE')
   for bad in [{**ctx,'password':'x'},{**ctx,'screen':'Client Quentin'},{**ctx,'error':'contact@example.invalid'},{**ctx,'photo':'base64'}]:refused('create',{**payload,'context':bad},'22023')
   check('CONTEXTE_LIBRE_PHOTOS_CLES_ET_COORDONNEES_REFUSES')
   pii=call('create',{**payload,'description':'e-mail test@example.invalid téléphone 0477 12 34 56 clé sk-fictitioussecret password=private'});check('NOTE_NETTOYEE','example.invalid' not in pii['description'] and '0477' not in pii['description'] and 'sk-' not in pii['description'] and 'private' not in pii['description'])
   check('JOURNAL_SANS_SECRETS',sql("SELECT count(*) FROM private.pilot_feedback_intents WHERE payload::text LIKE '%sk-%' OR payload::text LIKE '%0477%' OR payload::text LIKE '%test@example.invalid%'")=='0')
   refused('create',{**payload,'password':'x'},'22023');check('CHAMPS_HORS_CONTEXTE_REFUSES')
   check('PAGINATION',len(call('list',{'limit':2},who=admin)['items'])==2 and call('list',{'limit':2},who=admin)['has_more'])
   print(json.dumps({'resultat':'PASS','tests':len(checks),'checks':checks,'moteur':sql('SHOW server_version'),'auth':'SIMULEE','supabase_reel':False}),flush=True)
 except Exception as e:print(json.dumps({'resultat':'ECHEC','type':type(e).__name__,'diagnostic':getattr(e,'diagnostic',None),'assertion':str(e)[:180]}),flush=True);raise
if __name__=='__main__':main()
