#!/usr/bin/env python3
"""Disposable PostgreSQL, actual migrations; Auth identity/permissions are synthetic."""
import os,json,tempfile,subprocess,pathlib,shutil,concurrent.futures
ROOT=pathlib.Path(__file__).resolve().parents[1]
BIN=pathlib.Path(os.environ.get('STOPFLOW_TEST_PG_BINDIR','/usr/lib/postgresql/18/bin'))
base=pathlib.Path(tempfile.mkdtemp(prefix='sf-menu-'));sock=base/'s';sock.mkdir(mode=0o700);data=base/'data';started=False;checks=0
A='11111111-1111-4111-8111-111111111111';B='22222222-2222-4222-8222-222222222222';TOKEN='a'*64

def command(args,stdin=None):
 p=subprocess.run([str(x) for x in args],input=stdin,text=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=40)
 if p.returncode:raise RuntimeError('ISOLATED_SQL: '+p.stderr[-1800:])
 return p.stdout.strip()
def sql(q):return command([BIN/'psql','-X','-v','ON_ERROR_STOP=1','-At','-U','postgres','-h',sock,'-p','55493','postgres'],q)
def rpc(action,kind='weekly_lunch',start='2026-11-30',payload=None,request=None,actor=A):
 p={'kind':kind,'start':start,**(payload or {})};return json.loads(sql("set request.jwt.claim.sub='%s';select public.pilot_kitchen_menus('%s',%s,'%s');"%(actor,action,"'"+request+"'" if request else 'null',json.dumps(p).replace("'","''"))).splitlines()[-1])
def expect_error(q,code,actor=A):
 global checks
 out=sql("set request.jwt.claim.sub='%s';"%actor+"do $t$ begin begin "+q+";raise exception 'EXPECTED_REFUSAL_MISSING';exception when sqlstate '"+code+"' then null;end;end $t$;");checks+=1
try:
 command([BIN/'initdb','-D',data,'-A','trust','-U','postgres','--no-locale','--encoding=UTF8'])
 command([BIN/'pg_ctl','-D',data,'-l',base/'postgres.log','-o',"-k %s -p 55493 -c listen_addresses=''"%sock,'-w','start']);started=True
 sql("""create role anon;create role authenticated;create schema auth;create schema private;create schema extensions;create extension pgcrypto with schema extensions;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table public.profiles(id uuid primary key,prenom text,nom text,actif bool);
 create table public.profile_permissions(profile_id uuid,permission_key text,scope text);
 create function private.is_active_user() returns bool language sql stable as $$select exists(select from public.profiles where id=auth.uid() and actif)$$;
 create function private.has_permission(k text,d text) returns bool language sql stable as $$select exists(select from public.profile_permissions where profile_id=auth.uid() and permission_key=k and scope=d)$$;
 create function private.can_manage_department_content(d text,k text) returns bool language sql stable as $$select d='cuisine' and private.has_permission(case k when 'weekly_lunch' then 'lunchs.manage' else 'monthly_suggestions.manage' end,d)$$;
 create function private.can_read_department_content(d text,k text,a bool) returns bool language sql stable as $$select private.can_manage_department_content(d,k) or (a and private.has_permission(case k when 'weekly_lunch' then 'lunchs.view' else 'monthly_suggestions.view' end,d))$$;
 create table public.department_content(id uuid primary key default gen_random_uuid(),department text not null,content_type text not null,title text not null,content text default '',period_start date,period_end date,active bool default true,created_by uuid,created_by_name text,created_at timestamptz default now(),updated_at timestamptz default now(),review_status text default 'pending');
 create table private.pilot_ai_budget(id bool primary key,server_token_hash bytea);
 insert into private.pilot_ai_budget values(true,extensions.digest(repeat('a',64),'sha256'));
 insert into public.profiles values('%s','Cuisine','Fictif',true),('%s','Lecture','Fictif',true);
 insert into public.profile_permissions values('%s','lunchs.manage','cuisine'),('%s','monthly_suggestions.manage','cuisine'),('%s','lunchs.view','cuisine');
 """%(A,B,A,A,B))
 sql((ROOT/'supabase/pilot/kitchen-period-menus.sql').read_text());sql((ROOT/'supabase/pilot/kitchen-menu-ai.sql').read_text());checks+=1
 row=rpc('save',payload={'id':'33333333-3333-4333-8333-333333333333','version':None,'content':'Entrées : Soupe'},request='44444444-4444-4444-8444-444444444444');assert row['content']=='Entrées : Soupe';checks+=1
 replay=rpc('save',payload={'id':row['id'],'version':None,'content':'Entrées : Soupe'},request='44444444-4444-4444-8444-444444444444');assert replay==row;checks+=1
 assert len(rpc('read',actor=B))==1;checks+=1
 sql("set request.jwt.claim.sub='%s'"%B);expect_error("perform public.pilot_kitchen_menus('save',gen_random_uuid(),'{\"kind\":\"weekly_lunch\",\"start\":\"2026-11-30\",\"id\":\"33333333-3333-4333-8333-333333333333\"}')",'42501',B)
 sql("set request.jwt.claim.sub='%s'"%A)
 row2=rpc('save',payload={'id':row['id'],'version':row['_version'],'content':'Entrées : Soupe\nPlat 1 : Poisson'},request='55555555-5555-4555-8555-555555555555');assert row2['id']==row['id'];checks+=1
 expect_error("perform public.pilot_kitchen_menus('save',gen_random_uuid(),'%s')"%json.dumps({'kind':'weekly_lunch','start':'2026-11-30','id':row['id'],'version':row['_version'],'content':'Périmé'}),'40001')
 nextrow=rpc('save',start='2026-12-07',payload={'id':'66666666-6666-4666-8666-666666666666','version':None,'content':'Texte ancien inchangé'},request='77777777-7777-4777-8777-777777777777');checks+=1
 rpc('erase',payload={'id':row2['id'],'version':row2['_version']},request='88888888-8888-4888-8888-888888888888');assert not rpc('read');assert rpc('read',start='2026-12-07')[0]['content']=='Texte ancien inchangé';checks+=1
 assert sql("select has_function_privilege('anon','public.pilot_kitchen_menus(text,uuid,jsonb)','execute')")=='f';checks+=1
 # Two independent SQL clients, same period: exactly one create.
 import uuid
 def create_once(i):
  try:return rpc('save',start='2027-01-04',payload={'id':str(uuid.uuid4()),'version':None,'content':'Concurrent '+str(i)},request=str(uuid.uuid4()))
  except RuntimeError as e:assert 'MENU_CHANGED_RELOAD' in str(e);return None
 with concurrent.futures.ThreadPoolExecutor(2) as pool:r=list(pool.map(create_once,[1,2]))
 assert sum(x is not None for x in r)==1 and len(rpc('read',start='2027-01-04'))==1;checks+=1
 sql("set request.jwt.claim.sub='%s'"%A)
 payload=json.dumps({'kind':'weekly_lunch','fields':[{'key':'entries:0','text':'Soupe'}]})
 def ai(action,request,p=payload):return json.loads(sql("set request.jwt.claim.sub='%s';select public.pilot_menu_ai('%s','%s','%s','%s')"%(A,action,request,p,TOKEN)).splitlines()[-1])
 request=str(uuid.uuid4());assert ai('reserve',request)['claimed'];assert not ai('reserve',request)['claimed'];checks+=1
 expect_error("perform public.pilot_menu_ai('reserve',gen_random_uuid(),'%s','wrong')"%payload,'42501')
 p=json.dumps({'kind':'weekly_lunch','fields':[{'key':'entries:0','text':'Soupe'}],'result':[{'key':'entries:0','proposed':'Soupe'}],'usage':{'input_tokens':100,'output_tokens':20}})
 ai('complete',request,p);assert ai('reserve',request)['state']=='completed';checks+=1
 for i in range(19):ai('reserve',str(uuid.uuid4()))
 expect_error("perform public.pilot_menu_ai('reserve',gen_random_uuid(),'%s','%s')"%(payload,TOKEN),'54000')
 print(json.dumps({'resultat':'PASS','groupes':checks,'moteur':sql('show server_version'),'auth':'SIMULEE','pilote_modifie':False}))
finally:
 if started:
  command([BIN/'pg_ctl','-D',data,'-m','fast','-w','stop']);started=False
 if not started:shutil.rmtree(base);print(json.dumps({'nettoyage':'CLUSTER_ARRETE_REPERTOIRE_SUPPRIME'}))
