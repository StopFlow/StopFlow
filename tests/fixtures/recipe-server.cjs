'use strict';
// Aucune requête réseau. Les RPC passent par PostgreSQL en mémoire.
const {run}=require('../../api/recipe-sheet.js');
const fake='Bearer '+('z'.repeat(60));
const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'pilot/stopflow-v1-20261117',
 STOPFLOW_SUPABASE_URL:'https://mmrdpyhoawwoplbzqwag.supabase.co',
 STOPFLOW_SUPABASE_PUBLIC_KEY:'synthetic',STOPFLOW_AI_LEDGER_TOKEN:'x'.repeat(64),OPENAI_API_KEY:'synthetic'};
const suggestion=steps=>({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({steps})}]}],
 usage:{input_tokens:780,output_tokens:210}});
const result=['Faire fondre le chocolat.','Incorporer délicatement la crème.'];
function server(db){
 const calls=[],snapshots=[];
 const dispatch=async(url,opt)=>{
   const args=JSON.parse(opt.body);
   if(url===env.STOPFLOW_SUPABASE_URL+'/rest/v1/rpc/pilot_recipe_sheet'){
     const {p_action,p_id,p_revision,p_data,p_server_token}=args;
     try{
       const row=await db.query('select public.pilot_recipe_sheet($1,$2,$3,$4,$5) as data',
         [p_action,p_id,p_revision,JSON.stringify(p_data),p_server_token]);
       const data=row.rows[0].data;if(data.sheet)snapshots.push(data.sheet);
       return Response.json(data);
     }catch(e){return Response.json({code:e.code},{status:400});}
   }
   if(url!=='https://api.openai.com/v1/responses')throw Error('Unexpected request');
   calls.push(args);
   return mock.respond();
 };
 const mock={calls,snapshots,respond:()=>Response.json(suggestion(result)),
   run:(b,auth=fake,config={})=>run(b,auth,{...env,...config},dispatch)};
 return mock;
}
module.exports={server,suggestion,result};
