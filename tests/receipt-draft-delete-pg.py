"""Disposable PostgreSQL, actual deletion migration + retained access predicate.
Auth/permission rows and pre-existing document API are synthetic. No network target.
"""
import json,os,pathlib,re,shutil,subprocess,tempfile,uuid
ROOT=pathlib.Path(__file__).resolve().parents[1]
BIN=pathlib.Path(os.environ.get('STOPFLOW_TEST_PG_BIN','/opt/homebrew/opt/postgresql@17/bin'))
q=lambda x:"'"+str(x).replace("'","''")+"'"
def main():
 root=pathlib.Path(tempfile.mkdtemp(prefix='sf-del-',dir='/tmp'));socket=root/'s';socket.mkdir(mode=0o700);data=root/'data';started=False;checks=[];stage='INITDB';clean='NON_CONFIRME'
 env={k:v for k,v in os.environ.items() if not k.startswith('PG')};env['LC_ALL']='C'
 def cmd(args,stdin=None):
  p=subprocess.run([str(BIN/args[0]),*args[1:]],input=stdin,text=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=env,timeout=40)
  if p.returncode:
   m=re.search(r'(?:ERROR|FATAL):\s+([A-Z0-9]{5}):',p.stderr);e=RuntimeError('ISOLATED_'+stage);e.sqlstate=m.group(1) if m else None;e.safe={'stage':stage,'sqlstate':e.sqlstate,'message':next((x for x in p.stderr.splitlines() if x.startswith('ERROR:')), 'ISOLATED_COMMAND_FAILED')[:240]};raise e
  return p.stdout
 def sql(src):return cmd(['psql','-X','-qAt','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose','-h',str(socket),'-p','55482','-U','fixture_admin','-d','postgres'],src).strip()
 def check(name,b=True):
  if not b:raise AssertionError(name)
  checks.append(name)
 def refused(name,fn,code):
  try:fn()
  except RuntimeError as e:check(name,e.sqlstate==code)
  else:raise AssertionError(name+'_ACCEPTE')
 try:
  check('socket_prive_court',len(os.fsencode(str(socket/'/.s.PGSQL.55482')))<100)
  cmd(['initdb','-D',str(data),'-A','trust','-U','fixture_admin','--no-locale','--encoding=UTF8'])
  stage='START';cmd(['pg_ctl','-D',str(data),'-l',str(root/'postgres.log'),'-o',"-k "+str(socket)+" -p 55482 -c listen_addresses=''",'-w','start']);started=True
  stage='FIXTURE'
  sql("CREATE ROLE postgres LOGIN NOSUPERUSER NOCREATEROLE NOBYPASSRLS;CREATE ROLE authenticated NOLOGIN;CREATE ROLE anon NOLOGIN;ALTER DATABASE postgres OWNER TO postgres;CREATE SCHEMA auth;CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;GRANT USAGE ON SCHEMA auth TO postgres,authenticated,anon;GRANT ALL ON SCHEMA public TO postgres;SET SESSION AUTHORIZATION postgres;CREATE SCHEMA private;GRANT USAGE ON SCHEMA private,public TO authenticated,anon;")
  sql("SET SESSION AUTHORIZATION postgres;CREATE TABLE public.profiles(id uuid PRIMARY KEY,actif boolean DEFAULT true,prenom text,nom text);CREATE TABLE private.perms(actor uuid,dep text,key text);CREATE FUNCTION private.is_active_user() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$SELECT EXISTS(SELECT FROM public.profiles WHERE id=auth.uid() AND actif)$$;CREATE FUNCTION private.has_permission(k text,d text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$SELECT EXISTS(SELECT FROM private.perms WHERE actor=auth.uid() AND dep=d AND key=k)$$;CREATE FUNCTION private.can_read_catalog_department(d text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$SELECT EXISTS(SELECT FROM private.perms WHERE actor=auth.uid() AND dep=d)$$;")
  sql("SET SESSION AUTHORIZATION postgres;CREATE TABLE public.pilot_trade_documents(id uuid PRIMARY KEY,author_id uuid REFERENCES public.profiles(id),departments text[],revision bigint DEFAULT 1,phase text DEFAULT 'draft',receipt_state text DEFAULT 'draft',completed_control_id uuid,kind text DEFAULT 'delivery',supplier_id uuid,document_number text,document_date date,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),reading jsonb,receipt_draft jsonb,payload jsonb,received_by uuid);CREATE TABLE private.pilot_operation_intents(id uuid PRIMARY KEY,actor uuid,action text,department text,payload jsonb,result jsonb);CREATE TABLE private.pilot_document_audit(document_id uuid,actor uuid,action text,revision bigint,details jsonb);CREATE TABLE public.pilot_document_files(id uuid,document_id uuid,path text,purpose text,created_at timestamptz DEFAULT now(),name text);CREATE TABLE public.pilot_receipt_control_versions(id uuid,document_id uuid,version integer,status text);CREATE TABLE public.pilot_price_history(id uuid,document_id uuid);CREATE TABLE private.pilot_catalogue_memories(document_id uuid);CREATE FUNCTION private.pilot_receipt_review_valid(l jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$SELECT false$$;")
  defs=json.loads((ROOT/'tests/fixtures/receipt-delete-existing-functions.json').read_text())
  access=next(x['definition'] for x in defs if x['signature'].startswith('private.pilot_document_access('))
  sql('SET SESSION AUTHORIZATION postgres;'+access)
  sql("SET SESSION AUTHORIZATION postgres;CREATE FUNCTION private.pilot_documents_before_controls(p_action text,p_request uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$BEGIN IF p_action='read' THEN IF NOT private.pilot_document_access((p_payload->>'id')::uuid) THEN RAISE EXCEPTION 'DOCUMENT_ACCESS' USING ERRCODE='42501';END IF;RETURN (SELECT to_jsonb(d) FROM public.pilot_trade_documents d WHERE d.id=(p_payload->>'id')::uuid);END IF;IF p_action='list' THEN RETURN coalesce((SELECT jsonb_agg(to_jsonb(d)) FROM public.pilot_trade_documents d WHERE private.pilot_document_access(d.id) AND p_payload->>'department'=ANY(d.departments)),'[]');END IF;RAISE EXCEPTION 'FIXTURE_ACTION';END$$;CREATE FUNCTION private.pilot_receipt_view(did uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$SELECT to_jsonb(d) FROM public.pilot_trade_documents d WHERE d.id=did AND private.pilot_document_access(d.id)$$;")
  public=next(x['definition'] for x in defs if x['signature'].startswith('pilot_documents('))
  sql('SET SESSION AUTHORIZATION postgres;'+public+';REVOKE ALL ON FUNCTION public.pilot_documents(text,uuid,jsonb) FROM PUBLIC,anon;GRANT EXECUTE ON FUNCTION public.pilot_documents(text,uuid,jsonb) TO authenticated;')
  stage='MIGRATION';sql('SET SESSION AUTHORIZATION postgres;'+(ROOT/'supabase/pilot/receipt-draft-delete.sql').read_text());check('migration_installateur_non_superutilisateur',sql("SELECT NOT rolsuper FROM pg_roles WHERE rolname='postgres'")=='t')
  stage='ASSERTIONS';a,b,c=[str(uuid.uuid4()) for _ in range(3)]
  sql(f"INSERT INTO public.profiles(id) VALUES('{a}'),('{b}'),('{c}');INSERT INTO private.perms VALUES('{a}','cuisine','inventory.use'),('{b}','salle','inventory.use'),('{c}','cuisine','history.view');")
  def call(action,p,req=None,actor=a,role='authenticated'):
   src='BEGIN;SET LOCAL ROLE '+role+';SET LOCAL statement_timeout=\'3s\';SET LOCAL request.jwt.claim.sub='+q(actor)+';SELECT public.pilot_documents('+q(action)+','+q(req or uuid.uuid4())+'::uuid,'+q(json.dumps({'department':'cuisine',**p}))+'::jsonb);COMMIT;'
   out=sql(src);return json.loads(out.splitlines()[-1])
  def doc(**kw):
   did=str(uuid.uuid4());vals=dict(id=did,author_id=a,departments='{cuisine}',document_number='FICTIF-JETABLE',**kw);sql('INSERT INTO public.pilot_trade_documents('+','.join(vals)+') VALUES('+','.join(q(v) for v in vals.values())+')');return did
  did=doc();req=str(uuid.uuid4());payload=dict(id=did,version=1)
  refused('anonyme',lambda:call('delete_draft',payload,role='anon'),'42501');refused('autre_departement',lambda:call('delete_draft',payload,actor=b),'42501');refused('lecture_seule',lambda:call('delete_draft',payload,actor=c),'42501');refused('version_perimee',lambda:call('delete_draft',dict(id=did,version=9)),'40001')
  out=call('delete_draft',payload,req);check('suppression_confirmee',out['deleted'] and out['revision']==2);check('double_appui_identique',call('delete_draft',payload,req)==out);check('reponse_perdue_recue',call('receipt',{},req)['result']==out);check('absent_de_liste',call('list',{})==[]);refused('relecture_directe_refusee',lambda:call('read',dict(id=did)),'42501');refused('intention_modifiee',lambda:call('delete_draft',dict(id=did,version=2),req),'40001');check('audit_unique',sql("SELECT count(*) FROM private.pilot_document_audit WHERE document_id="+q(did))=='1');check('original_metadata_conservee',sql('SELECT count(*) FROM public.pilot_trade_documents WHERE id='+q(did))=='1')
  for state in ['pdf_pending','complete','legacy_received']:
   x=doc(receipt_state=state);refused('etat_'+state,lambda:call('delete_draft',dict(id=x,version=1)),'23514')
  x=doc(phase='applied');refused('phase_applied',lambda:call('delete_draft',dict(id=x,version=1)),'23514')
  for table in ['public.pilot_receipt_control_versions','public.pilot_price_history','private.pilot_catalogue_memories']:
   x=doc();sql('INSERT INTO '+table+'(document_id) VALUES('+q(x)+')');refused('source_conservee_'+table,lambda:call('delete_draft',dict(id=x,version=1)),'23514')
  check('fonction_privee_non_exposee',sql("SELECT has_function_privilege('authenticated','private.pilot_discard_draft(text,uuid,jsonb)','execute')")=='f')
 finally:
  if data.exists() and (data/'postmaster.pid').exists():
   cmd(['pg_ctl','-D',str(data),'-m','fast','-w','stop']);started=False
  if data.exists() and (data/'postmaster.pid').exists():raise RuntimeError('ARRET_NON_CONFIRME_REPERTOIRE_CONSERVE')
  shutil.rmtree(root);clean='ARRET_CONFIRME_REPERTOIRES_SUPPRIMES'
 print(json.dumps(dict(resultat='PASS',tests=len(checks),checks=checks,postgresql=cmd(['postgres','--version']).strip(),auth='SIMULEE',supabase_reel=False,nettoyage=clean)))
if __name__=='__main__':
 try:main()
 except Exception as e:
  print(json.dumps({'resultat':'ECHEC','type':type(e).__name__,'diagnostic':getattr(e,'safe',None),'motif':str(e)[:100]}));raise SystemExit(1)
