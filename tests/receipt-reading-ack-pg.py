"""Targeted receipt lookup on disposable PG only. Real reading function; synthetic Auth/access."""
import os,pathlib,tempfile,subprocess,json,shutil,re,uuid
ROOT=pathlib.Path(__file__).resolve().parents[1];BIN=pathlib.Path(os.environ.get('STOPFLOW_TEST_PG_BIN','/opt/homebrew/opt/postgresql@17/bin'));q=lambda x:"'"+str(x).replace("'","''")+"'"
def main():
 root=pathlib.Path(tempfile.mkdtemp(prefix='sf-ack-',dir='/tmp'));sock=root/'s';sock.mkdir(mode=0o700);data=root/'d';started=False;checks=[];stage='INITDB';env={k:v for k,v in os.environ.items() if not k.startswith('PG')};env['LC_ALL']='C'
 def cmd(args,stdin=None):
  p=subprocess.run([str(BIN/args[0]),*args[1:]],input=stdin,text=True,capture_output=True,env=env,timeout=40)
  if p.returncode:
   m=re.search(r'(?:ERROR|FATAL):\s+([A-Z0-9]{5}):',p.stderr);e=RuntimeError(stage);e.sqlstate=m.group(1) if m else None;e.safe=p.stderr[-1200:];raise e
  return p.stdout.strip()
 def sql(src):return cmd(['psql','-X','-qAt','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose','-h',str(sock),'-p','55474','-U','fixture_admin','-d','postgres'],src)
 def check(name,b=True):
  if not b:raise AssertionError(name)
  checks.append(name)
 def refused(name,fn):
  try:fn()
  except Exception as e:check(name,getattr(e,'sqlstate',None)=='42501')
  else:raise AssertionError(name+'_ACCEPTED')
 result={}
 try:
  assert len(os.fsencode(str(sock/'.s.PGSQL.55474')))<104
  cmd(['initdb','-D',str(data),'-U','fixture_admin','-A','trust','--no-locale','--encoding=UTF8']);cmd(['pg_ctl','-D',str(data),'-l',str(root/'pg.log'),'-o',f"-k {sock} -p 55474 -c listen_addresses=''",'-w','start']);started=True;stage='SCHEMA_SYNTHETIQUE'
  c=json.loads((ROOT/'tests/fixtures/receipt-finish-catalog.json').read_text());sql("CREATE ROLE postgres NOSUPERUSER NOCREATEROLE NOBYPASSRLS;CREATE ROLE authenticated;CREATE ROLE anon;ALTER SCHEMA public OWNER TO postgres;CREATE SCHEMA private AUTHORIZATION postgres;CREATE SCHEMA auth AUTHORIZATION postgres;GRANT USAGE ON SCHEMA public,auth TO authenticated,anon;")
  ddl='SET SESSION AUTHORIZATION postgres;'
  for t in c['columns']:
   ddl+='CREATE TABLE '+t['schema']+'.'+t['relname']+'('+','.join('"'+a['name']+'" '+a['type']+(' DEFAULT '+a['default'] if a['default'] else '')+(' PRIMARY KEY' if a['name']=='id' else '') for a in t['columns'])+');'
  ddl+='CREATE TABLE public.suppliers(id uuid);CREATE TABLE public.pilot_products(id uuid);CREATE TABLE public.pilot_product_offers(id uuid);CREATE TABLE private.pilot_catalogue_memories(id uuid);CREATE TABLE public.pilot_price_history(id uuid);'
  ddl+="CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;CREATE FUNCTION private.is_active_user() RETURNS boolean LANGUAGE sql AS $$SELECT auth.uid() IS NOT NULL$$;CREATE FUNCTION private.pilot_document_access(uuid,boolean DEFAULT false) RETURNS boolean LANGUAGE sql AS $$SELECT EXISTS(SELECT FROM public.pilot_trade_documents WHERE id=$1 AND author_id=auth.uid())$$;"
  ddl+=(ROOT/'tests/fixtures/receipt-reading-function.sql').read_text()+";REVOKE ALL ON FUNCTION public.pilot_document_reading(text,uuid,jsonb) FROM PUBLIC;GRANT EXECUTE ON FUNCTION public.pilot_document_reading(text,uuid,jsonb) TO authenticated;";sql(ddl)
  actor=str(uuid.uuid4());did=str(uuid.uuid4());rid=str(uuid.uuid4());sql('INSERT INTO public.pilot_trade_documents(id,departments,author_id,kind) VALUES('+q(did)+",ARRAY['cuisine'],"+q(actor)+",'delivery');")
  def insert(action='reading_save',who=actor,dep='cuisine',doc=did):
   rid=str(uuid.uuid4());sql('INSERT INTO private.pilot_operation_intents(id,actor,action,department,payload,result) VALUES('+','.join(map(q,[rid,who,action,dep]))+','+q(json.dumps({'id':doc}))+'::jsonb,'+q(json.dumps({'id':doc,'revision':12}))+'::jsonb);');return rid
  def read(rid,who=actor,dep='cuisine',role='authenticated'):
   out=sql('BEGIN READ ONLY;SET LOCAL ROLE '+role+';SET LOCAL request.jwt.claim.sub='+q(who)+";SELECT public.pilot_document_reading('receipt',"+q(rid)+'::uuid,'+q(json.dumps({'id':did,'department':dep}))+'::jsonb);ROLLBACK;');return json.loads(out.splitlines()[0])
  stage='MIGRATION';sql('BEGIN;SET LOCAL ROLE postgres;'+(ROOT/'supabase/pilot/receipt-reading-acknowledgement.sql').read_text()+'COMMIT;');check('migration_role_non_superutilisateur',sql("SELECT NOT rolsuper FROM pg_roles WHERE rolname='postgres'")=='t')
  for action in ['reading_save','reading_supplier','reading_catalogue']:check(action+'_retrouve',read(insert(action))['result']['revision']==12)
  check('autre_espace_de_nom_refuse',not read(insert('document_save'))['found']);check('autre_auteur_non_expose',not read(insert(who=str(uuid.uuid4())))['found']);check('autre_bon_non_expose',not read(insert(doc=str(uuid.uuid4())))['found']);check('recu_absent',not read(str(uuid.uuid4()))['found']);refused('autre_departement',lambda:read(insert(),dep='salle'));refused('anonyme',lambda:read(insert(),role='anon'));refused('autre_utilisateur',lambda:read(insert(),who=str(uuid.uuid4())));check('relecture_sans_ecriture',sql('SELECT count(*) FROM public.pilot_trade_documents')=='1')
  result=dict(resultat='PASS',tests=len(checks),controles=checks,postgresql=sql('SHOW server_version').split()[0],auth='SIMULEE',base_pilote=False)
 except Exception as e:result=dict(resultat='ECHEC',etape=stage,type=type(e).__name__,sqlstate=getattr(e,'sqlstate',None),instruction=str(e),diagnostic_fictif=getattr(e,'safe',None))
 finally:
  if started:
   try:cmd(['pg_ctl','-D',str(data),'-m','fast','-w','stop']);started=False
   except Exception:pass
  if not started:shutil.rmtree(root);result['nettoyage']='CLUSTER_ARRETE_REPERTOIRE_SUPPRIME'
  else:result['nettoyage']='ARRET_NON_CONFIRME_REPERTOIRE_CONSERVE'
  print(json.dumps(result,ensure_ascii=False))
 if result.get('resultat')!='PASS':raise SystemExit(1)
if __name__=='__main__':main()
