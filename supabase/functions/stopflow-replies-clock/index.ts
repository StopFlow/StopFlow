// Server-only consumer. No browser origin, message or user-selected target is accepted.
// Authenticate the pilot server against its existing private ledger, then claim ONE due approval.
import {channelServices} from '../_shared/rc-delivery-runtime.ts';
import {dispatch} from '../_shared/rc-outbox.mjs';
Deno.serve(async request=>{
 const token=request.headers.get('x-stopflow-ledger')||'';
 if(request.method!=='POST'||request.headers.has('origin')||!/^[\w-]{64}$/.test(token))
   return new Response(null,{status:403});
 try{
   const queue=channelServices();
   await queue.server(token);
   const probe=request.headers.get('x-clock-check')==='yes';
   if(!probe)await dispatch(queue,token);
   return Response.json({ok:true,next:await queue.next(probe)},{headers:{'cache-control':'private, no-store'}});
 }catch(e){return new Response(null,{status:e instanceof Error&&e.message==='denied'?403:503});}
});