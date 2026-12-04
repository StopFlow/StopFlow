"""Targeted isolated PostgreSQL test. Real retained receipt RPC; synthetic permission/Auth helpers.
No external connection, credentials or existing cluster. PG_BINDIR may select PG17/18.
"""
import os,pathlib,tempfile,subprocess,json,shutil,re,uuid
ROOT=pathlib.Path(__file__).resolve().parents[1]
BIN=pathlib.Path(os.environ.get('STOPFLOW_TEST_PG_BIN','/opt/homebrew/opt/postgresql@17/bin'))
q=lambda x:"'"+str(x).replace("'","''")+"'"
def main():
 root=pathlib.Path(tempfile.mkdtemp(prefix='sf-finish-',dir='/tmp'));sock=root/'s';sock.mkdir(mode=0o700);data=root/'d';started=False;checks=[];stage='INITDB';clean='NON_CONFIRME'
 env={k:v for k,v in os.environ.items() if not k.startswith('PG')};env['LC_ALL']='C'
 def cmd(args,stdin=None):
  p=subprocess.run([str(BIN/args[0]),*args[1:]],input=stdin,text=True,capture_output=True,env=env,timeout=40)
  if p.returncode:
   m=re.search(r'(?:ERROR|FATAL):\s+([A-Z0-9]{5}):',p.stderr);e=RuntimeError(stage);e.sqlstate=m.group(1) if m else None;e.safe=p.stderr[-1500:];raise e
  return p.stdout.strip()
 def sql(src):return cmd(['psql','-X','-qAt','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose','-h',str(sock),'-p','55476','-U','fixture_admin','-d','postgres'],src)
 def check(name,b=True):
  if not b:raise AssertionError(name)
  checks.append(name)
 def refused(name,fn,state):
  try:fn()
  except Exception as e:check(name,getattr(e,'sqlstate',None)==state)
  else:raise AssertionError(name+'_ACCEPTED')
 result={}
 try:
  assert len(os.fsencode(str(sock/'.s.PGSQL.55476')))<104
  cmd(['initdb','-D',str(data),'-U','fixture_admin','-A','trust','--no-locale','--encoding=UTF8']);cmd(['pg_ctl','-D',str(data),'-l',str(root/'pg.log'),'-o',f"-k {sock} -p 55476 -c listen_addresses=''",'-w','start']);started=True;stage='SCHEMA_SYNTHETIQUE'
  c=json.loads((ROOT/'tests/fixtures/receipt-finish-catalog.json').read_text());sql("CREATE ROLE postgres NOSUPERUSER NOCREATEROLE NOBYPASSRLS;CREATE ROLE authenticated;CREATE ROLE anon;ALTER SCHEMA public OWNER TO postgres;CREATE SCHEMA private AUTHORIZATION postgres;CREATE SCHEMA auth AUTHORIZATION postgres;CREATE SCHEMA storage AUTHORIZATION postgres;GRANT USAGE ON SCHEMA public,private,auth TO authenticated,anon;")
  ddl='SET SESSION AUTHORIZATION postgres;'
  for t in c['columns']:
   ddl+='CREATE TABLE '+t['schema']+'.'+t['relname']+'('+','.join('"'+a['name']+'" '+a['type']+(' DEFAULT '+a['default'] if a['default'] else '')+(' PRIMARY KEY' if a['name']=='id' else '') for a in t['columns'])+');'
  ddl+="CREATE TABLE private.pilot_document_audit(document_id uuid,actor uuid,action text,revision bigint,details jsonb);CREATE TABLE public.suppliers(id uuid PRIMARY KEY,name text);CREATE TABLE public.profiles(id uuid PRIMARY KEY,prenom text,nom text);CREATE TABLE storage.objects(bucket_id text,name text);CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;CREATE FUNCTION private.is_active_user() RETURNS boolean LANGUAGE sql AS $$SELECT auth.uid() IS NOT NULL$$;CREATE FUNCTION private.can_read_catalog_department(text) RETURNS boolean LANGUAGE sql AS $$SELECT $1='cuisine' AND current_setting('fixture.allowed',true)='yes'$$;CREATE FUNCTION private.has_permission(text,text) RETURNS boolean LANGUAGE sql AS $$SELECT private.can_read_catalog_department($2)$$;CREATE FUNCTION private.pilot_document_access(uuid,boolean DEFAULT false) RETURNS boolean LANGUAGE sql AS $$SELECT EXISTS(SELECT FROM public.pilot_trade_documents WHERE id=$1 AND author_id=auth.uid())$$;"
  ddl+=c['functions']['review']+';'+c['functions']['missing']+';'+c['control']+';REVOKE ALL ON FUNCTION public.pilot_receipt_controls(text,uuid,jsonb) FROM PUBLIC;GRANT EXECUTE ON FUNCTION public.pilot_receipt_controls(text,uuid,jsonb) TO authenticated;'
  sql(ddl);stage='GARDE_ORIGINAL';actor=str(uuid.uuid4());did=str(uuid.uuid4());fid=str(uuid.uuid4());request=str(uuid.uuid4())
  line=dict(department='cuisine',type='product',source_line_id=str(uuid.uuid4()),description='Produit fictif frais',supplier_reference='REF-FICTIVE',quantity='2',unit='kg',packaging_intact='no',observations='Emballage fictif abîmé',temperature_relevant=True,temperature='0',quantity_diff=False,received_quantity='2',received_unit='kg',quantity_confirmed_same=True,conformity='no',incident_kind='')
  fields=['description','supplier_reference','quantity','unit','packaging_intact','quantity_diff','received_quantity','received_unit','temperature_relevant','temperature','observations','incident_kind'];line['physical_reviewed']=True;line['physical_snapshot']={k:str(line[k]).lower() if isinstance(line[k],bool) else str(line[k]) for k in fields}
  reading=dict(number='BON-FICTIF',supplier_candidate='Fournisseur hors catalogue fictif',lines=[line]);control=dict(workflow_version='guided1',number='BON-FICTIF',supplier_id='',received_at='2026-12-04T10:00:00Z',lines=[line])
  sql('INSERT INTO public.pilot_trade_documents(id,departments,author_id,kind,receipt_state,reading,receipt_draft) VALUES('+q(did)+",ARRAY['cuisine'],"+q(actor)+",'delivery','draft',"+q(json.dumps(reading))+'::jsonb,'+q(json.dumps(control))+"::jsonb);INSERT INTO public.pilot_document_files(id,document_id,path,sha256,bytes,mime,name,purpose) VALUES("+q(fid)+','+q(did)+','+q(did+'/'+fid)+",repeat('a',64),1,'image/png','original-fictif.png','original');INSERT INTO storage.objects VALUES('pilot-receipts-private',"+q(did+'/'+fid)+');')
  def call(request_id=request,who=actor,role='authenticated',allowed='yes',version=1):return json.loads(sql('BEGIN;SET LOCAL ROLE '+role+';SET LOCAL fixture.allowed='+q(allowed)+';SET LOCAL request.jwt.claim.sub='+q(who)+';SELECT public.pilot_receipt_controls(\'prepare\','+q(request_id)+'::uuid,'+q(json.dumps(dict(department='cuisine',id=did,version=version)))+'::jsonb);COMMIT;').splitlines()[0])
  refused('ancien_garde_exige_catalogue',call,'23514');stage='MIGRATION_CIBLEE';migration=(ROOT/'supabase/pilot/receipt-finish-without-catalogue.sql').read_text();sql('BEGIN;SET LOCAL ROLE postgres;'+migration+'COMMIT;');check('proprietaire_non_superutilisateur',sql("SELECT NOT rolsuper FROM pg_roles WHERE rolname='postgres'")=='t');sql('BEGIN;SET LOCAL ROLE postgres;'+migration+'COMMIT;');check('migration_rejouee_sans_modification');stage='CONTROLE_SANS_CATALOGUE';out=call();check('prepare_accepte_sans_catalogue',out['snapshot']['supplier_name']==reading['supplier_candidate']);check('anomalie_et_zero_preserves',out['snapshot']['control']['lines'][0]['temperature']=='0' and out['snapshot']['control']['lines'][0]['conformity']=='no');check('meme_identifiant_meme_controle',call()['id']==out['id']);check('catalogue_reste_vide',sql('SELECT count(*) FROM public.suppliers')=='0');refused('permission_refusee',lambda:call(str(uuid.uuid4()),allowed='no'),'42501');refused('anonyme_refuse',lambda:call(str(uuid.uuid4()),role='anon'),'42501');refused('autre_operateur_refuse',lambda:call(str(uuid.uuid4()),who=str(uuid.uuid4())),'42501');refused('version_concurrente_refusee',lambda:call(str(uuid.uuid4()),version=2),'40001')
  sql('DELETE FROM public.pilot_receipt_control_versions;UPDATE public.pilot_trade_documents SET receipt_state=\'draft\',reading=jsonb_set(reading,\'{supplier_candidate}\',\'""\');');refused('fournisseur_inconnu_refuse',lambda:call(str(uuid.uuid4())),'23514');sql('UPDATE public.pilot_trade_documents SET reading=jsonb_set(reading,\'{supplier_candidate}\',\'"Fournisseur fictif"\'),receipt_draft=jsonb_set(receipt_draft,\'{lines,0,observations}\',\'""\');');refused('anomalie_sans_remarque_refusee',lambda:call(str(uuid.uuid4())),'23514')
  result=dict(resultat='PASS',tests=len(checks),controles=checks,postgresql=sql('SHOW server_version').split()[0],auth='SIMULEE',base_pilote=False)
 except Exception as e:result=dict(resultat='ECHEC',etape=stage,type=type(e).__name__,sqlstate=getattr(e,'sqlstate',None),instruction=str(e),diagnostic_fictif=getattr(e,'safe',None))
 finally:
  if started:
   try:cmd(['pg_ctl','-D',str(data),'-m','fast','-w','stop']);started=False
   except Exception:clean='ARRET_NON_CONFIRME_REPERTOIRE_CONSERVE'
  if not started:shutil.rmtree(root);clean='CLUSTER_ARRETE_REPERTOIRE_SUPPRIME'
  result['nettoyage']=clean;print(json.dumps(result,ensure_ascii=False))
 if result.get('resultat')!='PASS':raise SystemExit(1)
if __name__=='__main__':main()
