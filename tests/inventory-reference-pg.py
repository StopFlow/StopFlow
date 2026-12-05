"""Additive reference inventory qualification; real disposable PostgreSQL, simulated Auth/permissions.
Never connects to StopFlow. The fixture contains table/constraint/function definitions only.
"""
import os,pathlib,json,tempfile,subprocess,shutil,re,uuid,concurrent.futures,contextlib
ROOT=pathlib.Path(__file__).resolve().parents[1]
U=lambda:str(uuid.uuid4())
Q=lambda v:"'"+str(v).replace("'","''")+"'"
def fixture():
 x=json.loads((ROOT/'tests/fixtures/inventory-reference-core.json').read_text());out=["CREATE ROLE postgres LOGIN NOSUPERUSER;CREATE ROLE authenticated;CREATE ROLE anon;CREATE ROLE service_role;CREATE SCHEMA auth AUTHORIZATION postgres;CREATE SCHEMA private AUTHORIZATION postgres;ALTER SCHEMA public OWNER TO postgres;GRANT USAGE ON SCHEMA public,auth,private TO authenticated,anon;SET ROLE postgres;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text);CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated,anon;"]
 for e in x['enums']:out.append('CREATE TYPE public.'+e['name']+' AS ENUM('+','.join(map(Q,e['values']))+');')
 for t in x['schema']:
  cols=[]
  for c in t['columns']:
   v='"'+c['name']+'" '+c['type']
   if c['identity']:v+=' GENERATED '+('ALWAYS' if c['identity']=='a' else 'BY DEFAULT')+' AS IDENTITY'
   elif c['default']:v+=' DEFAULT '+c['default']
   if c['notnull']:v+=' NOT NULL'
   cols.append(v)
  out.append('CREATE TABLE '+t['schema']+'.'+t['name']+'('+','.join(cols)+');')
 names={t['name'] for t in x['schema']}|{'users'}
 for foreign in [False,True]:
  for t in x['schema']:
   for c in t['constraints']:
    if (c['type']=='f')!=foreign:continue
    if c['type']=='f' and c['target'] not in names:continue # External modules are not exercised by these fixtures.
    out.append('ALTER TABLE '+t['schema']+'.'+t['name']+' ADD CONSTRAINT '+c['name']+' '+c['definition']+';')
 out.extend(["CREATE FUNCTION private.is_active_user() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT EXISTS(SELECT FROM public.profiles WHERE id=auth.uid() AND actif)$$;CREATE FUNCTION private.has_permission(k text,d text) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT private.is_active_user() AND EXISTS(SELECT FROM public.profile_permissions WHERE profile_id=auth.uid() AND permission_key=k AND scope=d)$$;CREATE FUNCTION private.can_access_order(oid uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT EXISTS(SELECT FROM public.orders WHERE id=oid AND (private.has_permission('orders.manage',department) OR private.has_permission('history.view',department) OR (author_id=auth.uid() AND private.has_permission('inventory.use',department))))$$;"])
 for f in x['functions']:out.append(f['definition']+';')
 for t in x['triggers']:out.append(t['definition']+';')
 return '\n'.join(out)
@contextlib.contextmanager
def cluster():
 b=pathlib.Path(os.environ.get('STOPFLOW_TEST_PG_BIN','/opt/homebrew/opt/postgresql@17/bin'));tmp=pathlib.Path(tempfile.mkdtemp(prefix='sf-inv-',dir='/tmp'));sock=tmp/'s';sock.mkdir(mode=0o700);data=tmp/'data';started=False
 assert len(os.fsencode(str(sock/'.s.PGSQL.55492')))<104
 env={k:v for k,v in os.environ.items() if not k.startswith('PG')}
 def sql(source,label='ASSERTION',role='fixture_admin'):
  p=subprocess.run([str(b/'psql'),'-X','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose','-h',str(sock),'-p','55492','-U',role,'-d','postgres','-At'],input=source,text=True,capture_output=True,env=env,timeout=40)
  if p.returncode:
   state=re.search(r'(?:ERROR|FATAL):\s+([A-Z0-9]{5}):\s*([^\n]*)',p.stderr);line=re.search(r'LINE (\d+):',p.stderr);e=RuntimeError(label);e.diagnostic={'instruction':label,'sqlstate':state.group(1) if state else None,'message':state.group(2)[:180] if state else 'COMMANDE_REFUSEE','line':int(line.group(1)) if line else None,'context':re.findall(r'(?:CONTEXT|QUERY):[^\n]*',p.stderr)[-3:]};raise e
  return p.stdout.strip()
 def cmd(args):
  p=subprocess.run(args,text=True,capture_output=True,env=env,timeout=45)
  if p.returncode:raise RuntimeError('CLUSTER_'+str(p.returncode)+'_'+p.stderr[-200:])
 try:
  cmd([str(b/'initdb'),'-D',str(data),'-U','fixture_admin','-A','trust','--no-locale','--encoding=UTF8']);cmd([str(b/'pg_ctl'),'-D',str(data),'-l',str(tmp/'pg.log'),'-o',f"-k {sock} -p 55492 -c listen_addresses=''",'-w','start']);started=True
  yield sql
 finally:
  stopped=not started or subprocess.run([str(b/'pg_ctl'),'-D',str(data),'-m','fast','-w','stop'],capture_output=True,timeout=35).returncode==0
  if stopped:shutil.rmtree(tmp)
  print(json.dumps({'arret':'CONFIRME' if stopped else 'NON_CONFIRME','nettoyage':'REPERTOIRE_SUPPRIME' if stopped else 'CONSERVE'}),flush=True)
def main():
 checks=[]
 def check(name,value=True):
  assert value,name;checks.append(name)
 try:
  with cluster() as sql:
   sql(fixture(),'FIXTURE_EXISTING_METADATA');sql('SET ROLE postgres;'+(ROOT/'supabase/pilot/inventory-reference-workflow.sql').read_text(),'MIGRATION_ADDITIVE_NON_SUPERUSER')
   owner,staff,outsider=U(),U(),U();sup1,sup2=U(),U();p1,p2,off1,off2=U(),U(),U(),U();doc1,doc2=U(),U()
   for u in [owner,staff,outsider]:sql(f"INSERT INTO auth.users VALUES({Q(u)},'{u}@example.invalid');INSERT INTO profiles(id,email,prenom,nom) VALUES({Q(u)},'{u}@example.invalid','Profil','Fictif');")
   for u,ds,ps in [(owner,['cuisine','salle'],['inventory.use','articles.manage','orders.manage','history.view','suppliers.manage']),(staff,['cuisine'],['inventory.use']),(outsider,['salle'],['inventory.use'])]:
    for d in ds:
     for p in ps:sql(f'INSERT INTO profile_permissions(profile_id,permission_key,scope) VALUES({Q(u)},{Q(p)},{Q(d)})')
   for sid,name in [(sup1,'Fournisseur A'),(sup2,'Fournisseur B')]:sql(f"INSERT INTO suppliers(id,code,name,department) VALUES({Q(sid)},{Q(sid)},{Q(name)},'cuisine');INSERT INTO pilot_supplier_departments VALUES({Q(sid)},'cuisine');")
   for pid,oid,sid,doc,price in [(p1,off1,sup1,doc1,5.75),(p2,off2,sup2,doc2,6)]:
    sql(f"INSERT INTO pilot_products(id,department,name,unit,target) VALUES({Q(pid)},'cuisine','Gouda fictif','kg',0);INSERT INTO pilot_product_offers(id,product_id,supplier_id,supplier_reference,pack_quantity,pack_unit,pack_price,price_basis,price_date) VALUES({Q(oid)},{Q(pid)},{Q(sid)},'000A',2.5,'kg',{price},'HT','2026-12-01');INSERT INTO pilot_trade_documents(id,departments,author_id,kind,receipt_state) VALUES({Q(doc)},ARRAY['cuisine'],{Q(owner)},'delivery','complete');INSERT INTO pilot_price_history(offer_id,document_id,line_number,price_date,pack_quantity,pack_unit,pack_price,basis,quantity,discount) VALUES({Q(oid)},{Q(doc)},1,'2026-12-01',2.5,'kg',{price},'HT',1,0);")
   def call(action,p={},who=staff,dep='cuisine',request=None):
    source=f"SET ROLE authenticated;SET request.jwt.claim.sub={Q(who)};SELECT public.pilot_inventory({Q(action)},{Q(request or U())}::uuid,{Q(json.dumps({'department':dep,**p}))}::jsonb);"
    return json.loads(sql(source,action).splitlines()[-1])
   def refused(action,p,code,**kw):
    try:call(action,p,**kw);raise AssertionError('EXPECTED_REFUSAL_'+action)
    except RuntimeError as e:assert e.diagnostic['sqlstate']==code,e.diagnostic
   check('ANONYMOUS_DENIED',sql("SELECT NOT has_function_privilege('anon','public.pilot_inventory(text,uuid,jsonb)','EXECUTE')").splitlines()[-1]=='t')
   c=call('context');check('DEPARTMENT_CONTEXT',len(c['products'])==2);ref1={'product_id':p1,'offer_id':off1};ref2={'product_id':p2,'offer_id':off2};g=call('group_save',{'id':U(),'version':None,'title':'Gouda interchangeable','unit':'kg','target':'10','items':[ref1,ref2]});check('GROUP_EXPLICIT_REFERENCE_IDENTITIES',g['members'][0]['key']!=g['members'][1]['key'] and g['members'][0]['reference']=='000A')
   li=call('list_save',{'id':U(),'version':None,'title':'Rayon froid','items':[ref1,ref2]});check('ORDERED_LIST_PERSISTED',len(li['items'])==2)
   def save(mode,stocks,items=None,**extra):return call('save',{'id':U(),'version':None,'mode':mode,'list':{'id':li['id'],'title':li['title']} if mode=='list' else None,'lines':[{**r,'stock':s,'note':'Commentaire conservé'} for r,s in zip(items or [ref1,ref2],stocks)],**extra})
   free=save('free',['2','3']);listed=save('list',['2','3']);check('SAME_RUN_TYPE_MODES',free['payload']['format']==listed['payload']['format']);q1=call('quote',{'id':free['id']});q2=call('quote',{'id':listed['id']});check('SAME_QUOTE_FREE_LIST',q1['units']==q2['units']);check('GROUP_NEED_FIVE',q1['units'][0]['need']==5);check('RECEIPT_PRICE_NOT_SOLD_PACKAGE',q1['units'][0]['options'][0]['status']=='pack_missing')
   for oid in [off1,off2]:call('pack_save',{'id':oid,'quantity':'2,5','unit':'kg'},who=owner)
   q1=call('quote',{'id':free['id']});op=q1['units'][0]['options'][0];check('PACKAGE_ROUNDUP_COMPARABLE',op['packs']==2 and op['ordered']==5 and op['comparable']);check('PRICE_575_PER_25KG',next(o for o in q1['units'][0]['options'] if o['offer_id']==off1)['unit_price']==2.3)
   incomplete=save('list',['2','']);check('BLANK_INCOMPLETE',call('quote',{'id':incomplete['id']})['units'][0]['status']=='incomplete');zero=save('list',['0','0']);check('ZERO_COUNTED',call('quote',{'id':zero['id']})['units'][0]['need']==10)
   absent=save('free',['2'],items=[ref1]);check('GROUP_MISSING_REFERENCE_INCOMPLETE',call('quote',{'id':absent['id']})['units'][0]['status']=='incomplete')
   req=U();payload={'id':U(),'version':None,'mode':'free','lines':[{**ref1,'stock':'3,5'},{**ref2,'stock':'0'}]};a=call('save',payload,request=req);b=call('save',payload,request=req);check('SAME_INTENTION_ONE_RUN',a==b and a['payload']['lines'][0]['stock']=='3,5');refused('save',{**payload,'version':0},'40001',request=req);check('INTENTION_CHANGE_DENIED');refused('save',{**payload,'version':0},'40001');check('CAS_CONFLICT')
   refused('context',{},'42501',who=outsider);refused('read',{'id':free['id']},'42501',who=outsider,dep='salle');refused('archive_product',{'id':p1,'version':1},'42501');check('DEPARTMENT_AND_CONFIGURATION_PERMISSIONS')
   choice={'key':q1['units'][0]['key'],'offer_id':off1};prepare={'id':free['id'],'version':free['revision'],'fingerprint':q1['fingerprint'],'choices':[choice]};req=U()
   with concurrent.futures.ThreadPoolExecutor(2) as pool:out=list(pool.map(lambda _:call('prepare',prepare,request=req),range(2)))
   check('CONCURRENT_SAME_INTENTION_ONE_ORDER',out[0]==out[1] and len(out[0]['order_ids'])==1 and sql('SELECT count(*) FROM orders')=='1')
   refused('prepare',prepare,'40001');check('DIFFERENT_INTENTION_CAS_NO_DOUBLE_ORDER')
   order=out[0]['order_ids'][0];updated=call('order_update',{'id':order,'version':1,'lines':[{'key':choice['key'],'packs':'3'}],'note':'Réserve chambre froide'});check('EDIT_DRAFT_ORDER',updated['revision']==2 and float(sql('SELECT quantity FROM order_lines'))==7.5)
   # Retiring preserves all source documents and counted payloads; restoring is versioned.
   archived=call('archive_product',{'id':p1,'version':1},who=owner);check('ARCHIVE_PRESERVES_HISTORY',not archived['active'] and len(call('read',{'id':free['id']})['payload']['lines'])==2 and sql('SELECT count(*) FROM pilot_price_history')=='2');call('restore_product',{'id':p1,'version':archived['version']},who=owner)
   # Catalogue-origin target=0 is not a silently configured target.
   manual=U();sql(f"INSERT INTO pilot_products(id,department,name,unit,target) VALUES({Q(manual)},'cuisine','Manuel sans fournisseur','Pièce',12)");saved=save('free',['0'],items=[{'product_id':manual}]);check('SAVE_WITHOUT_SUPPLIER',saved['payload']['lines'][0]['stock']=='0');check('UNIT_NORMALISATION',saved['payload']['lines'][0]['unit']=='piece')
   # 65 unique references, stable order, decimals and nulls.
   refs=[]
   for i in range(65):
    pid=U();sql(f"INSERT INTO pilot_products(id,department,name,unit,target) VALUES({Q(pid)},'cuisine','Article test {i}','kg',10)");refs.append({'product_id':pid})
   many=save('free',['3,5']*65,items=refs);check('SIXTY_FIVE_LINES_ORDER_DECIMALS',len(many['payload']['lines'])==65 and many['payload']['lines'][64]['name']=='Article test 64')
   q=call('quote',{'id':listed['id']});sql(f"UPDATE pilot_price_history SET pack_price=7 WHERE offer_id={Q(off1)}");refused('prepare',{'id':listed['id'],'version':listed['revision'],'fingerprint':q['fingerprint'],'choices':[choice]},'40001');check('SOURCE_PRICE_CHANGE_CONFLICT');sql(f"UPDATE pilot_price_history SET basis='TTC' WHERE offer_id={Q(off2)}");q=call('quote',{'id':listed['id']});check('HT_TTC_DISTINCT',set(o['price_basis'] for o in q['units'][0]['options'])=={'HT','TTC'})
   eight=save('free',['2','0']);qe=call('quote',{'id':eight['id']});oe=next(o for o in qe['units'][0]['options'] if o['offer_id']==off1);check('NEED8_BUY4_PACKS_10KG',oe['packs']==4 and oe['ordered']==10)
   gi=call('group_save',{'id':g['id'],'version':g['revision'],'title':g['title'],'unit':'kg','target':'11','items':[ref1,ref2]});check('GROUP_UPDATE_CAS',gi['revision']==2)
   refused('group_save',{'id':g['id'],'version':1,'title':g['title'],'unit':'kg','target':'12','items':[ref1,ref2]},'40001');check('GROUP_STALE_VERSION_DENIED')
   call('group_archive',{'id':g['id'],'version':gi['revision']});call('list_save',{'id':li['id'],'version':li['revision'],'title':'Frigo renommé','items':[ref2,ref1]});check('LIST_UPDATE_PRESERVES_ORDER',call('context')['lists'][0]['items'][0]['offer_id']==off2)
   targetrun=call('save',{'id':U(),'version':None,'mode':'free','lines':[{**ref1,'stock':'0'}],'target_changes':[{'key':g['members'][0]['key'],'target':'8','version':None}]});check('REFERENCE_TARGET_SAVED',call('quote',{'id':targetrun['id']})['units'][0]['need']==8)
   emptytarget=save('free',['0'],items=[ref2]);check('UNCONFIGURED_SOURCE_TARGET_NOT_ZERO',call('quote',{'id':emptytarget['id']})['units'][0]['status']=='target_missing')
   sql(f"UPDATE pilot_price_history SET basis=NULL WHERE offer_id={Q(off1)}");check('UNKNOWN_TAX_NOT_COMPARED',not call('quote',{'id':targetrun['id']})['units'][0]['options'][0]['comparable'])
   updated=call('order_update',{'id':order,'version':updated['revision'],'lines':[{'key':choice['key'],'packs':'0'}],'note':''});updated=call('order_update',{'id':order,'version':updated['revision'],'lines':[{'key':choice['key'],'packs':'2'}],'note':''});check('ZERO_ORDER_LINE_REEDITABLE',float(sql('SELECT quantity FROM order_lines'))==5)
   check('NO_SUPPLIER_SEND',sql("SELECT bool_and(status::text='Brouillon') FROM orders")=='t')
   print(json.dumps({'resultat':'PASS','tests':len(checks),'checks':checks,'moteur':sql('SHOW server_version'),'auth':'SIMULEE','supabase_reel':False}),flush=True)
 except Exception as e:
  print(json.dumps({'resultat':'ECHEC','type':type(e).__name__,'diagnostic':getattr(e,'diagnostic',None),'assertion':str(e)[:180]}),flush=True);raise
if __name__=='__main__':main()
