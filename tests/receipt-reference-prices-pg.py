"""Targeted new receipt/PDF lifecycle. Real PG17; Auth and Storage service contract simulated."""
import concurrent.futures,importlib.util,json,pathlib,uuid,hashlib,contextlib,os,tempfile,shutil,subprocess,re
ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('base',ROOT/'tests/product-inventory-pg17.py');base=importlib.util.module_from_spec(spec);spec.loader.exec_module(base)
@contextlib.contextmanager
def cluster():
    bindir=pathlib.Path(os.environ.get('STOPFLOW_TEST_PG_BIN','/opt/homebrew/opt/postgresql@17/bin'))
    base=pathlib.Path(tempfile.mkdtemp(prefix='sf-ops-',dir='/private/tmp' if pathlib.Path('/private/tmp').exists() else '/tmp'))
    sock=base/'s';sock.mkdir(mode=0o700);data=base/'data';started=False;report={}
    assert len(os.fsencode(str(sock/' .s.PGSQL.55489').replace('/ ','/')))<104
    def command(args,source='CLUSTER'):
        p=subprocess.run(args,input=None,text=True,capture_output=True,timeout=45)
        if p.returncode:raise RuntimeError(source+':'+str(p.returncode)+':'+re.sub(r'[^a-zA-Z0-9_ ]',' ',p.stderr[-300:]))
        return p.stdout
    def sql(source,role='fixture_admin',label='ASSERTION'):
        p=subprocess.run([str(bindir/'psql'),'-X','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose','-h',str(sock),'-p','55489','-U',role,'-d','postgres','-At'],input=source,text=True,capture_output=True,timeout=40,env={k:v for k,v in os.environ.items() if not k.startswith('PG')})
        if p.returncode:
            state=re.search(r'(?:ERROR|FATAL):\s+([A-Z0-9]{5}):',p.stderr);err=RuntimeError(label);err.sqlstate=state.group(1) if state else None;err.safe=re.sub(r'\b[0-9a-f]{8}-[0-9a-f-]{27,}\b','UUID',p.stderr[-900:]);raise err
        return p.stdout.strip()
    try:
        command([str(bindir/'initdb'),'-D',str(data),'-U','fixture_admin','-A','trust','--no-locale','--encoding=UTF8'],'INITDB')
        command([str(bindir/'pg_ctl'),'-D',str(data),'-l',str(base/'pg.log'),'-o',f"-k {sock} -p 55489 -c listen_addresses=''",'-w','start'],'START');started=True
        sql("CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;CREATE SCHEMA auth;CREATE SCHEMA private;CREATE TABLE auth.users(id uuid PRIMARY KEY);CREATE TABLE public.profiles(id uuid PRIMARY KEY,actif boolean NOT NULL);CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;GRANT USAGE ON SCHEMA auth,private TO authenticated,anon;")
        yield sql
    finally:
        if started:
            p=subprocess.run([str(bindir/'pg_ctl'),'-D',str(data),'-m','fast','-w','stop'],capture_output=True,text=True,timeout=35)
            stopped=p.returncode==0
        else:stopped=True
        if stopped:shutil.rmtree(base);report['nettoyage']='CLUSTER_ARRETE_REPERTOIRE_SUPPRIME'
        else:report['nettoyage']='ARRET_NON_CONFIRME_REPERTOIRE_CONSERVE'
        print(json.dumps(report),flush=True)

base.h.cluster=cluster
def main():
 checks=[];stage='SETUP';uid=lambda:str(uuid.uuid4());q=lambda x:"'"+str(x).replace("'","''")+"'"
 def check(n,b=True):
  if not b:raise AssertionError(n)
  checks.append(n)
 try:
  with base.h.cluster() as sql:
   base.fixture(sql)
   for p in json.loads((ROOT/'tests/fixtures/receipt-existing-policies.json').read_text()):
    src='CREATE POLICY '+p['policyname']+' ON public.'+p['tablename']+' AS '+p['permissive']+' FOR '+p['cmd']+' TO '+','.join(p['roles'])
    if p['qual']:src+=' USING ('+p['qual']+')'
    if p['with_check']:src+=' WITH CHECK ('+p['with_check']+')'
    sql(src)
   sql("CREATE SCHEMA storage;GRANT USAGE,CREATE ON SCHEMA storage TO postgres;GRANT USAGE ON SCHEMA storage TO authenticated;CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);ALTER TABLE storage.buckets OWNER TO postgres;CREATE TABLE storage.objects(bucket_id text,name text);ALTER TABLE storage.objects OWNER TO postgres;ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;GRANT SELECT,INSERT ON storage.objects TO authenticated;")
   for f in ['receipts-supplier-scopes.sql','receipts-documents.sql','receipts-supplier-edit-scope.sql']:sql('SET SESSION AUTHORIZATION postgres;'+(ROOT/'supabase/pilot'/f).read_text(),label=f)
   owner,staff,salle,outsider=[uid() for _ in range(4)]
   for u in [owner,staff,salle,outsider]:sql(f"INSERT INTO auth.users VALUES('{u}','{u}@example.invalid');INSERT INTO profiles(id,email,prenom,nom,role,actif) VALUES('{u}','{u}@example.invalid','Opérateur','Fictif','employe',true)")
   for u,deps,keys in [(owner,['cuisine','salle'],['inventory.use','articles.manage','suppliers.manage','orders.manage','history.view']),(staff,['cuisine'],['inventory.use']),(salle,['salle'],['inventory.use'])]:
    for d in deps:
     for k in keys:sql(f"INSERT INTO profile_permissions(profile_id,permission_key,scope) VALUES('{u}','{k}','{d}')")
   def call(action,p,request=None,who=staff,dep='cuisine',api='pilot_receipt_controls',role='authenticated'):
    src='BEGIN;SET LOCAL ROLE '+role+';SET LOCAL request.jwt.claim.sub='+q(who)+';SELECT public.'+api+'('+q(action)+','+q(request or uid())+'::uuid,'+q(json.dumps({'department':dep,**p}))+'::jsonb);COMMIT;'
    out=sql(src,label=api+'_'+action).splitlines();return json.loads(next(x for x in out if x.startswith(('{','['))))
   def denied(n,fn,state):
    try:fn()
    except Exception as e:check(n,getattr(e,'sqlstate',None)==state)
    else:raise AssertionError(n+'_ACCEPTED')
   supplier=call('supplier',dict(id=uid(),name='Fournisseur synthétique',order_email='',departments=['cuisine','salle']),who=owner,api='pilot_operations')['id']
   for name in ['receipt-control-pdf.sql','receipt-shared-reading.sql','receipt-catalogue-legacy-guard.sql','receipt-delivery-checks.sql','receipt-cordier-workflow.sql','receipt-30-lines.sql','receipt-guided-control.sql','receipt-memory-missing.sql','receipt-reference-prices.sql']:sql('SET SESSION AUTHORIZATION postgres;'+(ROOT/'supabase/pilot'/name).read_text(),label=name)
   def read(a,p,req=None,who=owner,dep='cuisine'):return call(a,p,req,who=who,dep=dep,api='pilot_document_reading')
   def document():
    p=dict(id=uid(),file_id=uid(),sha256=hashlib.sha256(uid().encode()).hexdigest(),bytes=20,mime='image/png',name='bon-fictif.png',kind='delivery');r=call('capture',p,who=owner);sql("INSERT INTO storage.objects VALUES('pilot-receipts-private',"+q(r['file']['path'])+")");return r['document_id']
   def product(name,ref):
    p=call('product',dict(id=uid(),name=name,category='Fictif',unit='kg',target='0'),who=owner,api='pilot_operations')
    o=call('offer',dict(id=uid(),product_id=p['id'],supplier_id=supplier,supplier_reference=ref,pack_quantity='1',pack_unit='kg',pack_price='1.20',price_basis='HT'),who=owner,api='pilot_operations')
    return p['id'],o['id']
   def line(n,**kw):return dict(department='cuisine',type='product',source_line_id=uid(),supplier_reference='F'+str(n),description='Produit fictif '+str(n),quantity='2.5',unit='kg',unit_price='3.20',line_total='8.00',basis='HT',currency='EUR',received_quantity='',received_unit='',temperature='',temperature_relevant=False,conformity='',packaging_intact='',confirm_catalogue=False,confirm_price=False,create_product=False,product_id='',**kw)
   def reading(ls,number):return dict(kind='delivery',supplier_id=supplier,number=number,date='2026-11-23',received_at='2026-11-23T10:00:00Z',lines=ls,pages=[],orientations={},missing_lines=[dict(supplier_reference='MANQUE',description='Article absent fictif',quantity='1',unit='kg',source_section='missing')],reading_result={'status':'success','recognized':len(ls)})
   stage='MEMOIRE';did=document();ls=[line(1),line(2)];ls[0].update(unit_price='4.5',quantity='6',line_total='27',pack_unit='l',unit='l',pack_quantity='1',price_derivation={'kind':'calculated','net':27,'quantity':6,'unit':'l'});data=reading(ls,'MEMOIRE');d=read('save',dict(id=did,version=1,reading=data));d=read('start',dict(id=did,version=d['revision']))
   ls[0].update(confirm_catalogue=True,create_product=True)
   d=read('save',dict(id=did,version=d['revision'],reading=data));req=uid();r=read('catalogue',dict(id=did,version=d['revision'],human_verified=True,selected_line_ids=[ls[0]['source_line_id']]),req);check('article_seul_sans_prix',r['lines_memorized']==1 and r['prices_recorded']==0)
   ls[0]['confirm_price']=True;ls[1].update(quantity='0',confirm_catalogue=True,confirm_price=True,create_product=True);d=read('save',dict(id=did,version=d['revision'],reading=data));denied('prix_quantite_zero_refuse',lambda:read('catalogue',dict(id=did,version=d['revision'],human_verified=True,selected_line_ids=[ls[1]['source_line_id']])),'23514');ls[1].update(quantity='2.5',confirm_catalogue=False,confirm_price=False,create_product=False);d=read('save',dict(id=did,version=d['revision'],reading=data));payload=dict(id=did,version=d['revision'],human_verified=True,selected_line_ids=[ls[0]['source_line_id']]);req=uid()
   with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:results=list(pool.map(lambda _:read('catalogue',payload,req),range(2)))
   check('prix_apres_article_et_double_appui',results[0]==results[1] and results[0]['prices_recorded']==1)
   check('un_seul_historique',sql("SELECT count(*) FROM public.pilot_price_history WHERE document_id="+q(did))=='1')
   ls[0]['source_line_id']=uid();ls[0]['description']='Désignation corrigée par le rescan';ls[0]['create_product']=False;ls[0]['product_id']='';d=read('save',dict(id=did,version=d['revision'],reading=data));r=read('catalogue',dict(id=did,version=d['revision'],human_verified=True,selected_line_ids=[ls[0]['source_line_id']]));check('rescan_meme_reference_aucun_deuxieme_prix',r['prices_recorded']==0)
   check('historique_unique_apres_rescan',sql("SELECT count(*) FROM public.pilot_price_history WHERE document_id="+q(did))=='1')
   ls[0]['temperature']='3,5';d=read('save',dict(id=did,version=d['revision'],reading=data));r=read('catalogue',dict(id=did,version=d['revision'],human_verified=True,selected_line_ids=[ls[0]['source_line_id']]));check('mesure_ne_duplique_pas_prix',r['prices_recorded']==0)
   vendor2=uid();call('supplier',dict(id=vendor2,version=None,name='Deuxième fournisseur fictif',order_email='',departments=['cuisine']),who=owner,api='pilot_operations')
   did2=document();second=line(77);second.update(description=ls[0]['description'],supplier_reference='AUTRE-REFERENCE',unit='l',pack_unit='l',pack_quantity='1',confirm_catalogue=True,confirm_price=True,create_product=True);other=reading([second],'AUTRE-FOURNISSEUR');other['supplier_id']=vendor2;fresh=read('save',dict(id=did2,version=1,reading=other));r2=read('catalogue',dict(id=did2,version=fresh['revision'],human_verified=True));check('fournisseur_distinct_meme_nom_nouvel_article',r2['lines_memorized']==1 and r2['prices_recorded']==1)
   check('references_fournisseurs_sans_fusion_nom',sql("SELECT count(DISTINCT product_id) FROM public.pilot_product_offers WHERE supplier_id IN ("+q(supplier)+','+q(vendor2)+')')=='2')
   denied('employe_sans_articles_manage',lambda:read('catalogue',dict(id=did,version=d['revision'],human_verified=True),who=staff),'42501')
  print(json.dumps(dict(resultat='PASS',tests=len(checks),checks=checks,postgresql=subprocess.check_output([str(pathlib.Path(os.environ.get('STOPFLOW_TEST_PG_BIN','/opt/homebrew/opt/postgresql@17/bin'))/'postgres'),'--version'],text=True).strip(),auth='SIMULEE',stockage='CONTRAT_SIMULE',supabase_reel=False,nettoyage='ARRET_CONFIRME_REPERTOIRES_SUPPRIMES')))
 except Exception as e:
  print(json.dumps(dict(resultat='ECHEC',etape=stage,sqlstate=getattr(e,'sqlstate',None),type=type(e).__name__,motif=str(e)[:250],diagnostic_fixture=getattr(e,'safe',None))));raise
if __name__=='__main__':main()
