"""Disposable PostgreSQL, actual bounded AI ledger + retained document access predicate.
Auth/permission rows and pre-existing document API are synthetic. No network target.
"""
import json,os,pathlib,re,shutil,subprocess,tempfile,uuid,hashlib,concurrent.futures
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
  sql("SET SESSION AUTHORIZATION postgres;CREATE TABLE public.profiles(id uuid PRIMARY KEY,actif boolean DEFAULT true,prenom text,nom text,role text);CREATE TABLE private.perms(actor uuid,dep text,key text);CREATE FUNCTION private.is_active_user() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$SELECT EXISTS(SELECT FROM public.profiles WHERE id=auth.uid() AND actif)$$;CREATE FUNCTION private.has_permission(k text,d text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$SELECT EXISTS(SELECT FROM private.perms WHERE actor=auth.uid() AND dep=d AND key=k)$$;CREATE FUNCTION private.can_read_catalog_department(d text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$SELECT EXISTS(SELECT FROM private.perms WHERE actor=auth.uid() AND dep=d)$$;")
  sql("SET SESSION AUTHORIZATION postgres;CREATE TABLE public.pilot_trade_documents(id uuid PRIMARY KEY,author_id uuid REFERENCES public.profiles(id),departments text[],revision bigint DEFAULT 1,phase text DEFAULT 'draft',receipt_state text DEFAULT 'draft',completed_control_id uuid,kind text DEFAULT 'delivery',supplier_id uuid,document_number text,document_date date,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),reading jsonb,receipt_draft jsonb,payload jsonb,received_by uuid);CREATE TABLE private.pilot_operation_intents(id uuid PRIMARY KEY,actor uuid,action text,department text,payload jsonb,result jsonb);CREATE TABLE private.pilot_document_audit(document_id uuid,actor uuid,action text,revision bigint,details jsonb);CREATE TABLE public.pilot_document_files(id uuid,document_id uuid,path text,purpose text,created_at timestamptz DEFAULT now(),name text);CREATE TABLE public.pilot_receipt_control_versions(id uuid,document_id uuid,version integer,status text);CREATE TABLE public.pilot_price_history(id uuid,document_id uuid);CREATE TABLE private.pilot_catalogue_memories(document_id uuid);CREATE FUNCTION private.pilot_receipt_review_valid(l jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$SELECT false$$;")
  defs=json.loads((ROOT/'tests/fixtures/receipt-delete-existing-functions.json').read_text())
  access=next(x['definition'] for x in defs if x['signature'].startswith('private.pilot_document_access('))
  sql('SET SESSION AUTHORIZATION postgres;'+access)
  sql("SET SESSION AUTHORIZATION postgres;CREATE FUNCTION private.pilot_documents_before_controls(p_action text,p_request uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$BEGIN IF p_action='read' THEN IF NOT private.pilot_document_access((p_payload->>'id')::uuid) THEN RAISE EXCEPTION 'DOCUMENT_ACCESS' USING ERRCODE='42501';END IF;RETURN (SELECT to_jsonb(d) FROM public.pilot_trade_documents d WHERE d.id=(p_payload->>'id')::uuid);END IF;IF p_action='list' THEN RETURN coalesce((SELECT jsonb_agg(to_jsonb(d)) FROM public.pilot_trade_documents d WHERE private.pilot_document_access(d.id) AND p_payload->>'department'=ANY(d.departments)),'[]');END IF;RAISE EXCEPTION 'FIXTURE_ACTION';END$$;CREATE FUNCTION private.pilot_receipt_view(did uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$SELECT to_jsonb(d) FROM public.pilot_trade_documents d WHERE d.id=did AND private.pilot_document_access(d.id)$$;")
  public=next(x['definition'] for x in defs if x['signature'].startswith('pilot_documents('))
  sql('SET SESSION AUTHORIZATION postgres;'+public+';REVOKE ALL ON FUNCTION public.pilot_documents(text,uuid,jsonb) FROM PUBLIC,anon;GRANT EXECUTE ON FUNCTION public.pilot_documents(text,uuid,jsonb) TO authenticated;')
  sql("CREATE SCHEMA extensions;CREATE EXTENSION pgcrypto WITH SCHEMA extensions;GRANT USAGE ON SCHEMA extensions TO postgres;GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA extensions TO postgres;SET SESSION AUTHORIZATION postgres;ALTER TABLE public.pilot_trade_documents ADD COLUMN discarded_at timestamptz;ALTER TABLE public.pilot_document_files ADD COLUMN sha256 text;ALTER TABLE public.pilot_document_files ADD PRIMARY KEY(id);CREATE FUNCTION private.is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$SELECT EXISTS(SELECT FROM public.profiles WHERE id=auth.uid() AND role='admin')$$;CREATE FUNCTION public.pilot_receipt_controls(p_action text,p_request uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$DECLARE item jsonb;BEGIN item=p_payload;RETURN jsonb_build_object('description',coalesce(item->>'description',''));END$$;")
  stage='MIGRATION_AI';sql('SET SESSION AUTHORIZATION postgres;'+(ROOT/'supabase/pilot/receipt-ai-budget.sql').read_text());sql('SET SESSION AUTHORIZATION postgres;'+(ROOT/'supabase/pilot/receipt-ai-response-recovery.sql').read_text())
  secret='b'*64;sql("UPDATE private.pilot_ai_budget SET server_token_hash=extensions.digest("+q(secret)+",'sha256')")
  a,b,admin=[str(uuid.uuid4()) for _ in range(3)];sql(f"INSERT INTO public.profiles(id,role) VALUES('{a}','employe'),('{b}','employe'),('{admin}','admin');INSERT INTO private.perms VALUES('{a}','cuisine','inventory.use'),('{b}','salle','inventory.use'),('{admin}','cuisine','articles.manage');")
  def fixture_doc():
   did,fid=str(uuid.uuid4()),str(uuid.uuid4());sha='a'*64
   sql(f"INSERT INTO public.pilot_trade_documents(id,author_id,departments,document_number) VALUES('{did}','{a}','{{cuisine}}','FICTIF');INSERT INTO public.pilot_document_files(id,document_id,sha256,purpose) VALUES('{fid}','{did}','{sha}','original')")
   fp=hashlib.sha256((fid+':'+sha+':0:gpt-5.4-mini-2026-03-17:receipt-ai-v1').encode()).hexdigest()
   return dict(department='cuisine',id=did,file_id=fid,sha256=sha,rotation=0,fingerprint=fp,model='gpt-5.4-mini-2026-03-17')
  def call(action,p,req=None,actor=a,role='authenticated',token=secret):
   src='BEGIN;SET LOCAL ROLE '+role+';SET LOCAL request.jwt.claim.sub='+q(actor)+';SELECT public.pilot_ai_scans('+q(action)+','+q(req or uuid.uuid4())+'::uuid,'+q(json.dumps(p))+'::jsonb,'+(q(token) if token is not None else 'NULL')+');COMMIT;'
   return json.loads(sql(src).splitlines()[-1])
  stage='AI_BUDGET_ASSERTIONS';p=fixture_doc();rid=str(uuid.uuid4())
  refused('anonyme',lambda:call('reserve',p,role='anon'),'42501');refused('sans_secret_serveur',lambda:call('reserve',p,token=None),'42501');refused('secret_faux',lambda:call('reserve',p,token='c'*64),'42501');refused('autre_departement',lambda:call('reserve',p,actor=b),'42501');refused('rapport_employe',lambda:call('report',{},token=None),'42501')
  with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:r=list(pool.map(lambda _:call('reserve',p,rid),range(2)))
  check('un_seul_appel_concurrent',sum(x['claimed'] for x in r)==1);check('reprise_sans_nouvelle_reservation',not call('reserve',p,rid)['claimed'])
  usage=dict(input_tokens=3000,output_tokens=2000);result=dict(model=p['model'],candidates={'lines':[{'description':'BabyTop fictif','lots':['276727']}]})
  call('complete',dict(p,scan_id=rid,result=result,usage=usage),rid);cached=call('lookup',p,rid)['job'];check('cache_lots_persistant',cached['result']['candidates']['lines'][0]['lots']==['276727']);check('usage_cout_derive',sql('SELECT estimated_microusd FROM private.pilot_ai_jobs WHERE id='+q(rid))=='11250')
  check('rapport_admin',call('report',{},actor=admin,token=None)['scans']==1);check('cout_usd_comparable',call('report',{},actor=admin,token=None)['estimated_usd']==0.01125)
  call('complete',dict(p,scan_id=rid,result=result,usage=usage),rid);check('double_complete_unique',sql('SELECT count(*) FROM private.pilot_ai_jobs')=='1')
  p2=dict(p,force=True);rid2=str(uuid.uuid4());check('rescan_explicite_possible',call('reserve',p2,rid2)['claimed']);call('uncertain',dict(p2,scan_id=rid2,safe_code='AI_TIMEOUT'),rid2);check('incertain_bloque_nouvel_identifiant',not call('reserve',p2)['claimed']);check('budget_incertain_reste_reserve',call('report',{},actor=admin,token=None)['committed_usd']>0.15)
  for i in range(9):call('reserve',fixture_doc())
  refused('onzieme_bon',lambda:call('reserve',fixture_doc()),'54000')
  # Independent fixture budget saturation, no changes to the immutable production ceiling.
  sql('UPDATE private.pilot_ai_jobs SET estimated_microusd=NULL')
  p3=dict(p,rotation=90,fingerprint=hashlib.sha256((p['file_id']+':'+p['sha256']+':90:'+p['model']+':receipt-ai-v1').encode()).hexdigest())
  for i in range(1):
   p3['rotation']=0;p3['fingerprint']=p['fingerprint'];p3['force']=True
   # Mark previous fixture uncertain as completed (full reserved cost) to exercise more reservations of one document.
   sql("UPDATE private.pilot_ai_jobs SET state='completed' WHERE document_id="+q(p['id']))
   call('reserve',p3)
  sql("UPDATE private.pilot_ai_jobs SET state='completed' WHERE document_id="+q(p['id']))
  refused('budget_cinq_dollars',lambda:call('reserve',dict(p,force=True)),'54000');check('plafond_jamais_depasse',float(call('report',{},actor=admin,token=None)['committed_usd'])==4.8)
  check('lots_canonises',json.loads(sql("SELECT public.pilot_receipt_controls('x',NULL,'{\"description\":\"Fictif\",\"lots\":[\"276727\"]}')"))['lots']==['276727'])
  stage='RECOVERY_ASSERTIONS';sql('DELETE FROM private.pilot_ai_jobs');p=fixture_doc();old=str(uuid.uuid4());call('reserve',p,old);call('uncertain',dict(p,scan_id=old,safe_code='AI_OUTPUT_INVALID'),old)
  check('ancienne_tentative_sans_faux_tokens',call('status',p)['job']['input_tokens'] is None)
  retry=dict(p,force=True,retry_of=old);refused('relance_non_confirmee',lambda:call('reserve',retry),'22023');retry['retry_confirmed']=True
  ids=[str(uuid.uuid4()),str(uuid.uuid4())]
  with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:r=list(pool.map(lambda rid:call('reserve',retry,rid),ids))
  check('double_relance_un_seul_appel',sum(x['claimed'] for x in r)==1);new=r[0]['job']['id'];check('meme_nouvelle_tentative',new==r[1]['job']['id']);check('budget_ancien_inconnu_conserve',call('report',{},actor=admin,token=None)['committed_usd']==.8)
  check('ancien_etat_conserve',sql('SELECT state FROM private.pilot_ai_jobs WHERE id='+q(old))=='uncertain');check('lien_successeur',sql('SELECT superseded_by FROM private.pilot_ai_jobs WHERE id='+q(old))==new)
  refused('pas_relance_en_cours',lambda:call('reserve',dict(p,force=True,retry_of=new,retry_confirmed=True)),'40001')
  diag=dict(stage='ROW',row=2,field='quantity',reason='TYPE');call('usage',dict(retry,scan_id=new,usage=usage),new);call('uncertain',dict(retry,scan_id=new,safe_code='AI_OUTPUT_INVALID',diagnostic=diag),new)
  failed=call('status',p)['job'];check('tokens_sans_fiche',failed['input_tokens']==3000 and failed['output_tokens']==2000 and failed['result'] is None);check('diagnostic_structurel',failed['diagnostic']==diag);check('budget_estime_plus_ancien_reserve',call('report',{},actor=admin,token=None)['committed_usd']==.41125)
  refused('diagnostic_prive_refuse',lambda:call('uncertain',dict(retry,scan_id=new,diagnostic=dict(diag,private='SECRET')) ,new),'22023')
  refused('tokens_contradictoires_refuses',lambda:call('usage',dict(retry,scan_id=new,usage=dict(input_tokens=42,output_tokens=42)),new),'22023')

 finally:
  if data.exists() and (data/'postmaster.pid').exists():cmd(['pg_ctl','-D',str(data),'-m','fast','-w','stop']);started=False
  if data.exists() and (data/'postmaster.pid').exists():raise RuntimeError('ARRET_NON_CONFIRME')
  shutil.rmtree(root);clean='ARRET_CONFIRME_REPERTOIRES_SUPPRIMES'
 print(json.dumps(dict(resultat='PASS',tests=len(checks),checks=checks,openai_reel=False,auth='SIMULEE',postgresql=cmd(['postgres','--version']).strip(),nettoyage=clean)))
if __name__=='__main__':
 try:main()
 except Exception as e:print(json.dumps({'resultat':'ECHEC','type':type(e).__name__,'diagnostic':getattr(e,'safe',None),'motif':str(e)[:100]}));raise SystemExit(1)
