// Run with node --experimental-strip-types --test tests/pilot-team-password.mjs
// All identities, password values and service responses are generated locally.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { handle, origin } from '../supabase/functions/stopflow-team-password/handler.ts';

const actor=randomUUID(), session=randomUUID(), profileId=randomUUID();
const check={action:'check',profileId,version:3};
const reset={...check,action:'reset',revision:'12345',password:randomUUID()};
function fixture(changes={}) {
  const calls=[];
  const deps={
    authenticate:async value=>value==='test.fake.token'?{actor,session}:null,
    withAccount:async (identity,account,use)=>{
      assert.deepEqual(identity,{actor,session});
      assert.deepEqual(Object.keys(account).sort(),['profileId','version']);
      if(account.profileId!==profileId || account.version!==check.version) return {status:'denied'};
      return use({fresh:true,revision:reset.revision});
    },
    update:async (id,password)=>{calls.push({id,password});return {status:'updated'};},
    ...changes
  };
  async function send(input,headers={},method='POST') {
    const req=new Request('https://api.example.invalid/reset',{
      method,headers:{origin,authorization:'Bearer test.fake.token','content-type':'application/json',...headers},
      body:method!=='POST'?undefined:typeof input==='string'?input:JSON.stringify(input),
    });
    const res=await handle(req,deps);
    const raw=await res.text();
    assert.ok(!raw.includes(reset.password));
    return {code:res.status,payload:raw?JSON.parse(raw):null,headers:res.headers};
  }
  return {calls,send};
}

test('Preflight limité au pilote et méthode POST obligatoire',async()=>{
  const {send,calls}=fixture();
  const pre=await send(null,{},'OPTIONS');
  assert.equal(pre.code,204);
  assert.equal(pre.headers.get('access-control-allow-origin'),origin);
  assert.equal((await send(null,{},'GET')).code,405);
  const external=await send(reset,{origin:'https://stopflow.example.invalid'});
  assert.equal(external.code,403);
  assert.equal(external.headers.get('access-control-allow-origin'),null);
  assert.equal(calls.length,0);
});
test('Identité obligatoire, aucun changement de son propre mot de passe',async()=>{
  const {send,calls}=fixture();
  for(const authorization of ['','Bearer invalid','Bearer other.fake.token']) {
    assert.equal((await send(reset,{authorization})).code,403);
  }
  assert.equal((await send({...reset,profileId:actor})).code,403);
  assert.equal((await send({...reset,profileId:randomUUID()})).code,403);
  assert.equal((await send({...reset,version:2})).code,403);
  assert.equal(calls.length,0);
});
test('Corps strict, aucune élévation de rôle, longueur en caractères et en octets',async()=>{
  const {send,calls}=fixture();
  const cases=['{',' '.repeat(2050),null,{...check,password:reset.password},{...reset,role:'admin'},
    {...reset,version:'3'},{...reset,profileId:'fake'},{...reset,revision:null},
    ...['', 'a'.repeat(11),'é'.repeat(37),'x'.repeat(73),' '+reset.password,reset.password+'\n',reset.password+'\0',null].map(password=>({...reset,password}))];
  for (const bad of cases) assert.equal((await send(bad)).code,422);
  assert.equal((await send(reset,{'content-type':'text/plain'})).code,422);
  assert.equal(calls.length,0);
});
test('Autorisation contrôlée à nouveau lors de l’écriture',async()=>{
  let authorized=true;
  const {send,calls}=fixture({withAccount:async(_,__,use)=>authorized?use({fresh:true,revision:reset.revision}):{status:'denied'}});
  assert.equal((await send(check)).payload.status,'ready');
  authorized=false;
  assert.equal((await send(reset)).code,403);
  assert.equal(calls.length,0);
});
test('Session ancienne ou accès périmé, aucun appel d’écriture',async()=>{
  const f=fixture({withAccount:async(_,__,use)=>use({fresh:false,revision:reset.revision})});
  for (const input of [check,reset]) assert.deepEqual((await f.send(input)).payload,{status:'reauth'});
  assert.equal(f.calls.length,0);
  const stale=fixture();
  assert.equal((await stale.send({...reset,revision:'000'})).code,409);
  assert.equal(stale.calls.length,0);
});
test('Vérification en lecture seule puis un seul changement sur la cible',async()=>{
  const {send,calls}=fixture();
  const result=await send(check);
  assert.deepEqual(result.payload,{status:'ready',revision:reset.revision});
  assert.equal(result.headers.get('cache-control'),'no-store');
  assert.equal(calls.length,0);
  assert.deepEqual((await send(reset)).payload,{status:'updated'});
  assert.deepEqual(calls,[{id:profileId,password:reset.password}]);
});
test('Conflit de mise à jour et refus de la politique Auth',async()=>{
  const busy=fixture({withAccount:async()=>({status:'busy'})});
  assert.equal((await busy.send(reset)).code,409);
  assert.equal(busy.calls.length,0);
  const invalid=fixture({update:async()=>({status:'invalid'})});
  assert.equal((await invalid.send(reset)).code,422);
});
test('Réponse perdue, aucun nouvel essai ni détail du fournisseur',async()=>{
  let attempts=0;
  const {send}=fixture({update:async()=>{attempts++;throw new Error(reset.password);}});
  const res=await send(reset);
  assert.equal(res.code,502);
  assert.deepEqual(res.payload,{status:'unknown'});
  assert.equal(attempts,1);
});
