"""Per-booking invoice flags: real disposable PostgreSQL 17, fictitious Auth."""
import concurrent.futures,importlib.util,json,pathlib,threading,uuid
ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('ops',ROOT/'tests/service-operations-pg17.py');ops=importlib.util.module_from_spec(spec);spec.loader.exec_module(ops)
def main():
 checks=[];stage='CLUSTER';uid=lambda:str(uuid.uuid4());q=lambda x:"'"+str(x).replace("'","''")+"'"
 def ok(n,v):
  if not v:raise AssertionError(n)
  checks.append(n)
 try:
  with ops.cluster() as sql:
   for f in ['service-presence.sql','service-departure-information.sql','service-initial-placement.sql','service-day-controls.sql']:sql((ROOT/'supabase/pilot'/f).read_text(),label=f)
   actor,reader,other,est,foreign,room,table=[uid() for _ in range(7)]
   sql(f"INSERT INTO profiles VALUES('{actor}',true),('{reader}',true),('{other}',true);INSERT INTO reservation_establishments(id,name,booking_timezone) VALUES('{est}','FICTIF','Europe/Brussels'),('{foreign}','AUTRE','Europe/Brussels');INSERT INTO reservation_memberships(establishment_id,profile_id,can_view,can_view_bookings,can_manage_bookings) VALUES('{est}','{actor}',true,true,true),('{est}','{reader}',true,true,false),('{foreign}','{other}',true,true,true);INSERT INTO reservation_rooms(id,establishment_id,name) VALUES('{room}','{est}','Plan fictif');INSERT INTO reservation_tables(id,establishment_id,room_id,label,capacity,shape) VALUES('{table}','{est}','{room}','1',4,'round');")
   def rpc(fn,args,who=actor,role='authenticated'):
    out=sql('BEGIN;SET LOCAL ROLE '+role+';SET LOCAL request.jwt.claim.sub='+q(who)+';SELECT public.'+fn+'('+','.join(args)+');COMMIT;',label=fn)
    return json.loads(next(x for x in out.splitlines() if x.startswith(('{','['))))
   def payload(**kw):return dict(dict(id=uid(),version=None,room=room,mode='auto',name='Client fictif',phone='+32470000001',email='',start='2027-12-10T12:00',end=None,covers=2,note='Note de test conservée',departure_explicit=False),**kw)
   def save(p,request=None,who=actor,role='authenticated'):return rpc('reservations_service_confirm',[q(est),q(request or uid()),q(json.dumps(p))+'::jsonb'],who,role)
   def denied(n,fn,state):
    try:fn()
    except Exception as e:ok(n,getattr(e,'sqlstate',None)==state)
    else:raise AssertionError(n+'_ACCEPTE')
   stage='AVANT_MIGRATION';oldp=payload();oldreq=uid();old=save(oldp,oldreq);digest=sql("SELECT md5(jsonb_agg(to_jsonb(b) ORDER BY id)::text) FROM reservation_bookings b")
   stage='MIGRATION';sql(next((ROOT/'supabase/migrations').glob('*_reservations_invoice_indicators.sql')).read_text(),label=stage)
   ok('historique_integral_inchange',digest==sql("SELECT md5(jsonb_agg(to_jsonb(b)-ARRAY['invoice_payment','restomax_client_ready'] ORDER BY id)::text) FROM reservation_bookings b"))
   ok('ancien_recu_rejoue_identiquement',save(oldp,oldreq)==old)
   oldread=rpc('reservations_booking_one',[q(est),q(old['id'])]);ok('defaut_paiement_sur_place',oldread['invoice_payment'] is False and oldread['restomax_client_ready'] is False)
   stage='FACTURATION';p=payload(invoice_payment=True,restomax_client_ready=False);req=uid();red=save(p,req);ok('rouge_persiste',red['invoice_payment'] and not red['restomax_client_ready']);ok('double_appui_meme_recu',save(p,req)==red)
   greenp=dict(p,version=red['version'],mode='keep',restomax_client_ready=True);green=save(greenp);ok('vert_modification',green['invoice_payment'] and green['restomax_client_ready']);ok('relecture_reelle',rpc('reservations_booking_one',[q(est),q(green['id'])])==green)
   day=rpc('reservations_service_day',[q(est),q('2027-12-10')]);ok('agenda_transmet_indicateurs',next(b for b in day if b['id']==green['id'])['restomax_client_ready'] is True)
   legacy=dict(greenp,version=green['version'],note='Note modifiée sans toucher la facturation');legacy.pop('invoice_payment');legacy.pop('restomax_client_ready');kept=save(legacy);ok('ancien_payload_preserve_facturation',kept['invoice_payment'] and kept['restomax_client_ready']);ok('note_et_depart_inconnu_conserves',kept['note']==legacy['note'] and kept['ends_at'] is None)
   off=dict(legacy,version=kept['version'],invoice_payment=False);onsite=save(off);ok('desactivation_efface_ready',not onsite['invoice_payment'] and not onsite['restomax_client_ready'])
   for field,value in [('invoice_payment','true'),('invoice_payment',None),('restomax_client_ready',1)]:denied('type_refuse_'+field+'_'+str(value),lambda field=field,value=value:save(payload(**{field:value})),'22023')
   denied('vert_sans_facture_refuse',lambda:save(payload(invoice_payment=False,restomax_client_ready=True)),'22023')
   denied('lecture_seule_refusee',lambda:save(payload(invoice_payment=True),who=reader),'42501');denied('autre_etablissement_refuse',lambda:save(payload(invoice_payment=True),who=other),'42501');denied('anonyme_refuse',lambda:save(payload(invoice_payment=True),role='anon'),'42501')
   denied('ecriture_directe_refusee',lambda:sql("BEGIN;SET LOCAL ROLE authenticated;UPDATE reservation_bookings SET invoice_payment=true;COMMIT;"),'42501')
   denied('version_perimee_refusee',lambda:save(greenp),'40001');denied('recu_payload_different_refuse',lambda:save(dict(p,restomax_client_ready=True),req),'40001')
   stage='CONCURRENCE';barrier=threading.Barrier(2)
   def race(i):
    barrier.wait()
    try:return save(dict(p,version=onsite['version'],mode='keep',restomax_client_ready=bool(i)))
    except Exception as e:return getattr(e,'sqlstate',None)
   with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:r=list(pool.map(race,[0,1]))
   ok('concurrence_une_seule_version',sum(isinstance(x,dict) for x in r)==1 and '40001' in r)
   ok('plan_tables_et_notes_preserves',sql(f"SELECT label='1' AND capacity=4 FROM reservation_tables WHERE id='{table}'")=='t' and len(rpc('reservations_service_day',[q(est),q('2027-12-10')]))==2)
  print(json.dumps(dict(resultat='PASS',controles=len(checks),details=checks,postgresql='17_JETABLE',auth='SIMULEE',pilote=False)));return 0
 except Exception as e:
  print(json.dumps(dict(resultat='ECHEC',etape=stage,type=type(e).__name__,instruction=str(e),sqlstate=getattr(e,'sqlstate',None),diagnostic=getattr(e,'safe',None))));return 1
if __name__=='__main__':raise SystemExit(main())
